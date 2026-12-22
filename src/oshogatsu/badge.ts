import type { YearConfig } from '../config/types';
import { jstMidnight } from '../core/date';
import type { Collected } from './core';
import { HALL_POST_TAG } from './posts';

/**
 * 参加記念バッジ（NIP-58）。1回でも寝た人と、おみくじを引いた人の全員に、おみくじの締め切り後に贈る。
 * 配る人・時刻・名前・説明は 2026-12-23 にぺぇさんが決定。署名は GitHub の中だけ（scripts/oshogatsu-badge.ts）。
 */

/** おみくじの締め切り（1/2 の朝5時）。これより前は人数が決まらないので贈らない */
export const BADGE_FROM = jstMidnight('2027-01-02') + 5 * 3600;
export const BADGE_POST_KEY = 'badge';

/** 参加した人の公開鍵（重なりなし、いつも同じ順） */
export const participants = (r: Collected): string[] => [...new Set([...[...r.byNight.values()].flat().map((s) => s.pubkey), ...r.omikuji.keys()])].sort();

export const hallBadgeD = (c: YearConfig) => `${c.dPrefix}-participant`;
export const hallBadgeAddr = (c: YearConfig, organizerHex: string) => `30009:${organizerHex}:${hallBadgeD(c)}`;

/** バッジの定義（kind 30009）のタグ */
export const hallBadgeDefinitionTags = (c: YearConfig): string[][] => [
  ['d', hallBadgeD(c)],
  ['name', `${c.title} ${c.year} 参加記念`],
  ['description', '年末年始の『おやすみ大広間』に参加した人に贈られるバッジです。'],
  ['image', `${c.siteUrl}badge.png`, '1024x1024'],
  ['thumb', `${c.siteUrl}badge-256.png`, '256x256'],
];

/** 授与（kind 8）のタグ。多すぎるとリレーに断られるので、100人ずつに分ける */
export function hallBadgeAwardTagSets(c: YearConfig, organizerHex: string, pubkeys: string[]): string[][][] {
  const out: string[][][] = [];
  for (let i = 0; i < pubkeys.length; i += 100) out.push([['a', hallBadgeAddr(c, organizerHex)], ...pubkeys.slice(i, i + 100).map((pk) => ['p', pk])]);
  return out;
}

/** 贈ったことのお知らせ（kind 1） */
export function hallBadgePost(c: YearConfig, people: number): { content: string; tags: string[][] } {
  const content = [
    `「おやすみ大広間」に参加してくれた${people}人に、参加記念バッジを贈りました！`,
    'いっしょに寝たり、おみくじを引いたりしてくれて、ありがとうございました。',
    'バッジに対応したアプリで受け取ると、プロフィールに飾れます。',
    'よい一年になりますように。',
    `${c.siteUrl} #${c.tTag}`,
  ].join('\n');
  return { content, tags: [['t', c.tTag], [HALL_POST_TAG, BADGE_POST_KEY]] };
}
