import type { Event } from 'nostr-tools/core';
import { decode } from 'nostr-tools/nip19';
import { verifyEvent } from 'nostr-tools/pure';
import type { YearConfig } from '../config/types';
import type { Ctx } from '../core/context';
import { addDays, daysBetween, isDateString, jstDateOf, jstMidnight } from '../core/date';
import { readUint32BE, sha256Bytes } from '../core/hash';
import { decorationAddr } from '../core/mutes';
import { truncateChars } from '../core/text';
import type { Decoration } from '../core/validate';
import { DAY_CHANGE_HOUR, DESIGNS, FIRE_HOUR, GUEST_NAME_MAX, kakiStyles, type KakiStyle } from './config';
import { omikujiItems, omikujiTexts, yumeLuck, yumeWhat, yumeWhere, yumeWho } from './words';

const H = 3600;

// ---- 時間 ----

export const dayOf = (unix: number) => jstDateOf(unix - DAY_CHANGE_HOUR * H);
export const openAt = (c: YearConfig) => jstMidnight(c.startDate) + DAY_CHANGE_HOUR * H;
export const closeAt = (c: YearConfig) => jstMidnight(addDays(c.endDate, 1)) + DAY_CHANGE_HOUR * H;
export const fireAt = (c: YearConfig) => jstMidnight(c.endDate) + FIRE_HOUR * H;

/** 参加できる時間なら、その日の日付。それ以外は null */
export const openDay = (c: YearConfig, unix: number): string | null => (unix >= openAt(c) && unix < closeAt(c) ? dayOf(unix) : null);

// ---- 結果（公開鍵と日付だけで決まる） ----

const num = (seed: string, offset = 0) => readUint32BE(sha256Bytes(seed), offset);

export interface Yume {
  /** 何番目の言葉か（どこで-だれと-なにを-★） */
  id: string;
  /** 絵の番号（どこで・だれと・なにを） */
  art: [number, number, number];
  where: string;
  who: string;
  what: string;
  stars: number;
}
export function drawYume(c: YearConfig, pubkey: string): Yume {
  const seed = `${pubkey.toLowerCase()}:hatsuyume:${c.gachaSalt}`;
  const [a, b, d] = [num(seed, 0) % yumeWhere.length, num(seed, 4) % yumeWho.length, num(seed, 8) % yumeWhat.length];
  let x = num(seed, 12) % 100;
  const stars = (yumeLuck.find((l) => (x -= l.weight) < 0) ?? yumeLuck[0]).stars;
  return { id: `${a}-${b}-${d}-${stars}`, art: [a, b, d], where: yumeWhere[a], who: yumeWho[b], what: yumeWhat[d], stars };
}

/** 40と互いに素。どれを使っても、40日間は同じものが出ない */
const STEPS = [1, 3, 7, 9, 11, 13, 17, 19];

export interface Mikuji {
  id: string;
  text: string;
  item: string;
  /** アイテムの絵の番号 */
  art: number;
}
/** その日のおみくじ。期間中、同じ人に同じ一言は2度出ない */
export function drawMikuji(c: YearConfig, pubkey: string, date: string): Mikuji {
  const seed = `${pubkey.toLowerCase()}:omikuji:${c.gachaSalt}`;
  const day = daysBetween(c.startDate, date);
  const pick = (off: number, len: number) => (num(seed, off) + day * STEPS[num(seed, off + 4) % STEPS.length]) % len;
  const [a, b] = [pick(0, omikujiTexts.length), pick(8, omikujiItems.length)];
  return { id: `${a}-${b}`, text: omikujiTexts[a], item: omikujiItems[b], art: b };
}

/** 絵馬の板・書き初めの紙の柄（見た目だけ） */
export const designOf = (pubkey: string, date: string) => num(`${pubkey}:${date}:design`) % DESIGNS;

// ---- 記録 ----

/** d タグのうしろの部分。1人1つ（初夢）・1日1つ（おみくじ、絵馬か書き初め） */
export const YUME_KEY = 'hatsuyume';
export const mikujiKey = (date: string) => `omikuji:${date}`;
/** 参加記念バッジの申し込み（1人1つ） */
export const BADGE_KEY = 'badge';
export const kakiKey = (date: string) => `kaki:${date}`;

/** 書いた文字を整える。改行や続いた空白は1つの空白に */
export const cleanText = (s: string) => s.replace(/[\p{Cc}\p{Zl}\p{Zp}\s]+/gu, ' ').trim();
/** 文字らしいものが1つでもあるか（見えない文字だけの作品を防ぐ） */
export const hasInk = (s: string) => /[\p{L}\p{N}\p{P}\p{S}]/u.test(s.replace(/[\u115f\u1160\u2800\u3164\uffa0]/g, ''));

