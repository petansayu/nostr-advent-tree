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
import { decode } from 'nostr-tools/nip19';
import { badgeAddr, badgeD } from '../src/bot/awards';
import { POST_TAG, postRelays } from '../src/bot/posts';
import { ABOUTS } from '../src/bot/profile';
import config from '../src/config/2026';
import { hallBadgeAddr, hallBadgeD } from '../src/oshogatsu/badge';
import { shrineBadgeAddr, shrineBadgeD } from '../src/hatsumode/badge';
import shrineConfig from '../src/hatsumode/config';
import { SHRINE_POST_TAG } from '../src/hatsumode/posts';
import hallConfig from '../src/oshogatsu/config';
import { HALL_POST_TAG } from '../src/oshogatsu/posts';
import { useNodeWebSocket } from './lib/node-ws';

useNodeWebSocket();
const { pool, publish } = await import('../src/nostr/relays');

const organizer = decode(config.organizerNpub).data as string;
const postTags = [POST_TAG, HALL_POST_TAG, SHRINE_POST_TAG];
const since = Math.floor(Date.now() / 1000) - 2 * 86400;
try {
  const found = await pool.querySync(postRelays(config), { kinds: [0, 1, 8, 30009], authors: [organizer], since }, { maxWait: 8000 });
  // 自動投稿（印のタグがあるもの）と、皆勤賞・参加記念のバッジの定義と授与だけ。ぺぇさんが手で書いた投稿などには触らない
  const addrs = [badgeAddr(config, organizer), hallBadgeAddr(hallConfig, organizer), shrineBadgeAddr(shrineConfig, organizer)];
  const ds = [badgeD(config), hallBadgeD(hallConfig), shrineBadgeD(shrineConfig)];
  // プロフィールは、自動で書き換えたもの（account-profile.ts）だけ
  const autoProfile = (content: string) => ABOUTS.some((a) => content.includes(JSON.stringify(a.about)));
  const ours = (e: (typeof found)[number]) =>
    e.kind === 0
      ? autoProfile(e.content)
      : e.kind === 1
      ? e.tags.some((t) => postTags.includes(t[0]))
      : e.kind === 8
        ? e.tags.some((t) => t[0] === 'a' && addrs.includes(t[1]))
        : e.tags.some((t) => t[0] === 'd' && ds.includes(t[1]));
  const posts = [...new Map(found.filter(ours).map((e) => [e.id, e])).values()];
  if (posts.length === 0) console.log('この2日の自動投稿は見つかりませんでした');
  for (const e of posts.sort((a, b) => a.created_at - b.created_at)) {
    const key = e.kind === 0 ? 'プロフィール' : e.kind === 1 ? e.tags.find((t) => postTags.includes(t[0]))?.[1] : e.kind === 8 ? 'バッジの授与' : 'バッジの定義';
    const res = await publish(config.relays, e);
    console.log(`${key}: 届けたリレー ${res.ok.length}/${config.relays.length}${res.failed.length ? `（届かなかった: ${res.failed.join(', ')}）` : ''}`);
  }
} finally {
  pool.destroy();
}
process.exit(0);
