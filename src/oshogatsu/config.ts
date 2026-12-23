import type { Ornament, YearConfig } from '../config/types';

/**
 * 「もういくつ寝るとお正月 〜おやすみ大広間〜」の設定。
 * ★ 夢の並び順・確率・gachaSalt・kind・dPrefix・運勢の並び順と重みは、公開後に絶対に変えない。
 *   変えると、もう寝た人の記録が「結果が合わない」と判定されて消える。
 */
const n = (id: string, name: string): Ornament => ({ id, name, rarity: 'normal' });
const r = (id: string, name: string): Ornament => ({ id, name, rarity: 'rare' });
const l = (id: string, name: string, date: string): Ornament => ({ id, name, rarity: 'limited', date });

const config: YearConfig = {
  year: 2027,
  title: 'もういくつ寝るとお正月',
  startDate: '2026-12-26', // 最初の夜
  endDate: '2026-12-31', // 最後の夜
  kind: 31225,
  dPrefix: 'oshogatsu-2027',
  dPrefixTest: 'oshogatsu-2027-test',
  tTag: 'oshogatsu2027',
  tTagTest: 'oshogatsu2027test',
  gachaSalt: 'nostr-oshogatsu-2027',
  // ノーマル65%・レア25%・限定10%（ツリーと同じ計算を、最初の夜からこの確率で使う）
  limitedBoost: { from: '2026-12-26', rate: 0.1 },
  siteUrl: 'https://petansayu.github.io/nostr-advent-tree/oshogatsu/',
  relays: ['wss://yabu.me', 'wss://relay-jp.nostr.wirednet.jp', 'wss://r.kojira.io'],
  organizerNpub: 'npub1eruvs9z0l2yfgvf5feh09z3y70vrz28p0nw24e8z7nw572guy2cqe4rm84',
  messageMaxChars: 100,
  words: { item: '寝た記録', place: '大広間' },
  normals: [
    n('omochi', 'おもち'),
    n('mikan', 'みかん'),
    n('daruma', 'だるま'),
    n('koma', 'こま'),
    n('hagoita', '羽子板'),
    n('temari', 'てまり'),
    n('tako', '凧'),
    n('otoshidama', 'お年玉袋'),
    n('dango', '三色だんご'),
    n('yutanpo', '湯たんぽ'),
    n('pillow', 'ふかふか枕'),
    n('shooting-star', '流れ星'),
  ],
  rares: [
    r('fuji', '富士山'),
    r('hawk', '鷹'),
    r('eggplant', 'なすび'),
    r('takarabune', '宝船'),
    r('maneki-neko', '招き猫'),
    r('purple-ostrich', '紫のダチョウ'),
    r('golden-sheep', '金のひつじ'),
    r('moon-rabbit', '月でもちつきするうさぎ'),
  ],
  limiteds: [
    l('santa-lost', 'サンタの忘れもの', '2026-12-26'),
    l('broom-rabbit', 'ほうきに乗るうさぎ', '2026-12-27'),
    l('giant-mochi', '巨大なおもち', '2026-12-28'),
    l('mikan-mountain', 'みかんの山', '2026-12-29'),
    l('datemaki-futon', '伊達巻の布団', '2026-12-30'),
    l('golden-bell', '金の鐘', '2026-12-31'),
  ],
  growth: [],
};
export default config;

/** 12/26 の開始時刻（日本時間） */
export const START_HOUR = 20;
/** 1日の切り替え（日本時間の朝5時） */
export const DAY_CHANGE_HOUR = 5;
/** お正月の日付。おみくじの記録の d タグにも使う */
export const NEW_YEAR = '2027-01-01';

export interface Fortune {
  id: string;
  name: string;
  /** 合計100 */
  weight: number;
  text: string;
}
/** 運勢。文も出やすさも 2026-12-23 にぺぇさんが確認済み。文だけは公開後も直せる */
export const fortunes: Fortune[] = [
  { id: 'daikichi', name: '大吉', weight: 20, text: 'いい夢のつづきが、現実にもやってきそう。やりたかったことを始めるのにぴったりの年です。' },
  { id: 'chukichi', name: '中吉', weight: 22, text: 'のんびり進むほど、いいことに気づける年。寄り道も楽しんで。' },
  { id: 'shokichi', name: '小吉', weight: 20, text: '小さなうれしいことが、ぽつぽつ続く年。見つけたらだれかに話してみて。' },
  { id: 'kichi', name: '吉', weight: 20, text: 'おだやかで、あたたかい年。よく寝て、よく食べるのがいちばんの開運です。' },
  { id: 'suekichi', name: '末吉', weight: 15, text: 'あとからじわじわ良くなる年。あせらず、おもちが焼けるのを待つ気持ちで。' },
  { id: 'usakichi', name: 'うさ吉', weight: 3, text: 'めったに出ない、うさぎの運勢！ぴょんとひと跳びで、思いがけない所まで行けそう。' },
];

