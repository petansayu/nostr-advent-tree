import type { YearConfig } from './types';

/**
 * Nostr Advent Tree 2026 の設定。
 * ★ normals / rares の並び順、gachaSalt、kind、dPrefix は公開後に絶対に変えない。
 *   変えると過去の飾りがすべて「結果が合わない」と判定されて消える。
 */
const config: YearConfig = {
  year: 2026,
  title: 'Nostr Advent Tree 2026',
  startDate: '2026-12-01',
  endDate: '2026-12-25',
  kind: 31225,
  dPrefix: 'advent-tree-2026',
  dPrefixTest: 'advent-tree-2026-test',
  tTag: 'adventtree2026',
  tTagTest: 'adventtree2026test',
  gachaSalt: 'nostr-advent-tree-2026',
  // 2026-12-06 ぺぇさん決定：限定が0人の日が出て寂しいので、12/6 から限定を 5% → 10% に（ノーマル 70% → 65%）
  limitedBoost: { from: '2026-12-06', rate: 0.1 },
  // 2026-12-12 ぺぇさん決定：12/13 からノーマルを 8 → 23 種類に（ノーマルの確率 65% は変えない）。絵は ぺぇさんの 24×24 をそのまま使う
  normalsAdded: {
    from: '2026-12-13',
    ornaments: [
      { id: 'pink-ball', name: 'ピンクの玉', rarity: 'normal' },
      { id: 'green-ball', name: '緑の玉', rarity: 'normal' },
      { id: 'purple-ball', name: '紫の玉', rarity: 'normal' },
      { id: 'aurora-ball', name: 'オーロラの玉', rarity: 'normal' },
      { id: 'gold-bell', name: '金のベル', rarity: 'normal' },
      { id: 'icicle', name: 'つらら', rarity: 'normal' },
      { id: 'gold-star', name: '金の星', rarity: 'normal' },
      { id: 'crescent-moon', name: '三日月', rarity: 'normal' },
      { id: 'gift-box', name: 'プレゼントの箱', rarity: 'normal' },
      { id: 'stocking', name: 'くつした', rarity: 'normal' },
      { id: 'candy', name: 'キャンディ', rarity: 'normal' },
      { id: 'chocolate', name: '板チョコ', rarity: 'normal' },
      { id: 'apple', name: 'りんご', rarity: 'normal' },
      { id: 'drum', name: 'ドラム', rarity: 'normal' },
      { id: 'rocking-horse', name: '木馬', rarity: 'normal' },
    ],
  },
  siteUrl: 'https://petansayu.github.io/nostr-advent-tree/2026/',
  relays: ['wss://yabu.me', 'wss://relay-jp.nostr.wirednet.jp', 'wss://r.kojira.io'],
  organizerNpub: 'npub1eruvs9z0l2yfgvf5feh09z3y70vrz28p0nw24e8z7nw572guy2cqe4rm84',
  messageMaxChars: 100,
  normals: [
    { id: 'red-ball', name: '赤い玉', rarity: 'normal' },
    { id: 'blue-ball', name: '青い玉', rarity: 'normal' },
    { id: 'gold-ball', name: '金の玉', rarity: 'normal' },
    { id: 'silver-bell', name: '銀のベル', rarity: 'normal' },
    { id: 'candy-cane', name: 'キャンディケーン', rarity: 'normal' },
    { id: 'pinecone', name: '松ぼっくり', rarity: 'normal' },
    { id: 'red-ribbon', name: '赤いリボン', rarity: 'normal' },
    { id: 'holly', name: 'ひいらぎ', rarity: 'normal' },
  ],
  rares: [
    { id: 'snowflake', name: '雪の結晶', rarity: 'rare' },
    { id: 'gingerbread', name: 'ジンジャーブレッドマン', rarity: 'rare' },
    { id: 'angel', name: '天使', rarity: 'rare' },
    { id: 'reindeer', name: 'トナカイ', rarity: 'rare' },
  ],
  limiteds: [
    { id: 'candle', name: 'ろうそく', rarity: 'limited', date: '2026-12-01' },
    { id: 'mitten', name: 'ミトン', rarity: 'limited', date: '2026-12-02' },
    { id: 'cocoa', name: 'ホットココア', rarity: 'limited', date: '2026-12-03' },
    { id: 'penguin', name: 'ペンギン', rarity: 'limited', date: '2026-12-04' },
    { id: 'purple-ostrich', name: '紫のダチョウ', rarity: 'limited', date: '2026-12-05' },
    { id: 'boots', name: '赤いブーツ', rarity: 'limited', date: '2026-12-06' },
    { id: 'cookie-milk', name: 'クッキーとミルク', rarity: 'limited', date: '2026-12-07' },
    { id: 'polar-bear', name: 'シロクマ', rarity: 'limited', date: '2026-12-08' },
    { id: 'zap', name: 'ザップの稲妻', rarity: 'limited', date: '2026-12-09' },
    { id: 'snow-rabbit', name: '雪うさぎ', rarity: 'limited', date: '2026-12-10' },
    { id: 'wreath', name: 'リース', rarity: 'limited', date: '2026-12-11' },
    { id: 'hedgehog', name: 'マフラーのハリネズミ', rarity: 'limited', date: '2026-12-12' },
    { id: 'golden-key', name: '金の鍵', rarity: 'limited', date: '2026-12-13' },
    { id: 'knit-hat', name: '毛糸の帽子', rarity: 'limited', date: '2026-12-14' },
    { id: 'owl', name: 'フクロウ', rarity: 'limited', date: '2026-12-15' },
    { id: 'purple-heart', name: '紫のハート', rarity: 'limited', date: '2026-12-16' },
    { id: 'snow-globe', name: 'スノードーム', rarity: 'limited', date: '2026-12-17' },
    { id: 'fox', name: 'キツネ', rarity: 'limited', date: '2026-12-18' },
    { id: 'relay-tower', name: 'リレーの電波塔', rarity: 'limited', date: '2026-12-19' },
    { id: 'music-box', name: 'オルゴール', rarity: 'limited', date: '2026-12-20' },
    { id: 'yuzu', name: 'ゆず', rarity: 'limited', date: '2026-12-21' },
    { id: 'squirrel', name: 'リス', rarity: 'limited', date: '2026-12-22' },
    { id: 'sleigh', name: 'そり', rarity: 'limited', date: '2026-12-23' },
    { id: 'cake', name: 'クリスマスケーキ', rarity: 'limited', date: '2026-12-24' },
    { id: 'santa-sack', name: 'サンタの袋', rarity: 'limited', date: '2026-12-25' },
  ],
  growth: [
    { id: 'snow', name: '雪', announce: '雪が降りはじめた！', threshold: 25, guaranteeDate: '2026-12-03' },
    { id: 'lights', name: 'イルミネーション', announce: 'イルミネーションが点いた！', threshold: 100, guaranteeDate: '2026-12-08' },
    { id: 'presents', name: 'プレゼント', announce: 'プレゼントが出現！', threshold: 200, guaranteeDate: '2026-12-13' },
    { id: 'snowman', name: '雪だるま', announce: '雪だるまが出現！', threshold: 300, guaranteeDate: '2026-12-18' },
    { id: 'aurora', name: 'オーロラ', announce: 'オーロラが出現！', threshold: 500, guaranteeDate: '2026-12-23' },
    { id: 'star', name: '頂上の星', announce: '星が灯った！', threshold: null, guaranteeDate: '2026-12-25' },
  ],
};

export default config;
