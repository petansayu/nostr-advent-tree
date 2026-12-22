import { npubEncode } from 'nostr-tools/nip19';
import type { YearConfig } from '../config/types';
import type { Attendance } from '../core/attendance';
import { POST_TAG } from './posts';

/**
 * 皆勤賞（12/26 以降に、企画用アカウントから手動で出す）。
 *   ・お祝いの投稿（kind 1）：皆勤賞の人をメンションして紹介する
 *   ・Nostr のバッジ（NIP-58）：バッジの定義（kind 30009）と、皆勤賞の人への授与（kind 8）
 * 署名は GitHub の中だけ（scripts/awards.ts）。サイトはこれらに署名しない。
 */

export const perfectPeople = (a: Attendance) => a.attendees.filter((x) => x.tier === 'perfect').map((x) => x.pubkey);

/** お祝いの投稿にだけ載せない人（主催者のぺぇさん本人。バッジと結果画面には入る。ぺぇさん決定 2026-12-23） */
export const NOT_IN_POST = ['6b6e19ce47a917cbe13a67eeb4053a9b301e78ec991413e7554953088ed62d3b'];

export const awardsPostKey = (config: YearConfig) => `${config.year}:awards`;

export function awardsPost(config: YearConfig, a: Attendance): { content: string; tags: string[][] } {
  const people = perfectPeople(a).filter((pk) => !NOT_IN_POST.includes(pk));
  const content = [
    `🏅 ${config.title} 皆勤賞`,
    `${a.periodDays}日間、毎日ツリーに飾ってくれた${people.length}人に、皆勤賞を贈ります！`,
    '',
    ...people.map((pk) => `nostr:${npubEncode(pk)}`),
    '',
    'ご参加ありがとうございました！',
    `${config.siteUrl} #${config.tTag}`,
  ].join('\n');
  return { content, tags: [['t', config.tTag], [POST_TAG, awardsPostKey(config)], ...people.map((pk) => ['p', pk])] };
}

export const badgeD = (config: YearConfig) => `advent-tree-${config.year}-perfect`;
export const badgeAddr = (config: YearConfig, organizerHex: string) => `30009:${organizerHex}:${badgeD(config)}`;

/** バッジの定義（kind 30009）のタグ */
export function badgeDefinitionTags(config: YearConfig): string[][] {
  return [
    ['d', badgeD(config)],
    ['name', `${config.title} 皆勤賞`],
    ['description', `${config.title} に、期間中毎日オーナメントを飾った人に贈られるバッジです。`],
    ['image', `${config.siteUrl}badge-perfect.png`, '1024x1024'],
    ['thumb', `${config.siteUrl}badge-perfect-256.png`, '256x256'],
  ];
}

/** 授与（kind 8）のタグ。多すぎるとリレーに断られるので、100人ずつに分ける */
export function badgeAwardTagSets(config: YearConfig, organizerHex: string, pubkeys: string[]): string[][][] {
  const out: string[][][] = [];
  for (let i = 0; i < pubkeys.length; i += 100) out.push([['a', badgeAddr(config, organizerHex)], ...pubkeys.slice(i, i + 100).map((pk) => ['p', pk])]);
  return out;
}
