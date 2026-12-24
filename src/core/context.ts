import type { YearConfig } from '../config/types';
import { isDateString, jstDateOf, nowSec } from './date';

/** 本番 / テストの切り替えを含めた実行時の設定 */
export interface Ctx {
  config: YearConfig;
  test: boolean;
  /** テスト用：「今日の日付」の上書き */
  testDate: string | null;
  /** テスト用：「今の時」（0〜23）の上書き。?test=1&date=2026-12-25&hour=20 */
  testHour: number | null;
  /** スクリーンショット用：この日の終わりの状態を、見るだけで表示する（本番のデータでも使える） */
  snapshot: string | null;
  dPrefix: string;
  tTag: string;
}

export function makeCtx(config: YearConfig, search: string): Ctx {
  const p = new URLSearchParams(search);
  const test = p.get('test') === '1';
  const rawDate = p.get('date');
  const testDate = test && rawDate && isDateString(rawDate) ? rawDate : null;
  const rawHour = p.get('hour') ?? '';
  const testHour = test && /^([01]?\d|2[0-3])$/.test(rawHour) ? Number(rawHour) : null;
  const rawSnap = p.get('snapshot');
  const snapshot = rawSnap && isDateString(rawSnap) ? rawSnap : null;
  return {
    config,
    test,
    testDate,
    testHour,
    snapshot,
    dPrefix: test ? config.dPrefixTest : config.dPrefix,
    tTag: test ? config.tTagTest : config.tTag,
  };
}

/** 今日（日本時間）の日付。スクリーンショット用・テスト用の上書きがあればそれ */
export function today(ctx: Ctx, now = nowSec()): string {
  return ctx.snapshot ?? ctx.testDate ?? jstDateOf(now);
}

export type Phase = 'before' | 'during' | 'after';

export function phaseOf(ctx: Ctx, date: string): Phase {
  if (date < ctx.config.startDate) return 'before';
  if (date > ctx.config.endDate) return 'after';
  return 'during';
}

/** 完成のお祝い画面（参加の記録つき）を出し始める時（日本時間）。最終日の飾りがそろう夜から */
export const CELEBRATE_HOUR = 20;

/** 完成のお祝い画面を出してよいか：最終日の夜から、ずっと */
export function canCelebrate(ctx: Ctx, now = nowSec()): boolean {
  const t = today(ctx, now);
  if (t !== ctx.config.endDate) return t > ctx.config.endDate;
  return (ctx.testHour ?? new Date((now + 9 * 3600) * 1000).getUTCHours()) >= CELEBRATE_HOUR;
}

export const dTagFor = (ctx: Ctx, date: string) => `${ctx.dPrefix}:${date}`;
