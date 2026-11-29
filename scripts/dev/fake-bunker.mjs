// 開発用：NIP-46 の署名アプリの代わりをする（test-account.local の鍵で署名する）
// node scripts/dev/fake-bunker.mjs  →  表示された bunker:// をサイトに貼る
import { readFileSync } from 'node:fs';
import WebSocket from 'ws';
import { decode } from 'nostr-tools/nip19';
import { finalizeEvent, getPublicKey } from 'nostr-tools/pure';
import { getConversationKey, encrypt, decrypt } from 'nostr-tools/nip44';
import { SimplePool } from 'nostr-tools/pool';
globalThis.WebSocket = WebSocket;
const sk = decode(readFileSync(new URL('../../test-account.local', import.meta.url), 'utf8').split('\n')[0].trim()).data;
const pk = getPublicKey(sk);
const relay = 'wss://yabu.me';
const pool = new SimplePool();
console.log(`bunker://${pk}?relay=${encodeURIComponent(relay)}`);
const seen = new Set();
pool.subscribeMany([relay], { kinds: [24133], '#p': [pk], since: Math.floor(Date.now() / 1000) - 5 }, {
  onevent: async (ev) => {
    if (seen.has(ev.id)) return;
    seen.add(ev.id);
    const ck = getConversationKey(sk, ev.pubkey);
    const req = JSON.parse(decrypt(ev.content, ck));
    let result = '';
    if (req.method === 'connect') result = 'ack';
    else if (req.method === 'ping') result = 'pong';
    else if (req.method === 'get_public_key') result = pk;
    else if (req.method === 'sign_event') result = JSON.stringify(finalizeEvent(JSON.parse(req.params[0]), sk));
    console.log('request:', req.method, req.method === 'sign_event' ? 'kind ' + JSON.parse(req.params[0]).kind : '');
    const res = finalizeEvent({ kind: 24133, created_at: Math.floor(Date.now() / 1000), tags: [['p', ev.pubkey]], content: encrypt(JSON.stringify({ id: req.id, result }), ck) }, sk);
    await Promise.any(pool.publish([relay], res));
  },
});
setInterval(() => {}, 60_000); // 待ち続ける