/** 部屋に増えていく飾り。from の夜から出る（until があれば、その夜まで） */
export interface Prop {
  id: string;
  name: string;
  emoji: string;
  from: string;
  until?: string;
  /** 壁の絵の中の位置（左端・下端からの%）と幅（%） */
  x: number;
  y: number;
  w: number;
}
export const props: Prop[] = [
  { id: 'byobu', name: '金屏風', emoji: '🎴', from: NEW_YEAR, x: 28, y: 4, w: 17 },
  { id: 'shimekazari', name: 'しめ飾り', emoji: '🎍', from: NEW_YEAR, x: 13, y: 41, w: 9 },
  { id: 'bonsai', name: '松竹梅の盆栽', emoji: '🪴', from: NEW_YEAR, x: 78, y: 46.5, w: 9 },
  { id: 'kagamimochi', name: '鏡餅', emoji: '🍡', from: '2026-12-28', x: 11, y: 10, w: 13 },
  { id: 'jubako', name: 'おせちの重箱', emoji: '🍱', from: '2026-12-30', x: 77, y: 8, w: 11 },
  { id: 'bell', name: '除夜の鐘', emoji: '🔔', from: '2026-12-31', x: 28, y: 1, w: 12 },
  { id: 'shishimai', name: '獅子舞', emoji: '🦁', from: NEW_YEAR, x: 60, y: 2, w: 13 },
  { id: 'cleaning', name: '大掃除の道具', emoji: '🧹', from: '2026-12-27', until: '2026-12-27', x: 56, y: 1, w: 15 },
  { id: 'kadomatsu', name: '門松', emoji: '🎍', from: '2026-12-28', x: 1, y: 0, w: 13 },
  { id: 'kotatsu', name: 'こたつとみかん', emoji: '🍊', from: '2026-12-29', x: 40, y: 0, w: 19 },
  { id: 'box', name: '片付け中のツリーの飾り', emoji: '📦', from: '2026-12-26', x: 87, y: 0, w: 12 },
  { id: 'soba', name: '年越しそば', emoji: '🍜', from: '2026-12-31', x: 74, y: 0, w: 8 },
];

/** ぺぇうさのかくれ場所。その夜の部屋にだけいる */
export interface PeeusaSpot {
  night: string;
  /** assets/peeusa/<id>.png */
  id: string;
  /** この飾りの代わりに置く（なければ、いちばん手前に足す） */
  replaces?: string;
  x: number;
  y: number;
  w: number;
}
export const peeusaSpots: PeeusaSpot[] = [
  { night: '2026-12-26', id: 'futon', x: 9, y: 1, w: 17 },
  { night: '2026-12-27', id: 'shoji', x: 5, y: 6, w: 17 },
  { night: '2026-12-28', id: 'kadomatsu', replaces: 'kadomatsu', x: 1, y: 0, w: 15 },
  { night: '2026-12-29', id: 'mikan', x: 61, y: 0, w: 12 },
  { night: '2026-12-30', id: 'futon', x: 60, y: 0, w: 15 },
  { night: '2026-12-31', id: 'kotatsu', replaces: 'kotatsu', x: 40, y: 0, w: 19 },
  { night: NEW_YEAR, id: 'omikuji', x: 19, y: 0, w: 10 },
];

/** 絵が入るまでの仮の見た目 */
export const dreamEmoji: Record<string, string> = {
  omochi: '🍘', mikan: '🍊', daruma: '👹', koma: '🌀', hagoita: '🏸', temari: '🏐', tako: '🪁', otoshidama: '🧧', dango: '🍡',
  yutanpo: '♨️', pillow: '🛏️', 'shooting-star': '🌠', fuji: '🗻', hawk: '🦅', eggplant: '🍆', takarabune: '⛵', 'maneki-neko': '🐱',
  'purple-ostrich': '🪶', 'golden-sheep': '🐏', 'moon-rabbit': '🌕', 'santa-lost': '🎅', 'broom-rabbit': '🧹', 'giant-mochi': '⚪',
  'mikan-mountain': '⛰️', 'datemaki-futon': '🍥', 'golden-bell': '🔔',
};

export const FUTON_KINDS = 8;
