import type { Event } from 'nostr-tools/core';
import { verifyEvent } from 'nostr-tools/pure';
import type { YearConfig } from '../config/types';
import type { Ctx } from '../core/context';
import { addDays, daysBetween, jstDateOf, jstMidnight, nowSec } from '../core/date';
import { drawOrnament } from '../core/gacha';
import { readUint32BE, sha256Bytes } from '../core/hash';
import { decorationAddr } from '../core/mutes';
import { truncateChars } from '../core/text';
import type { Decoration } from '../core/validate';
import { DAY_CHANGE_HOUR, FUTON_KINDS, fortunes, NEW_YEAR, props, START_HOUR, type Fortune, type Prop } from './config';

const H = 3600;

// ---- 時間 ----

/** この時刻が、どの夜の分か（朝5時で切り替え。0:00〜4:59 は前の日） */
export const nightOf = (unix: number) => jstDateOf(unix - DAY_CHANGE_HOUR * H);

export const openAt = (c: YearConfig) => jstMidnight(c.startDate) + START_HOUR * H;
export const newYearAt = jstMidnight(NEW_YEAR);
/** 最後の夜の終わり（1/1 5:00） */
export const nightsEnd = (c: YearConfig) => jstMidnight(addDays(c.endDate, 1)) + DAY_CHANGE_HOUR * H;
/** おみくじの終わり（1/2 5:00） */
export const omikujiEnd = jstMidnight(addDays(NEW_YEAR, 1)) + DAY_CHANGE_HOUR * H;

/** いま寝ると、どの夜の分になるか。寝られない時間なら null */
export function sleepableNight(c: YearConfig, unix: number): string | null {
  return unix >= openAt(c) && unix < nightsEnd(c) ? nightOf(unix) : null;
}
export const isNewYear = (unix: number) => unix >= newYearAt;
/** 部屋の明かり。夜0時〜朝5時は消灯、元日の朝7時までは夜明け前 */
export type Room = 'room-night' | 'room-dark' | 'room-dawn' | 'room-newyear';
export function roomAt(c: YearConfig, page: string, unix: number): Room {
  if (page === NEW_YEAR) return unix < newYearAt + 7 * H ? 'room-dawn' : 'room-newyear';
  const lightsOut = unix >= openAt(c) && unix < nightsEnd(c) && jstDateOf(unix) !== nightOf(unix);
  return lightsOut ? 'room-dark' : 'room-night';
}
export const canDrawOmikuji = (unix: number) => unix >= newYearAt && unix < omikujiEnd;

/** あと何回寝るとお正月か。12/26 の夜は6。自分がもう寝ていたら1つ減る */
export function sleepsLeft(c: YearConfig, unix: number, slept: boolean): number {
  if (isNewYear(unix)) return 0;
  const night = unix < openAt(c) ? c.startDate : nightOf(unix);
  return daysBetween(night, NEW_YEAR) - (slept ? 1 : 0);
}

/** 開いている夜の一覧（最初の夜から、今の夜まで） */
export function nightsUntil(c: YearConfig, unix: number): string[] {
  if (unix < openAt(c)) return [];
  const last = unix >= nightsEnd(c) ? c.endDate : nightOf(unix);
  return Array.from({ length: daysBetween(c.startDate, last) + 1 }, (_, i) => addDays(c.startDate, i));
}

/** テスト用の時計：?test=1&now=2026-12-28T21:00（日本時間）。そこから進む */
export function makeClock(search: string, test: boolean): { now: () => number; faked: string | null } {
  const v = new URLSearchParams(search).get('now');
  const m = test && v ? /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/.exec(v) : null;
  if (!m) return { now: nowSec, faked: null };
  const diff = jstMidnight(m[1]) + Number(m[2]) * H + Number(m[3]) * 60 - nowSec();
  return { now: () => nowSec() + diff, faked: v };
}

// ---- 結果 ----

export const drawDream = drawOrnament;

