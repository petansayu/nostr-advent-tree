import type { YearConfig } from '../config/types';
import { isDateString, jstDateOf, nowSec } from './date';

/** 本番 / テストの切り替えを含めた実行時の設定 */
export interface Ctx {
  config: YearConfig;
  test: boolean;
  /** テスト用：「今日の日付」の上書き */
  testDate: string | null;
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
  const rawSnap = p.get('snapshot');
  const snapshot = rawSnap && isDateString(rawSnap) ? rawSnap : null;
  return {
    config,
    test,
    testDate,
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

export const dTagFor = (ctx: Ctx, date: string) => `${ctx.dPrefix}:${date}`;
