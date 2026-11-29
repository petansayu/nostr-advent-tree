// 各リレーに、テスト用の参加イベントが保存されているか確かめる
// 使い方: node scripts/check-relays.mjs [tタグ]
import { SimplePool } from 'nostr-tools/pool';
import { useWebSocketImplementation } from 'nostr-tools/pool';
const relays = ['wss://yabu.me', 'wss://relay-jp.nostr.wirednet.jp', 'wss://r.kojira.io'];
const t = process.argv[2] ?? 'adventtree2026test';
useWebSocketImplementation(WebSocket);
const pool = new SimplePool();
for (const r of relays) {
  const evs = await pool.querySync([r], { kinds: [31225], '#t': [t], limit: 50 }, { maxWait: 8000 });
  console.log(r, evs.length, 'events', evs.slice(0, 3).map((e) => e.tags.find((x) => x[0] === 'd')?.[1]).join(', '));
}
pool.destroy();
process.exit(0);
