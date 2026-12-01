/**
 * リレーに「書き込めるか」を確かめる（GitHub から投稿できないときの原因調べ用）。
 *
 *   npx tsx scripts/probe-relays.ts [--relays=wss://a,wss://b]   （--relays で、ほかのリレーも試せる）
 *
 * その場で作った使い捨ての鍵で、保存されない種類のイベント（エフェメラル、kind 20001）を送り、
 * 各リレーの返事（受け付けたか・断った理由）を表示する。企画用アカウントの鍵は使わない。
 */
import { finalizeEvent, generateSecretKey } from 'nostr-tools/pure';
import { postRelays } from '../src/bot/posts';
import config from '../src/config/2026';
import WebSocket from 'ws';

(globalThis as unknown as { WebSocket: unknown }).WebSocket = WebSocket;
const { pool } = await import('../src/nostr/relays');

const extra = (process.argv.find((x) => x.startsWith('--relays=')) ?? '').slice('--relays='.length).split(',').filter(Boolean);
const ev = finalizeEvent({ kind: 20001, created_at: Math.floor(Date.now() / 1000), content: 'relay write probe', tags: [] }, generateSecretKey());
for (const url of [...postRelays(config), ...extra]) {
  try {
    await pool.ensureRelay(url, { connectionTimeout: 8000 });
  } catch (e) {
    console.log(`${url}: 接続できません（${e instanceof Error ? e.message : String(e)}）`);
    continue;
  }
  try {
    const r = await Promise.any(pool.publish([url], ev));
    console.log(`${url}: 書き込みOK（${r || '返事なし'}）`);
  } catch (e) {
    const reasons = e instanceof AggregateError ? e.errors.map((x) => (x instanceof Error ? x.message : String(x))) : [String(e)];
    console.log(`${url}: 断られました（${reasons.join(' / ')}）`);
  }
}
// 企画用アカウントの、もう出ている投稿（kind 1）を送り直してみる（同じものなので、増えない）
const { decode } = await import('nostr-tools/nip19');
const org = decode(config.organizerNpub).data as string;
const [old] = (await pool.querySync(['wss://yabu.me'], { kinds: [1], authors: [org], '#t': [config.tTag], limit: 1 }, { maxWait: 6000 }));
if (old) {
  for (const url of config.relays) {
    try {
      const r = await Promise.any(pool.publish([url], old));
      console.log(`${url}: 企画用アカウントの投稿の送り直し OK（${r || '返事なし'}）`);
    } catch (e) {
      const reasons = e instanceof AggregateError ? e.errors.map((x) => (x instanceof Error ? x.message : String(x))) : [String(e)];
      console.log(`${url}: 企画用アカウントの投稿の送り直し 断られました（${reasons.join(' / ')}）`);
    }
  }
}
pool.destroy();
process.exit(0);
