import type { YearConfig } from '../config/types';
import { addDays, daysBetween } from './date';
import type { Decoration } from './validate';

/**
 * 参加した日数の記録（お祝い画面・記事用の集計・皆勤賞で使う）。
 * 順位は付けず、参加した日数で3つの枠に分ける（ぺぇさん決定 2026-12-01）。
 *   皆勤賞             … 期間の全日（2026年は25日）
 *   いっぱい来てくれた … 8割以上（20日以上）
 *   まあまあ来てくれた … 5割以上（12.5日 → 切り上げて13日以上）
 * 上の枠に入った人は、下の枠には重ねて出さない。
 * 飾りの判定は、サイトと同じ collectDecorations の結果を使う。
 */

export type TierId = 'perfect' | 'many' | 'some';

export interface Tier {
  id: TierId;
  label: string;
  /** この日数以上で入る */
  minDays: number;
}

export interface Attendee {
  pubkey: string;
  /** 参加した日数 */
  days: number;
  /** 一番長く続けて参加した日数 */
  longestStreak: number;
  tier: TierId | null;
}

export interface Attendance {
  /** 期間の日数（2026年は25日） */
  periodDays: number;
  tiers: Tier[];
  /** 参加したすべての人（日数の多い順 → 連続の長い順 → 公開鍵の順） */
  attendees: Attendee[];
  /** 数えた最後の日 */
  until: string;
}

export function tiersFor(config: YearConfig): Tier[] {
  const n = daysBetween(config.startDate, config.endDate) + 1;
  return [
    { id: 'perfect', label: '皆勤賞', minDays: n },
    { id: 'many', label: 'いっぱい来てくれた', minDays: Math.ceil(n * 0.8) },
    { id: 'some', label: 'まあまあ来てくれた', minDays: Math.ceil(n * 0.5) },
  ];
}

/** 開始日から lastDate（期間の最終日を超えない）までの参加を数える */
export function computeAttendance(config: YearConfig, byDate: Map<string, Decoration[]>, lastDate: string): Attendance {
  const end = lastDate < config.endDate ? lastDate : config.endDate;
  const tiers = tiersFor(config);
  const days = new Map<string, number>();
  const streak = new Map<string, number>();
  const longest = new Map<string, number>();
  for (let d = config.startDate; d <= end; d = addDays(d, 1)) {
    const today = new Set((byDate.get(d) ?? []).map((x) => x.pubkey));
    for (const pk of today) {
      days.set(pk, (days.get(pk) ?? 0) + 1);
      const s = (streak.get(pk) ?? 0) + 1;
      streak.set(pk, s);
      if (s > (longest.get(pk) ?? 0)) longest.set(pk, s);
    }
    // この日に来なかった人は、連続が切れる
    for (const pk of streak.keys()) if (!today.has(pk)) streak.set(pk, 0);
  }
  const attendees: Attendee[] = [...days].map(([pubkey, n]) => ({
    pubkey,
    days: n,
    longestStreak: longest.get(pubkey) ?? 0,
    tier: tiers.find((t) => n >= t.minDays)?.id ?? null,
  }));
  attendees.sort((a, b) => b.days - a.days || b.longestStreak - a.longestStreak || (a.pubkey < b.pubkey ? -1 : a.pubkey > b.pubkey ? 1 : 0));
  return { periodDays: tiers[0].minDays, tiers, attendees, until: end };
}

/** 枠ごとの人（上の枠から順に） */
export function byTier(a: Attendance): { tier: Tier; people: Attendee[] }[] {
  return a.tiers.map((tier) => ({ tier, people: a.attendees.filter((x) => x.tier === tier.id) }));
}

/** CSV の1マス（カンマ・改行・引用符を含む名前や、Excel が式として読む名前でも崩れないように） */
function cell(v: string | number): string {
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** 記事用：参加したすべての人（枠・名前・npub・参加日数・最長の連続日数） */
export function attendanceCsv(a: Attendance, names: Map<string, string>, npub: (pk: string) => string): string {
  const label = new Map(a.tiers.map((t) => [t.id, t.label]));
  const rows: (string | number)[][] = [['枠', '名前', 'npub', '参加日数', '最長の連続日数']];
  for (const x of a.attendees) rows.push([x.tier ? label.get(x.tier)! : '', names.get(x.pubkey) ?? '', npub(x.pubkey), x.days, x.longestStreak]);
  return rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

/** 期間全体の集計に足す行（枠ごとの人数） */
export function attendanceSummaryRows(a: Attendance): (string | number)[][] {
  return byTier(a).map(({ tier, people }) => [`${tier.label}（${tier.id === 'perfect' ? `${a.periodDays}日すべて` : `${tier.minDays}日以上`}）`, people.length]);
}
