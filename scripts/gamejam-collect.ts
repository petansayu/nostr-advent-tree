/**
 * 「七草粥ゲームジャム」の作品の投稿（#七草粥ゲームジャム）を集めて、実行の記録に1行で出す。読むだけで、鍵は使わない。
 *   npx tsx scripts/gamejam-collect.ts [--local=7447]
 * 会場に載せるかどうかは、リンク先を確かめてから、ぺぇさんが決める。
 */
import { decode } from 'nostr-tools/nip19';
import { postRelays } from '../src/bot/posts';
import { jstMidnight } from '../src/core/date';
import { JAM_TAG, toInbox } from '../src/gamejam/core';
import config from '../src/hatsumode/config';
import { useNodeWebSocket } from './lib/node-ws';

useNodeWebSocket();
const { pool } = await import('../src/nostr/relays');
const local = process.argv.find((a) => /^--local=\d+$/.test(a))?.slice(8);
const relays = local ? [`ws://localhost:${local}`] : postRelays(config);

const open = await Promise.allSettled(relays.map((u) => pool.ensureRelay(u, { connectionTimeout: 6000 })));
console.log(`読めるリレー: ${relays.filter((_, i) => open[i].status === 'fulfilled').join(', ') || 'なし'}`);
if (open.every((r) => r.status === 'rejected')) {
  console.error('どのリレーにもつながりませんでした');
  process.exit(1);
}
const events = await pool.querySync(relays, { kinds: [1], '#t': [JAM_TAG], since: jstMidnight('2027-01-01'), limit: 500 }, { maxWait: 10000 });
const authors = [...new Set(events.map((e) => e.pubkey))];
const names = new Map<string, string>();
if (authors.length) {
  const metas = await pool.querySync(relays, { kinds: [0], authors }, { maxWait: 8000 });
  for (const e of metas.sort((a, b) => a.created_at - b.created_at)) {
    try {
      const m = JSON.parse(e.content) as { display_name?: unknown; name?: unknown };
      const n = m.display_name || m.name;
      if (typeof n === 'string') names.set(e.pubkey, n.slice(0, 60));
    } catch {
      /* 読めないプロフィール */
    }
  }
}
const inbox = toInbox(events, names, decode(config.organizerNpub).data as string);
// 1件ずつ1行の JSON にする（投稿の中の改行が、GitHub への命令として読まれないように）
for (const e of inbox) console.log(`GAMEJAM_ENTRY ${JSON.stringify(e)}`);
console.log(`集めた投稿: ${inbox.length}件（形どおり ${inbox.filter((e) => e.ok).length}件）`);
process.exit(0);