/** 運勢。公開鍵だけで決まる */
export function drawFortune(c: YearConfig, pubkey: string): Fortune {
  const v = readUint32BE(sha256Bytes(`${pubkey.toLowerCase()}:omikuji:${c.gachaSalt}`), 0) / 2 ** 32;
  let x = v * fortunes.reduce((a, f) => a + f.weight, 0);
  for (const f of fortunes) if ((x -= f.weight) < 0) return f;
  return fortunes[fortunes.length - 1];
}

/** 布団の柄（人ごとに決まる。見た目だけ） */
export const futonOf = (pubkey: string) => readUint32BE(sha256Bytes(`${pubkey}:futon`), 0) % FUTON_KINDS;

export const propsAt = (night: string): Prop[] => props.filter((p) => p.from <= night && (!p.until || night <= p.until));

// ---- 記録の判定 ----

export interface Omikuji {
  event: Event;
  pubkey: string;
  fortune: Fortune;
}
export interface Checked {
  sleep?: Decoration;
  omikuji?: Omikuji;
}
const tag = (e: Event, name: string) => e.tags.find((t) => t[0] === name)?.[1];

/** 1件を判定する。無効なら null。テスト用の設定では、時刻の確認をしない */
export function checkOne(ctx: Ctx, e: Event, now: number, muted: Set<string>): Checked | null {
  const c = ctx.config;
  if (e.kind !== c.kind) return null;
  const d = tag(e, 'd');
  if (!d?.startsWith(`${ctx.dPrefix}:`)) return null;
  const date = d.slice(ctx.dPrefix.length + 1);
  if (muted.has(e.pubkey) || muted.has(decorationAddr(e.kind, e.pubkey, d))) return null;
  if (!ctx.test && e.created_at >= now + 600) return null;

  if (date === NEW_YEAR) {
    if (!ctx.test && !canDrawOmikuji(e.created_at)) return null;
    const fortune = drawFortune(c, e.pubkey);
    if (tag(e, 'omikuji') !== fortune.id || !verifyEvent(e)) return null;
    return { omikuji: { event: e, pubkey: e.pubkey, fortune } };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < c.startDate || date > c.endDate) return null;
  if (!c.limiteds.some((o) => o.date === date)) return null; // ありえない日付（12/26〜12/31 以外）
  if (!ctx.test && sleepableNight(c, e.created_at) !== date) return null;
  const ornament = drawDream(c, e.pubkey, date);
  if (tag(e, 'dream') !== ornament.id || !verifyEvent(e)) return null;
  return { sleep: { event: e, pubkey: e.pubkey, date, ornament, message: truncateChars(e.content, c.messageMaxChars) } };
}

const newer = (a: Event, b: Event) => a.created_at > b.created_at || (a.created_at === b.created_at && a.id < b.id);

export interface Collected {
  /** 夜 → 寝ている人（布団に入った順） */
  byNight: Map<string, Decoration[]>;
  omikuji: Map<string, Omikuji>;
}

/** 有効な記録を集める。同じ人・同じ夜なら新しいもの */
export function collect(ctx: Ctx, events: Iterable<Event>, now: number, muted: Set<string>): Collected {
  const best = new Map<string, Decoration>();
  const omikuji = new Map<string, Omikuji>();
  for (const e of events) {
    const r = checkOne(ctx, e, now, muted);
    if (r?.sleep) {
      const key = `${r.sleep.date}:${e.pubkey}`;
      const cur = best.get(key);
      if (!cur || newer(e, cur.event)) best.set(key, r.sleep);
    } else if (r?.omikuji) {
      const cur = omikuji.get(e.pubkey);
      if (!cur || newer(e, cur.event)) omikuji.set(e.pubkey, r.omikuji);
    }
  }
  const byNight = new Map<string, Decoration[]>();
  for (const s of best.values()) byNight.set(s.date, [...(byNight.get(s.date) ?? []), s]);
  for (const list of byNight.values()) list.sort((a, b) => a.event.created_at - b.event.created_at || (a.pubkey < b.pubkey ? -1 : 1));
  return { byNight, omikuji };
}
