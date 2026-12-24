/**
 * その日までの有効な飾りの数を、サイトと同じ3つのリレー・同じ判定で数える（読むだけ。鍵は使わない）。
 *
 *   npx tsx scripts/count-until.ts --until=2026-12-24
 *
 * 数だけを1行で出す。リレーが1つでもつながらない・2回数えて合わないときは、やり直し、だめならエラーで終わる
 * （少ない数を投稿しないため）。PCの trigger.ps1 が、最終日の朝のお知らせの前に使う。
 */
import { decode } from 'nostr-tools/nip19';
import config from '../src/config/2026';
import { makeCtx } from '../src/core/context';
import { isDateString, nowSec } from '../src/core/date';
import { collectDecorations, optsFor } from '../src/core/validate';
import { useNodeWebSocket } from './lib/node-ws';

useNodeWebSocket();
const { fetchAllEvents, fetchMuted, pool } = await import('../src/nostr/relays');

const until = process.argv.find((a) => a.startsWith('--until='))?.slice(8) ?? '';
if (!isDateString(until)) throw new Error('--until は YYYY-MM-DD で指定してください');
const ctx = makeCtx(config, '');
const organizer = decode(config.organizerNpub).data as string;

async function count(): Promise<number> {
  for (const url of config.relays) await pool.ensureRelay(url, { connectionTimeout: 8000 });
  const muted = await fetchMuted(ctx, organizer);
  const byDate = collectDecorations(ctx, await fetchAllEvents(ctx), optsFor(ctx, nowSec(), muted));
  let n = 0;
  for (const [date, list] of byDate) if (date <= until) n += list.length;
  return n;
}

let result: number | null = null;
for (let i = 0; i < 3 && result === null; i++) {
  try {
    const a = await count();
    const b = await count();
    if (a > 0 && a === b) result = a;
    else console.error(`数が合いません（${a} と ${b}）`);
  } catch (e) {
    console.error(`数えられませんでした: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (result === null) await new Promise((r) => setTimeout(r, 15000));
}
pool.destroy();
if (result === null) process.exit(1);
console.log(result);
process.exit(0);
