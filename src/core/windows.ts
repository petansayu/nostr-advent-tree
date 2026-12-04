import type { YearConfig } from '../config/types';
import { addDays, daysBetween } from './date';

/**
 * 窓のカレンダー（1〜25 の窓）の、開けられるかどうか。
 * - まだ来ていない日：開けられない
 * - 今日：その日に自分が飾ったら開けられる（ログインしていない人は開けられない）
 * - 過ぎた日：だれでも開けられる（期間のあとも）
 */
export type WindowState = 'future' | 'today-locked' | 'openable';

export function windowDates(config: YearConfig): string[] {
  const n = daysBetween(config.startDate, config.endDate) + 1;
  return Array.from({ length: n }, (_, i) => addDays(config.startDate, i));
}

export function windowState(date: string, today: string, decoratedToday: boolean): WindowState {
  if (date > today) return 'future';
  if (date === today) return decoratedToday ? 'openable' : 'today-locked';
  return 'openable';
}
