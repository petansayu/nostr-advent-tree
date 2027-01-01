import type { Event } from 'nostr-tools/core';
import { decode } from 'nostr-tools/nip19';
import { badgeAddr, badgeD } from '../../src/bot/awards';
import { POST_TAG } from '../../src/bot/posts';
import { ABOUTS } from '../../src/bot/profile';
import config from '../../src/config/2026';
import { JAM_POST_TAG } from '../../src/gamejam/core';
import { shrineBadgeAddr, shrineBadgeD } from '../../src/hatsumode/badge';
import shrineConfig from '../../src/hatsumode/config';
import { SHRINE_POST_TAG } from '../../src/hatsumode/posts';
import { hallBadgeAddr, hallBadgeD } from '../../src/oshogatsu/badge';
import hallConfig from '../../src/oshogatsu/config';
import { HALL_POST_TAG } from '../../src/oshogatsu/posts';

/**
 * GitHub で署名したお知らせやバッジを、PC に渡すための決まり。
 * GitHub は署名済みのイベント（公開してよいもの。鍵は入っていない）を実行の記録に1行で出し、
 * PC の relay-run.ts がそれを読んで日本のリレーに届ける。海外のリレーが止まっていても届く。
 */
export const MARK = 'SIGNED_EVENT ';
export const END_MARK = 'SIGNED_EVENTS_END';
export const printSigned = (e: Event) => console.log(MARK + JSON.stringify({ id: e.id, pubkey: e.pubkey, created_at: e.created_at, kind: e.kind, tags: e.tags, content: e.content, sig: e.sig }));

export const organizer = decode(config.organizerNpub).data as string;
const postTags = [POST_TAG, HALL_POST_TAG, SHRINE_POST_TAG, JAM_POST_TAG];
const addrs = [badgeAddr(config, organizer), hallBadgeAddr(hallConfig, organizer), shrineBadgeAddr(shrineConfig, organizer)];
const ds = [badgeD(config), hallBadgeD(hallConfig), shrineBadgeD(shrineConfig)];
export const OUR_KINDS = [0, 1, 8, 30009];

/** 日本のリレーに届けないもの。12/30 の大広間のお知らせ（届かないまま日付が過ぎたので、ぺぇさん決定） */
export const SKIP = new Set(['622305cc38768c5aa6cb00c84371547812b13c2bf6a131c0f67c19e386430d37']);

/** 自動で出したものだけ（印のタグがあるお知らせ、自動で書き換えたプロフィール、3つの企画のバッジ）。ぺぇさんが手で書いたものには触らない */
export function isOurs(e: Event): boolean {
  if (e.pubkey !== organizer || SKIP.has(e.id)) return false;
  if (e.kind === 0) return ABOUTS.some((a) => e.content.includes(JSON.stringify(a.about)));
  if (e.kind === 1) return e.tags.some((t) => postTags.includes(t[0]));
  if (e.kind === 8) return e.tags.some((t) => t[0] === 'a' && addrs.includes(t[1]));
  return e.kind === 30009 && e.tags.some((t) => t[0] === 'd' && ds.includes(t[1]));
}

export const labelOf = (e: Event): string =>
  e.kind === 0 ? 'プロフィール' : e.kind === 1 ? (e.tags.find((t) => postTags.includes(t[0]))?.[1] ?? '') : e.kind === 8 ? 'バッジの授与' : 'バッジの定義';
