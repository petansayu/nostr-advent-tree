import type { Event } from 'nostr-tools/core';
import { SimplePool } from 'nostr-tools/pool';
import type { Ctx } from '../core/context';
import { nowSec } from '../core/date';
import { latestMuteList, mutesFromList } from '../core/mutes';

export const pool = new SimplePool();

const PAGE = 500;

/** 1つのリレーから、until をずらして全部取る */
async function fetchAllFrom(url: string, ctx: Ctx, out: Map<string, Event>): Promise<void> {
  let until: number | undefined = undefined;
  for (let guard = 0; guard < 200; guard++) {
    const filter: { kinds: number[]; '#t': string[]; limit: number; until?: number } = {
      kinds: [ctx.config.kind],
      '#t': [ctx.tTag],
      limit: PAGE,
    };
    if (until !== undefined) filter.until = until;
    let page: Event[];
    try {
      page = await pool.querySync([url], filter, { maxWait: 8000 });
    } catch {
      return;
    }
    let added = 0;
    let oldest = Infinity;
    for (const e of page) {
      if (!out.has(e.id)) {
        out.set(e.id, e);
        added++;
      }
      if (e.created_at < oldest) oldest = e.created_at;
    }
    if (page.length < PAGE || added === 0 || !isFinite(oldest)) return;
    until = oldest; // 同じ時刻のものを取りこぼさないよう、境界は含める（重複は id で除く）
  }
}

/** 3つのリレーから参加イベントを全部集める */
export async function fetchAllEvents(ctx: Ctx): Promise<Event[]> {
  const out = new Map<string, Event>();
  await Promise.all(ctx.config.relays.map((u) => fetchAllFrom(u, ctx, out)));
  return [...out.values()];
}

/** 表示中に届く新しいイベントを購読する */
export function subscribeNew(ctx: Ctx, onEvent: (e: Event) => void) {
  return pool.subscribeMany(
    ctx.config.relays,
    { kinds: [ctx.config.kind], '#t': [ctx.tTag], since: nowSec() - 60 },
    { onevent: onEvent },
  );
}

/** 企画用アカウントのミュート（公開の部分の p と、この企画の飾りの a）。中身は core/mutes.ts */
export async function fetchMuted(ctx: Ctx, organizerHex: string | null): Promise<Set<string>> {
  if (!organizerHex) return new Set();
  const evs = await pool.querySync(ctx.config.relays, { kinds: [10000], authors: [organizerHex] }, { maxWait: 6000 });
  // リレーが条件を無視して他人のリストを返しても使わないよう、作者を確かめる（署名はプールが確かめる）
  return mutesFromList(latestMuteList(evs, organizerHex), ctx.config.kind);
}

export interface PublishResult {
  ok: string[];
  failed: string[];
}

export async function publish(relays: string[], event: Event): Promise<PublishResult> {
  const results = await Promise.allSettled(pool.publish(relays, event, { maxWait: 10000 }));
  const ok: string[] = [];
  const failed: string[] = [];
  // 断られた理由もログに出せるよう、「URL（理由）」の形で残す
  results.forEach((r, i) =>
    r.status === 'fulfilled' ? ok.push(relays[i]) : failed.push(`${relays[i]}（${r.reason instanceof Error ? r.reason.message : String(r.reason)}）`),
  );
  return { ok, failed };
}