/** ゲストの呼び名を整える（文字の向きを変える見えない記号も落とす） */
export const cleanName = (s: string) => truncateChars(cleanText(s.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')), GUEST_NAME_MAX);

/**
 * 「ゲストの作品をまとめて隠す」印。企画用アカウントのミュートリストに、この住所の a タグがあれば隠す。
 * d タグの頭を変えてあるので、本物の作品の住所とは重ならず、ミュートの一覧にも出ない。
 */
export const guestsMuteAddr = (ctx: Ctx) => decorationAddr(ctx.config.kind, decode(ctx.config.organizerNpub).data as string, `${ctx.dPrefix}-guests`);

/** 絵馬・書き初め。ミュートの画面をそのまま使えるよう、Decoration の形にする */
export interface Kaki extends Decoration {
  style: KakiStyle;
  /** ゲストのときだけ、呼び名 */
  guest?: string;
}
export type Rec =
  | { type: 'yume'; event: Event; pubkey: string; yume: Yume }
  | { type: 'mikuji'; event: Event; pubkey: string; date: string; mikuji: Mikuji }
  | { type: 'badge'; event: Event; pubkey: string }
  | ({ type: 'kaki' } & Kaki);

const tag = (e: Event, name: string) => e.tags.find((t) => t[0] === name)?.[1];

/** 1件を判定する。無効なら null。テスト用の設定では、時刻の確認をしない */
export function checkOne(ctx: Ctx, e: Event, now: number, muted: Set<string>): Rec | null {
  const c = ctx.config;
  if (e.kind !== c.kind) return null;
  const d = tag(e, 'd');
  if (!d?.startsWith(`${ctx.dPrefix}:`)) return null;
  if (muted.has(e.pubkey) || muted.has(decorationAddr(e.kind, e.pubkey, d))) return null;
  const made = openDay(c, e.created_at);
  if (!ctx.test && (!made || e.created_at >= now + 600)) return null;
  const key = d.slice(ctx.dPrefix.length + 1);

  if (key === YUME_KEY) {
    const yume = drawYume(c, e.pubkey);
    return tag(e, 'yume') === yume.id && verifyEvent(e) ? { type: 'yume', event: e, pubkey: e.pubkey, yume } : null;
  }
  if (key === BADGE_KEY) return tag(e, 'badge') === 'want' && verifyEvent(e) ? { type: 'badge', event: e, pubkey: e.pubkey } : null;
  const [type, date, ...rest] = key.split(':');
  if (rest.length || !date || !isDateString(date) || date < c.startDate || date > c.endDate) return null;
  if (!ctx.test && made !== date) return null;
  if (type === 'omikuji') {
    const mikuji = drawMikuji(c, e.pubkey, date);
    return tag(e, 'omikuji') === mikuji.id && verifyEvent(e) ? { type: 'mikuji', event: e, pubkey: e.pubkey, date, mikuji } : null;
  }
  if (type === 'kaki') {
    const guestTag = tag(e, 'guest');
    const guest = guestTag === undefined ? undefined : hasInk(cleanName(guestTag)) ? cleanName(guestTag) : '名無し';
    if (guest && muted.has(guestsMuteAddr(ctx))) return null;
    const style = tag(e, 'style');
    if (style !== 'ema' && style !== 'kakizome') return null;
    const message = truncateChars(cleanText(e.content), kakiStyles[style].max);
    if (!hasInk(message) || !verifyEvent(e)) return null;
    return { type: 'kaki', event: e, pubkey: e.pubkey, date, style, message, guest, ornament: { id: style, name: kakiStyles[style].name, rarity: 'normal' } };
  }
  return null;
}

const newer = (a: Event, b: Event) => a.created_at > b.created_at || (a.created_at === b.created_at && a.id < b.id);
type Of<T extends Rec['type']> = Extract<Rec, { type: T }>;

export interface Collected {
  /** 新しい順 */
  kaki: Of<'kaki'>[];
  yume: Of<'yume'>[];
  mikuji: Of<'mikuji'>[];
  /** バッジを申し込んだ人 */
  badge: Of<'badge'>[];
  /** 初夢・おみくじ・作品のどれか1つでもした人 */
  people: Set<string>;
}

/** 有効な記録を集める。同じ人・同じ d タグなら新しいもの */
export function collect(ctx: Ctx, events: Iterable<Event>, now: number, muted: Set<string>): Collected {
  const best = new Map<string, Rec>();
  for (const e of events) {
    const r = checkOne(ctx, e, now, muted);
    if (!r) continue;
    const key = `${e.pubkey}:${tag(e, 'd')}`;
    const cur = best.get(key);
    if (!cur || newer(e, cur.event)) best.set(key, r);
  }
  const all = [...best.values()].sort((a, b) => b.event.created_at - a.event.created_at || (a.event.id < b.event.id ? -1 : 1));
  const of = <T extends Rec['type']>(t: T) => all.filter((r): r is Of<T> => r.type === t);
  return { kaki: of('kaki'), yume: of('yume'), mikuji: of('mikuji'), badge: of('badge'), people: new Set(all.filter((r) => r.type !== 'badge').map((r) => r.pubkey)) };
}
