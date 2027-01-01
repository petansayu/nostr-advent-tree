import { decode, noteEncode, npubEncode } from 'nostr-tools/nip19';
import type { Event } from 'nostr-tools/core';
import { jstMidnight } from '../core/date';

/**
 * 「七草粥ゲームジャム」（2027-01-07〜01-15）。会場のページは別のリポジトリ（petansayu/nanakusa-jam）。
 * ここにあるのは、作品の投稿を集める処理と、企画用アカウントのお知らせの文面。
 */
export const JAM_TAG = '七草粥ゲームジャム';
export const JAM_SITE = 'https://petansayu.github.io/nanakusa-jam/';
/** 同じお知らせを2回投稿しないための印（kind 1 のタグ） */
export const JAM_POST_TAG = 'gamejam-post';
export const AWARDS = ['せり', 'なずな', 'ごぎょう', 'はこべら', 'ほとけのざ', 'すずな', 'すずしろ'];

/** 会場の works.js の1作品 */
export interface Work {
  title: string;
  by?: string;
  url: string;
  say?: string;
  prompt?: string;
  award?: string;
  /** 作者（お知らせでメンションする） */
  npub?: string;
  /** もとの投稿（note1…） */
  note?: string;
  /** 見本。お知らせも賞もなし */
  sample?: boolean;
}

/** works.js を読む。中身は JSON として読むだけで、プログラムとしては動かさない */
export function parseWorks(js: string): Work[] {
  const at = js.indexOf('window.WORKS');
  const list: unknown = JSON.parse(js.slice(js.indexOf('[', at), js.lastIndexOf(']') + 1));
  if (at < 0 || !Array.isArray(list)) throw new Error('works.js を読めませんでした');
  return list.map((w: Work) => {
    const url = new URL(w.url, JAM_SITE);
    if (!w.title || url.protocol !== 'https:') throw new Error('works.js に、作品名か https のURLがない作品があります');
    return { ...w, url: url.href };
  });
}

