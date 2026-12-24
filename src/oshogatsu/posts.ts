import type { PostImage } from '../bot/images';
import type { YearConfig } from '../config/types';
import { addDays, daysBetween, jstMidnight } from '../core/date';
import { NEW_YEAR, START_HOUR } from './config';
import { nightsEnd, type Collected } from './core';

/**
 * 企画用アカウントの1日1回のお知らせの文面と時刻。
 * 文は 2026-12-23 にぺぇさんが確認済み（おやすみ大広間_投稿文の下書き.md）。変えるときは、もう一度確認してもらう。
 */
export const POST_HOUR = 21;
/** 同じ日に2回投稿しないための印（kind 1 のタグ） */
export const HALL_POST_TAG = 'oshogatsu-post';

/** 画像を付ける日（2026-12-24 ぺぇさん決定。始まりの日だけ） */
export const POST_IMAGES: Record<string, PostImage[]> = {
  '2026-12-26': [
    { file: 'now-open.jpg', dim: '1080x1350', alt: 'もういくつ寝るとお正月、開催中。今夜は、どんな夢？ 2026.12.26〜2027.1.1' },
    { file: 'guide.jpg', dim: '1080x1080', alt: '大広間の楽しみ方。布団に入る、枕元の夢を眺める、ぺぇうさを探す' },
  ],
};

/** この時刻に出すお知らせの日付。出す時間の外なら null（0時をまたいで遅れた前の日の分は出さない） */
export function dueDate(c: YearConfig, now: number): string | null {
  for (let d = c.startDate; d <= c.endDate; d = addDays(d, 1)) {
    const from = jstMidnight(d) + (d === c.startDate ? START_HOUR : POST_HOUR) * 3600;
    if (now >= from && now < jstMidnight(addDays(d, 1))) return d;
  }
  // 「今朝4:59まで寝られます」と書くので、朝5時を過ぎたら出さない
  return now >= jstMidnight(NEW_YEAR) && now < nightsEnd(c) ? NEW_YEAR : null;
}

/** ひつじの数（みんなが寝た回数）と、1回でも寝た人の数 */
export function counts(r: Collected): { sheep: number; people: number } {
  const all = [...r.byNight.values()].flat();
  return { sheep: all.length, people: new Set(all.map((s) => s.pubkey)).size };
}

const ROOM: Record<string, string> = {
  '2026-12-27': '大広間は大掃除のまっさいちゅう。',
  '2026-12-28': '大広間に鏡餅と門松がやってきました。',
  '2026-12-29': '大広間にこたつとみかんが出ました。',
  '2026-12-30': '大広間におせちの重箱が届きました。',
  '2026-12-31': '大広間には年越しそばと除夜の鐘。',
};

export function buildHallPost(c: YearConfig, date: string, n: { sheep: number; people: number }): string {
  const tail = `${c.siteUrl} #${c.tTag}`;
  const lines: string[] = [];
  if (date === NEW_YEAR) {
    lines.push(
      'あけましておめでとうございます！',
      '大広間に初日の出がのぼりました。',
      'おみくじを引けるのは、1/2の朝4:59まで。',
      'まだ寝ていない人は、今朝4:59まで寝られます。',
    );
    if (n.sheep > 0) lines.push(`${n.people}人で数えたひつじは${n.sheep}匹でした。今年もよろしくお願いします。`);
    return [...lines, tail].join('\n');
  }
  const dream = c.limiteds.find((o) => o.date === date)?.name;
  if (!dream) throw new Error(`${date} のお知らせはありません`);
  const left = daysBetween(date, NEW_YEAR);
  if (date === c.startDate) {
    lines.push(
      'もういくつ寝るとお正月？',
      '今夜から「おやすみ大広間」がはじまります！',
      '1日1回「おやすみ」を押すと、大広間のお布団に入って、夢をひとつ見られます。',
      `今夜だけの夢は「${dream}」。1日だけの参加も大歓迎です。`,
      `お正月まで、あと${left}回！`,
    );
  } else {
    lines.push(`あと${left}回寝るとお正月！`, ROOM[date]);
    if (date === c.endDate) {
      lines.push(`今夜だけの夢は「${dream}」です。朝4:59まで寝られます。`, '0時になったら、おみくじも引けます。よいお年を！');
    } else {
      lines.push(`今夜だけの夢は「${dream}」です。`);
      if (n.sheep > 0) lines.push(`みんなで数えたひつじは${n.sheep}匹。おやすみなさい。`);
    }
  }
  return [...lines, tail].join('\n');
}
