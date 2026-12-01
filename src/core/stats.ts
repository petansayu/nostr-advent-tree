import type { YearConfig } from '../config/types';
import { addDays } from './date';
import type { Decoration } from './validate';

/** 記事用の、日ごとの数字（飾りの判定はサイトと同じ collectDecorations の結果を使う） */
export interface DayStats {
  date: string;
  /** その日の有効な飾りの数 */
  decorations: number;
  /** その日までの累計 */
  cumulative: number;
  /** その日に参加した人数（1人1日1個なので、飾りの数と同じ） */
  people: number;
  rare: number;
  limited: number;
}

export interface Stats {
  days: DayStats[];
  /** 期間全体の参加人数（1回でも参加した人） */
  totalPeople: number;
  /** 数えた日（days）すべてに参加した人の数 */
  everyDay: number;
  total: number;
}

/** 開始日から lastDate（期間の最終日を超えない）までを数える */
export function computeStats(config: YearConfig, byDate: Map<string, Decoration[]>, lastDate: string): Stats {
  const end = lastDate < config.endDate ? lastDate : config.endDate;
  const days: DayStats[] = [];
  const perPerson = new Map<string, number>();
  let cumulative = 0;
  for (let d = config.startDate; d <= end; d = addDays(d, 1)) {
    const list = byDate.get(d) ?? [];
    cumulative += list.length;
    for (const x of list) perPerson.set(x.pubkey, (perPerson.get(x.pubkey) ?? 0) + 1);
    days.push({
      date: d,
      decorations: list.length,
      cumulative,
      people: new Set(list.map((x) => x.pubkey)).size,
      rare: list.filter((x) => x.ornament.rarity === 'rare').length,
      limited: list.filter((x) => x.ornament.rarity === 'limited').length,
    });
  }
  const everyDay = days.length === 0 ? 0 : [...perPerson.values()].filter((n) => n === days.length).length;
  return { days, totalPeople: perPerson.size, everyDay, total: cumulative };
}

const HEAD = ['日付', '飾りの数', '累計', '参加人数', 'レア', '限定'];

/** CSV（Excel で文字化けしないよう、先頭に BOM を付けるのは書き出す側） */
export function statsCsv(s: Stats): string {
  const rows = [HEAD, ...s.days.map((d) => [d.date, d.decorations, d.cumulative, d.people, d.rare, d.limited])];
  return rows.map((r) => r.join(',')).join('\r\n') + '\r\n';
}

export function summaryCsv(s: Stats, counted: { from: string; to: string; at: string }, extra: (string | number)[][] = []): string {
  const rows: (string | number)[][] = [
    ['項目', '値'],
    ['数えた期間', `${counted.from}〜${counted.to}`],
    ['数えた日時', counted.at],
    ['飾りの合計', s.total],
    ['期間全体の参加人数', s.totalPeople],
    [`毎日参加した人（${s.days.length}日すべて）`, s.everyDay],
    ...extra,
  ];
  return rows.map((r) => r.join(',')).join('\r\n') + '\r\n';
}
