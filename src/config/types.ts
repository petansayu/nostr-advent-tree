export type Rarity = 'normal' | 'rare' | 'limited';

export interface Ornament {
  id: string;
  name: string;
  rarity: Rarity;
  /** 限定のみ: 'YYYY-MM-DD' */
  date?: string;
}

export interface GrowthStage {
  id: string;
  name: string;
  /** お知らせの文面（「イルミネーションが点いた！」など） */
  announce: string;
  /** 合計数の目安。null は日付のみ */
  threshold: number | null;
  /** 保証日 'YYYY-MM-DD' */
  guaranteeDate: string;
}

export interface YearConfig {
  year: number;
  title: string;
  /** 開催期間（日本時間の日付） */
  startDate: string;
  endDate: string;
  kind: number;
  /** dタグの頭（コロンの前まで） */
  dPrefix: string;
  dPrefixTest: string;
  tTag: string;
  tTagTest: string;
  /** ガチャに混ぜる文字列（先頭のコロンは含めない） */
  gachaSalt: string;
  /**
   * この日（日本時間）から、限定が出る確率を上げる（上げたぶんはノーマルから減らす。レアはそのまま）。
   * 上げる前の結果も、ずっと有効として扱う（古いページのまま飾った人の飾りが消えないように）。
   */
  limitedBoost?: { from: string; rate: number };
  /**
   * この日（日本時間）から、ノーマルの種類を増やす（normals のうしろに足す）。ノーマルの確率は変えない。
   * 足す前の結果も、ずっと有効として扱う。並び順は公開後に変えないこと。
   */
  normalsAdded?: { from: string; ornaments: Ornament[] };
  /** 公開URL（kind 1 の投稿に入れる） */
  siteUrl: string;
  relays: string[];
  /** 企画用アカウントの npub。空ならミュートリストを使わない */
  organizerNpub: string;
  /** 並び順は公開後に変えないこと */
  normals: Ornament[];
  rares: Ornament[];
  limiteds: Ornament[];
  growth: GrowthStage[];
  messageMaxChars: number;
  /** 画面の文で使う呼び名（ないときは「飾り」「ツリー」） */
  words?: { item: string; place: string };
}
