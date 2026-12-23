import type { YearConfig } from '../config/types';
import type { Collected } from './core';

/**
 * 参加記念バッジ（NIP-58）。ほしい人だけが、サイトの窓口で申し込む（2026-12-23 ぺぇさん決定）。
 * 申し込みは、作品と同じ kind 31225 の記録（d タグのうしろが badge）。
 * 贈るのは scripts/hatsumode-badge.ts。署名は GitHub の中だけで行う。
 */

/** 贈る時刻（日本時間）。最後の夜のあとに申し込んだ人には、翌朝に贈る */
export const BADGE_HOUR = 21;
export const BADGE_LAST_HOUR = 9;

/** 贈る相手：申し込んだ人のうち、初夢・おみくじ・作品のどれか1つでもした人（いつも同じ順） */
export const badgeTargets = (r: Collected): string[] => r.badge.map((b) => b.pubkey).filter((pk) => r.people.has(pk)).sort();

export const shrineBadgeD = (c: YearConfig) => `${c.dPrefix}-participant`;
export const shrineBadgeAddr = (c: YearConfig, organizerHex: string) => `30009:${organizerHex}:${shrineBadgeD(c)}`;

/** バッジの定義（kind 30009）のタグ */
export const shrineBadgeDefinitionTags = (c: YearConfig): string[][] => [
  ['d', shrineBadgeD(c)],
  ['name', `${c.title} ${c.year} 参加記念`],
  ['description', '『ゆるゆる初詣』にお参りした人に贈られるバッジです。'],
  ['image', `${c.siteUrl}badge.png`, '768x768'],
  ['thumb', `${c.siteUrl}badge-256.png`, '256x256'],
];

/** 授与（kind 8）のタグ。多すぎるとリレーに断られるので、100人ずつに分ける */
export function shrineBadgeAwardTagSets(c: YearConfig, organizerHex: string, pubkeys: string[]): string[][][] {
  const out: string[][][] = [];
  for (let i = 0; i < pubkeys.length; i += 100) out.push([['a', shrineBadgeAddr(c, organizerHex)], ...pubkeys.slice(i, i + 100).map((pk) => ['p', pk])]);
  return out;
}
