import type { PostImage } from '../bot/images';
import type { YearConfig } from '../config/types';
import { addDays, jstMidnight } from '../core/date';
import type { Collected } from './core';

/**
 * 企画用アカウントのお知らせ（4回）の文面と時刻。
 * 文は 2026-12-23 にぺぇさんが確認済み（ゆるゆる初詣_投稿文の下書き.md）。変えるときは、もう一度確認してもらう。
 */
export const POST_TIMES: Record<string, number> = { '2027-01-02': 12, '2027-01-07': 12, '2027-01-11': 12, '2027-01-15': 18 };
/** 同じ日に2回投稿しないための印（kind 1 のタグ） */
export const SHRINE_POST_TAG = 'hatsumode-post';

/** 画像を付ける日（2026-12-24 ぺぇさん決定。始まりの日だけ） */
export const POST_IMAGES: Record<string, PostImage[]> = {
  '2027-01-02': [
    { file: 'now-open.jpg', dim: '1080x1350', alt: 'ゆるゆる初詣、開催中。今年の願いを、一枚に。2027.1.2〜1.15' },
    { file: 'guide.jpg', dim: '1080x1080', alt: '境内でできること。絵馬に願いを書く、書き初めを飾る、おみくじを引く' },
  ],
};

/** この時刻に出すお知らせの日付。その日の 23:59 を過ぎた分は出さない */
export function dueDate(now: number): string | null {
  return Object.keys(POST_TIMES).find((d) => now >= jstMidnight(d) + POST_TIMES[d] * 3600 && now < jstMidnight(addDays(d, 1))) ?? null;
}

export interface Counts {
  people: number;
  works: number;
}
export const counts = (r: Collected): Counts => ({ people: r.people.size, works: r.kaki.length });

/** 数が0のときは、その行（1/15 は数だけ）を出さない */
export function buildShrinePost(c: YearConfig, date: string, { people, works }: Counts): string {
  const text: Record<string, (string | false)[]> = {
    '2027-01-02': [
      `「${c.title}」がはじまりました！`,
      '今年の初夢を引いて、おみくじを引いて、絵馬か書き初めを飾れます。',
      '初夢は1人1回、おみくじと絵馬・書き初めは1日1回。',
      'Nostrのアカウントがなくても、名前だけで参加できます。',
      '1/15まで、いつでもふらっとお参りにどうぞ。',
    ],
    '2027-01-07': [
      '今日は七草がゆの日。',
      `${c.title}の境内にも、大きなお鍋が出ています。`,
      people > 0 && works > 0 && `ここまでにお参りした人は${people}人、飾られた作品は${works}枚。`,
      'おなかを休めながら、のんびりどうぞ。',
    ],
    '2027-01-11': [
      '今日は鏡開き。境内でおしるこをふるまっています。',
      works > 0 && `飾られた絵馬と書き初めは${works}枚になりました。`,
      '1/15の夜は、みんなの作品を焚き上げる「どんど焼き」です。',
    ],
    '2027-01-15': [
      'どんど焼きがはじまりました。',
      `みんなの絵馬と書き初め${works > 0 ? `${works}枚` : ''}が、煙といっしょに空へのぼっていきます。`,
      'お参りは、明日の朝4:59まで。作品はこのあともページで見られます。',
      '今年もいい年になりますように。',
    ],
  };
  if (!text[date]) throw new Error(`${date} のお知らせはありません`);
  return [...text[date].filter(Boolean), `${c.siteUrl} #${c.tTag}`].join('\n');
}
