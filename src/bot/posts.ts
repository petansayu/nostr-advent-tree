import type { GrowthStage, YearConfig } from '../config/types';
import { addDays, daysBetween } from '../core/date';
import { growthState, isAchieved } from '../core/growth';

/**
 * 企画用アカウントの毎日のお知らせ（朝・昼・晩）の文面。
 * サイトと同じ設定ファイル・同じ判定コードから数字を入れる。
 */
export type Slot = 'morning' | 'noon' | 'evening';

export interface PostInput {
  config: YearConfig;
  date: string; // 日本時間の今日
  slot: Slot;
  /** いまの有効な飾りの数 */
  total: number;
  /** 24時間前の有効な飾りの数（その間に出た演出を見つけるため） */
  totalDayAgo: number;
  /** アドベントカレンダーの記事のURL（GitHub の Variables の ARTICLE_URL）。空なら足さない */
  articleUrl?: string | null;
  /** 最終日の朝だけ：前の日までの飾りの合計（PCが3つのリレーで数えて渡す）。なければ、数の入らない文面にする */
  finalTotal?: number | null;
}

/** 記事のリンクを足す日数（最終日とその前の日。2026年なら 12/24・12/25） */
export const ARTICLE_DAYS = 2;

/** ARTICLE_URL の値を確かめる。https:// で始まる1つのURLだけ受け付け、それ以外は null（今までどおりの文面） */
export function normalizeArticleUrl(raw: string | undefined | null): string | null {
  const v = (raw ?? '').trim();
  if (!v || /\s/.test(v)) return null;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' ? v : null;
  } catch {
    return null;
  }
}

/** 記事のリンクの行（入れる日でなければ null） */
export function articleLine(config: YearConfig, date: string, articleUrl: string | null | undefined): string | null {
  const url = normalizeArticleUrl(articleUrl);
  if (!url || date > config.endDate || date < addDays(config.endDate, -(ARTICLE_DAYS - 1))) return null;
  return `Nostr Advent Calendar ${config.year} にこの企画の記事を書きました → ${url}`;
}

/** 日本時間の時刻から、どの時間帯の投稿かを決める（Actions の遅れを見込んで幅をとる） */
export function slotForHour(jstHour: number): Slot {
  if (jstHour < 10) return 'morning';
  if (jstHour < 16) return 'noon';
  return 'evening';
}

/** この24時間で新しく出た演出（頂上の星は朝・晩の特別な文面で扱うので除く） */
export function newStages(config: YearConfig, date: string, total: number, totalDayAgo: number, yesterday: string): GrowthStage[] {
  return config.growth.filter(
    (s) => s.id !== 'star' && isAchieved(s, total, date) && !isAchieved(s, totalDayAgo, yesterday),
  );
}

export function buildPost(input: PostInput, yesterday: string): string {
  const body = buildBody(input, yesterday);
  const line = articleLine(input.config, input.date, input.articleUrl);
  return line ? `${body}\n${line}` : body;
}

function buildBody(input: PostInput, yesterday: string): string {
  const { config, date, slot, total } = input;
  const day = daysBetween(config.startDate, date) + 1;
  const last = date === config.endDate;
  const tail = `${config.siteUrl} #${config.tTag}`;
  const limited = config.limiteds.find((o) => o.date === date);

  if (slot === 'morning') {
    // ぺぇさんが決めた文（2026-12-24）。このまま、数だけ入れる
    if (last && input.finalTotal)
      return `${config.title}、いよいよ最終日です🎄 12/24までで${input.finalTotal}個の飾りがツリーに集まりました。オーナメントを押すと、飾った人とメッセージが見られます。 今日の限定オーナメントで、ツリーを一緒に完成させましょう。\n${tail}`;
    if (last)
      return [
        `ついに最終日！${config.title}は${day}日目。`,
        `今日の限定オーナメントは「${limited?.name}」です。`,
        'ツリーのてっぺんの星も光りました。最後の飾りを待っています！',
        tail,
      ].join('\n');
    return [`おはようございます！${config.title}は${day}日目。`, `今日の限定オーナメントは「${limited?.name}」です。`, tail].join('\n');
  }

  if (slot === 'noon') {
    const fresh = newStages(config, date, total, input.totalDayAgo, yesterday);
    if (fresh.length > 0) {
      return [fresh.map((s) => s.announce).join('\n'), `いまツリーには${total}個の飾り！`, tail].join('\n');
    }
    const g = growthState(config, total, date);
    const lines = [`いまツリーには${total}個の飾り！`];
    if (g.next) lines.push(`あと${g.next.remaining}個で「${g.next.stage.name}」が出現します。`);
    lines.push(tail);
    return lines.join('\n');
  }

  // evening
  if (last)
    return [
      '星が灯りました。ご参加ありがとう！',
      `ツリーには${total}個の飾りが集まりました（今日の23:59まで、まだ飾れます）。`,
      tail,
    ].join('\n');
  return ['今日のガチャは23:59まで。まだの人は忘れずに！', tail].join('\n');
}

/**
 * お知らせを送るリレー。サイトのリレーに加えて、GitHub からも届く海外の大きなリレーにも送る（2026-12-01 に GitHub から試して、nos.lol と nostr.mom は届いた。damus は届かない回があった）。
 * （やぶみは GitHub が使うネットワークによっては書き込みを断り、ほかの2つは GitHub からつながらないため）
 * 飾りを読むのは、今までどおりサイトのリレーだけ。
 */
export const postRelays = (config: YearConfig) => [...config.relays, 'wss://nos.lol', 'wss://relay.damus.io', 'wss://nostr.mom'];

/** 同じ時間帯に2回投稿しないための印（kind 1 のタグ） */
export const POST_TAG = 'advent-tree-post';
export const postKey = (date: string, slot: Slot) => `${date}:${slot}`;