/** 1行にして、長すぎる分を切る。ほかの人へのメンションやハッシュタグは広めない */
export const oneLine = (s: string, max: number) => {
  const t = [...s.replace(/nostr:\w+/gi, '').replace(/[#＃]/g, '').replace(/\s+/g, ' ').trim()];
  return t.length > max ? `${t.slice(0, max - 1).join('')}…` : t.join('');
};

export const kanji = (n: number): string => {
  const d = '〇一二三四五六七八九';
  const t = Math.floor(n / 10);
  if (n > 99) return String(n);
  return t ? `${t > 1 ? d[t] : ''}十${n % 10 ? d[n % 10] : ''}` : d[n];
};
const bowl = (n: number) => (n ? `${kanji(n)}草粥` : '白粥');
const left = (n: number) => (n < 7 ? `七草粥まであと${7 - n}作品！` : '');

/** 日程のお知らせ。初詣のお知らせ（1/7・1/11 12:00、1/15 18:00）と重ならない時刻にする */
export const JAM_TIMES: Record<string, number> = { '2027-01-07': 9, '2027-01-11': 18, '2027-01-12': 9, '2027-01-14': 18 };
export const jamDue = (now: number): string | null =>
  Object.keys(JAM_TIMES).find((d) => now >= jstMidnight(d) + JAM_TIMES[d] * 3600 && now < jstMidnight(d) + 86400) ?? null;
/** 作品のお知らせを出す期間（投票が終わるまで） */
export const inWorkPeriod = (now: number) => now >= jstMidnight('2027-01-07') && now < jstMidnight('2027-01-15');

export interface Draft {
  key: string;
  content: string;
  tags: string[][];
}
const draft = (key: string, lines: (string | false)[], tags: string[][] = []): Draft => ({
  key,
  content: [...lines.filter(Boolean), `#${JAM_TAG}`].join('\n'),
  tags: [['t', JAM_TAG], [JAM_POST_TAG, key], ...tags],
});

/** 最初の告知（合図があったときだけ） */
export const openPost = (n: number) =>
  draft('open', [
    '🌿七草粥ゲームジャム、やります🌿',
    'AIと一緒に、七草粥のミニゲームやお遊びサイトを作りませんか？',
    'ルールは「どこかに7を入れる」だけ。7秒でも、7択でも、7回押すと壊れるでも。くだらないほど歓迎です！',
    '📅 投稿：1/7(木)〜1/11(月・祝)',
    '🗳 遊んで投票：1/12(火)〜1/14(木)',
    '🏆 発表：1/15(金) 賞は草の数だけ7つ',
    `作品が届くたびに、会場のお椀に草が1つ浮かびます。今はまだ${bowl(n)}。${left(n)}`,
    `🥣 会場（参加方法もここ） ${JAM_SITE}`,
    `🎮 見本ゲーム「7秒で七草粥」 ${JAM_SITE}7byo/`,
    '作るのは今日からOK。プログラミング経験ゼロでも大丈夫です。',
  ]);

export function schedulePost(date: string, n: number): Draft {
  const t: Record<string, (string | false)[]> = {
    '2027-01-07': [
      '🌿七草粥ゲームジャム、投稿スタートです！',
      '七草粥がテーマで、どこかに「7」が入ったゲームやサイトを待っています。',
      '会場のフォームに入れると、投稿の文ができます。投稿すると、お椀に草が浮かびます。',
      'しめきりは1/11(月・祝)。今日から作っても間に合います！',
    ],
    '2027-01-11': [
      '⏰七草粥ゲームジャム、作品の投稿は今日までです！',
      `ただいま${bowl(n)}。${left(n)}`,
      '5分で作ったものも、未完成も歓迎。かけこみ、お待ちしています。',
      '明日からは、みんなで遊んで投票です。',
    ],
    '2027-01-12': [
      `🗳七草粥ゲームジャム、投票スタート！${n}作品が浮かぶ${bowl(n)}になりました。`,
      '遊んで気に入った作品の投稿に、「なずな！」のように草の名前で返信してください。',
      'せり＝熱中した／なずな＝かわいい／ごぎょう＝作り込みがすごい／はこべら＝人にすすめたい／ほとけのざ＝眺めていられる／すずな＝音や演出が気持ちいい／すずしろ＝発想がおかしい',
      '1つの賞につき1人1票、自分の作品には投票できません。1/14(木)まで。',
    ],
    '2027-01-14': ['🗳七草粥ゲームジャム、投票は今日までです！', 'まだ遊んでいない作品があれば、ぜひ。好きな作品の投稿に、草の名前で返信してください。', '結果発表は明日の夜です。'],
  };
  if (!t[date]) throw new Error(`${date} のお知らせはありません`);
  return draft(date, [...t[date], `🥣 ${JAM_SITE}`]);
}

const pubkeyOf = (npub?: string): string | null => {
  if (!npub) return null;
  const d = decode(npub);
  if (d.type !== 'npub') throw new Error('npub の形が正しくありません');
  return d.data;
};
const author = (w: Work) => (w.npub ? `nostr:${w.npub}` : oneLine(w.by ?? '名無しの草', 40));
const mention = (w: Work): string[][] => {
  const p = pubkeyOf(w.npub);
  return p ? [['p', p]] : [];
};

export const workKey = (w: Work) => `work:${w.url}`;
export const workPost = (w: Work, n: number): Draft =>
  draft(
    workKey(w),
    ['🌿お椀に新しい草が浮かびました！', `「${oneLine(w.title, 60)}」 by ${author(w)}`, !!w.say && oneLine(w.say, 120), `🎮 ${w.url}`, `ただいま${bowl(n)}。${left(n)}`, `🥣 ${JAM_SITE}`],
    mention(w),
  );

/** 結果発表（合図があったときだけ）。賞が1つも入っていなければ投稿しない */
export function resultPost(works: Work[]): Draft {
  const won = AWARDS.flatMap((a) => works.filter((w) => w.award === a && !w.sample).map((w) => ({ a, w })));
  if (!won.length) throw new Error('works.js に賞が入っていません');
  const tags = [...new Map(won.flatMap(({ w }) => mention(w)).map((t) => [t[1], t])).values()];
  return draft(
    'result',
    ['🏆七草粥ゲームジャム、結果発表！', ...won.map(({ a, w }) => `🌿${a}賞「${oneLine(w.title, 60)}」 ${author(w)}`), '作ってくれた人、遊んでくれた人、ありがとうございました。作品はこれからも会場で遊べます。', `🥣 ${JAM_SITE}`],
    tags,
  );
}

export interface Entry {
  /** 作品名とURLを読み取れた */
  ok: boolean;
  title: string;
  url: string;
  say: string;
  prompt: string;
}
/** 会場の「投稿の形」で書かれた投稿から、作品名などを読み取る */
export function parseEntry(content: string): Entry {
  const field = (label: string) => content.match(new RegExp(`^[ \\t　]*${label}[ \\t　]*[:：][ \\t　]*(.*)$`, 'm'))?.[1].trim() ?? '';
  const urls = content.match(/https:\/\/[^\s"'<>「」（）、。]+/g) ?? [];
  const url = field('URL').match(/https:\/\/\S+/)?.[0] ?? urls.find((u) => !/\.(jpe?g|png|gif|webp|mp4|webm|mov)(\?|$)/i.test(u) && !u.startsWith(JAM_SITE)) ?? '';
  const title = field('作品名').replace(/^「(.*)」$/, '$1');
  return { ok: !!title && !!url, title, url, say: field('一言'), prompt: field('AIに最初に送った一言') };
}

/** 集めた投稿を、会場に載せる前の一覧にする */
export const toInbox = (events: Event[], names: Map<string, string>, organizer: string) =>
  [...new Map(events.map((e) => [e.id, e])).values()]
    .filter((e) => e.kind === 1 && e.pubkey !== organizer)
    .sort((a, b) => a.created_at - b.created_at)
    .map((e) => ({ ...parseEntry(e.content), by: names.get(e.pubkey) ?? '', npub: npubEncode(e.pubkey), note: noteEncode(e.id), at: new Date((e.created_at + 9 * 3600) * 1000).toISOString().slice(0, 16), content: e.content.slice(0, 1500) }));
