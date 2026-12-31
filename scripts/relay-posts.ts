/**
 * 企画用アカウントのお知らせ（と皆勤賞のバッジ）を、日本のリレー（サイトの3つ）にも届ける（このPCから動かす）。
 *
 *   npx tsx scripts/relay-posts.ts
 *
 * GitHub から投稿すると、やぶみは「アメリカからの書き込みは受け付けない」と断り、ほかの2つにはつながらない。
 * そこで、海外のリレー（nos.lol など）に載ったお知らせを読み、署名されたそのままの形で日本のリレーに送り直す。
 * 署名済みのイベントを送り直すだけなので、秘密鍵は使わない（このPCには鍵を置かない）。
 * もう載っているリレーには「同じものがある」と返されるだけで、投稿が増えることはない。
 */
import { postRelays } from '../src/bot/posts';
import config from '../src/config/2026';
import { useNodeWebSocket } from './lib/node-ws';
import { isOurs, labelOf, organizer, OUR_KINDS } from './lib/signed';

useNodeWebSocket();
const { pool, publish } = await import('../src/nostr/relays');

const since = Math.floor(Date.now() / 1000) - 2 * 86400;
try {
  const found = await pool.querySync(postRelays(config), { kinds: OUR_KINDS, authors: [organizer], since }, { maxWait: 8000 });
  const posts = [...new Map(found.filter(isOurs).map((e) => [e.id, e])).values()];
  if (posts.length === 0) console.log('この2日の自動投稿は見つかりませんでした');
  for (const e of posts.sort((a, b) => a.created_at - b.created_at)) {
    const res = await publish(config.relays, e);
    console.log(`${labelOf(e)}: 届けたリレー ${res.ok.length}/${config.relays.length}${res.failed.length ? `（届かなかった: ${res.failed.join(', ')}）` : ''}`);
  }
} finally {
  pool.destroy();
}
process.exit(0);
