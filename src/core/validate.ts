import type { Event } from 'nostr-tools/core';
import { verifyEvent } from 'nostr-tools/pure';
import type { Ornament } from '../config/types';
import type { Ctx } from './context';
import { isDateString, jstDateOf } from './date';
import { acceptedOrnaments } from './gacha';
import { decorationAddr } from './mutes';
import { truncateChars } from './text';

export interface Decoration {
  event: Event;
  pubkey: string;
  date: string;
  ornament: Ornament;
  message: string;
}

export type Invalid =
  | 'kind'
  | 'signature'
  | 'dtag'
  | 'date-range'
  | 'created-day'
  | 'future'
  | 'ornament'
  | 'muted';

export interface ValidateOpts {
  now: number;
  muted: Set<string>;
  /** 条件3（created_at の日付 = dタグの日付）を確かめるか。テスト用の設定では外す */
  checkCreatedDay: boolean;
}

export function optsFor(ctx: Ctx, now: number, muted: Set<string>): ValidateOpts {
  return { now, muted, checkCreatedDay: !ctx.test };
}

const tagValue = (e: Event, name: string) => e.tags.find((t) => t[0] === name)?.[1];

/** 1件のイベントを判定する。有効なら Decoration、無効なら理由 */
export function checkEvent(ctx: Ctx, e: Event, opts: ValidateOpts): Decoration | Invalid {
  const { config } = ctx;
  if (e.kind !== config.kind) return 'kind';
  // 1. 署名
  if (!verifyEvent(e)) return 'signature';
  // 2. dタグ
  const d = tagValue(e, 'd');
  const prefix = `${ctx.dPrefix}:`;
  if (!d || !d.startsWith(prefix)) return 'dtag';
  const date = d.slice(prefix.length);
  if (!isDateString(date)) return 'dtag';
  if (date < config.startDate || date > config.endDate) return 'date-range';
  // 3. created_at の日付
  if (opts.checkCreatedDay && jstDateOf(e.created_at) !== date) return 'created-day';
  // 4. 10分以上先の未来
  if (e.created_at >= opts.now + 600) return 'future';
  // 5. ガチャの結果と一致（限定の確率を上げる前の結果も有効）
  const ornament = acceptedOrnaments(config, e.pubkey, date).find((o) => o.id === tagValue(e, 'ornament'));
  if (!ornament) return 'ornament';
  // 6. ミュート（その人ごと、またはその人のその日の飾りだけ）
  if (opts.muted.has(e.pubkey) || opts.muted.has(decorationAddr(e.kind, e.pubkey, d))) return 'muted';
  return {
    event: e,
    pubkey: e.pubkey,
    date,
    ornament,
    message: truncateChars(e.content, config.messageMaxChars),
  };
}

/**
 * 有効な飾りを集める。同じ人・同じ日なら created_at が一番新しいもの（同じなら id の小さいもの）。
 * 戻り値：日付 → 飾りの配列（公開鍵の順）
 */
export function collectDecorations(ctx: Ctx, events: Iterable<Event>, opts: ValidateOpts): Map<string, Decoration[]> {
  const best = new Map<string, Decoration>();
  for (const e of events) {
    const r = checkEvent(ctx, e, opts);
    if (typeof r === 'string') continue;
    const key = `${r.pubkey}:${r.date}`;
    const cur = best.get(key);
    if (
      !cur ||
      r.event.created_at > cur.event.created_at ||
      (r.event.created_at === cur.event.created_at && r.event.id < cur.event.id)
    ) {
      best.set(key, r);
    }
  }
  const byDate = new Map<string, Decoration[]>();
  for (const dec of best.values()) {
    const list = byDate.get(dec.date) ?? [];
    list.push(dec);
    byDate.set(dec.date, list);
  }
  for (const list of byDate.values()) list.sort((a, b) => (a.pubkey < b.pubkey ? -1 : a.pubkey > b.pubkey ? 1 : 0));
  return byDate;
}

export function totalCount(byDate: Map<string, Decoration[]>): number {
  let n = 0;
  for (const l of byDate.values()) n += l.length;
  return n;
}
