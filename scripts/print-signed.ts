/**
 * この2日の自動投稿を、GitHub から読めるリレーで探して、実行の記録に出す（GitHub Actions の最後の手順）。
 * 前の回に PC が受け取れなかったものも、これで拾える。読むだけで、鍵は使わない。
 */
import { postRelays } from '../src/bot/posts';
import config from '../src/config/2026';
import { useNodeWebSocket } from './lib/node-ws';
import { END_MARK, isOurs, organizer, OUR_KINDS, printSigned } from './lib/signed';

useNodeWebSocket();
const { pool } = await import('../src/nostr/relays');
try {
  const since = Math.floor(Date.now() / 1000) - 2 * 86400;
  const found = await pool.querySync(postRelays(config), { kinds: OUR_KINDS, authors: [organizer], since }, { maxWait: 8000 });
  const list = [...new Map(found.filter(isOurs).map((e) => [e.id, e])).values()].sort((a, b) => a.created_at - b.created_at);
  for (const e of list) printSigned(e);
} catch (e) {
  console.error(`読めませんでした: ${e instanceof Error ? e.message : String(e)}`);
}
console.log(END_MARK);
process.exit(0);
