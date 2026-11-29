/** 日本時間（UTC+9、夏時間なし）で日付を扱う */
const JST_OFFSET_SEC = 9 * 3600;

const pad = (n: number) => String(n).padStart(2, '0');

/** UNIX秒 → 日本時間の 'YYYY-MM-DD' */
export function jstDateOf(unixSec: number): string {
  const d = new Date((unixSec + JST_OFFSET_SEC) * 1000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** 'YYYY-MM-DD' の日本時間0時 → UNIX秒 */
export function jstMidnight(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 1000 - JST_OFFSET_SEC;
}

export function isDateString(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  return jstDateOf(jstMidnight(s)) === s;
}

/** 'YYYY-MM-DD' に n日足す */
export function addDays(date: string, n: number): string {
  return jstDateOf(jstMidnight(date) + n * 86400);
}

/** a から b まで何日か（b - a） */
export function daysBetween(a: string, b: string): number {
  return Math.round((jstMidnight(b) - jstMidnight(a)) / 86400);
}

/** '2026-12-10' → '12月10日' */
export function formatJa(date: string): string {
  const [, m, d] = date.split('-').map(Number);
  return `${m}月${d}日`;
}

/** '2026-12-10' → '12/10' */
export function formatSlash(date: string): string {
  const [, m, d] = date.split('-').map(Number);
  return `${m}/${d}`;
}

export const nowSec = () => Math.floor(Date.now() / 1000);
