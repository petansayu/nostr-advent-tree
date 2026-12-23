import type { YearConfig } from '../config/types';

/**
 * 「ゆるゆる初詣」の設定。
 * ★ kind・dPrefix・gachaSalt と、words.ts の言葉の並び順・数は、公開後に絶対に変えない。
 *   変えると、もう引いた人の記録が「結果が合わない」と判定されて消える。
 */
const config: YearConfig = {
  year: 2027,
  title: 'ゆるゆる初詣',
  startDate: '2027-01-02',
  endDate: '2027-01-15',
  kind: 31225,
  dPrefix: 'hatsumode-2027',
  dPrefixTest: 'hatsumode-2027-test',
  tTag: 'hatsumode2027',
  tTagTest: 'hatsumode2027test',
  gachaSalt: 'nostr-hatsumode-2027',
  siteUrl: 'https://petansayu.github.io/nostr-advent-tree/hatsumode/',
  relays: ['wss://yabu.me', 'wss://relay-jp.nostr.wirednet.jp', 'wss://r.kojira.io'],
  organizerNpub: 'npub1eruvs9z0l2yfgvf5feh09z3y70vrz28p0nw24e8z7nw572guy2cqe4rm84',
  messageMaxChars: 30,
  words: { item: '作品', place: '境内' },
  normals: [],
  rares: [],
  limiteds: [],
  growth: [],
};
export default config;

/** 1日の切り替え（日本時間の朝5時。大広間と同じ） */
export const DAY_CHANGE_HOUR = 5;
/** どんど焼きが始まる時刻（最終日） */
export const FIRE_HOUR = 18;

/** 境内に出るもの。from の日から until の日まで */
export interface Prop {
  id: string;
  name: string;
  emoji: string;
  from: string;
  until: string;
  /** 境内の絵の中の位置（左端・下端からの%）と幅（%） */
  x: number;
  y: number;
  w: number;
}
export const props: Prop[] = [
  { id: 'yatai', name: '屋台', emoji: '🏮', from: '2027-01-02', until: '2027-01-05', x: 77, y: 22, w: 22 },
  { id: 'shishimai', name: '獅子舞', emoji: '🦁', from: '2027-01-02', until: '2027-01-06', x: 41, y: 4, w: 18 },
  { id: 'nanakusa', name: '七草がゆの大鍋', emoji: '🍲', from: '2027-01-07', until: '2027-01-07', x: 41, y: 4, w: 18 },
  { id: 'mochitsuki', name: 'もちつきをするうさぎ', emoji: '🐇', from: '2027-01-08', until: '2027-01-10', x: 40, y: 4, w: 20 },
  { id: 'oshiruko', name: '鏡開きのおしるこ', emoji: '🥣', from: '2027-01-11', until: '2027-01-11', x: 41, y: 4, w: 18 },
  { id: 'yukidaruma', name: '雪だるま', emoji: '⛄', from: '2027-01-12', until: '2027-01-14', x: 78, y: 18, w: 16 },
  { id: 'yagura', name: 'どんど焼きのやぐら', emoji: '🎋', from: '2027-01-13', until: '2027-01-15', x: 40, y: 4, w: 20 },
  { id: 'amazake', name: '甘酒', emoji: '🍶', from: '2027-01-02', until: '2027-01-15', x: 80, y: 1, w: 13 },
];

/** 絵馬の板と、書き初めの紙の柄の数。人と日付で決まる（見た目だけ） */
export const DESIGNS = 8;

/** ゲストの呼び名の長さ */
export const GUEST_NAME_MAX = 12;

export type KakiStyle = 'ema' | 'kakizome';
export const kakiStyles: Record<KakiStyle, { name: string; max: number; hint: string }> = {
  ema: { name: '絵馬', max: 30, hint: '願いごとをどうぞ' },
  kakizome: { name: '書き初め', max: 8, hint: '今年のひとことをどうぞ' },
};
