import { describe, expect, it } from 'vitest';
import config, { NEW_YEAR } from '../src/oshogatsu/config';
import { buildHallPost, dueDate } from '../src/oshogatsu/posts';

const jst = (s: string) => Date.parse(`${s}+09:00`) / 1000;
const days = [...config.limiteds.map((l) => l.date!), NEW_YEAR];

describe('大広間のお知らせ', () => {
  it('出す時間', () => {
    const f = (s: string) => dueDate(config, jst(s));
    expect(f('2026-12-26T19:59:59')).toBeNull();
    expect(f('2026-12-26T20:00:00')).toBe('2026-12-26');
    expect(f('2026-12-27T00:00:00')).toBeNull();
    expect(f('2026-12-27T20:59:59')).toBeNull();
    expect(f('2026-12-27T21:30:00')).toBe('2026-12-27');
    expect(f('2026-12-31T23:59:59')).toBe('2026-12-31');
    expect(f('2027-01-01T00:00:00')).toBe(NEW_YEAR);
    expect(f('2027-01-01T04:59:59')).toBe(NEW_YEAR);
    expect(f('2027-01-01T05:00:00')).toBeNull();
    expect(f('2027-01-01T21:00:00')).toBeNull();
  });
  it('確認済みの文面（7回分）', () => {
    expect(days.map((d) => buildHallPost(config, d, { sheep: 45, people: 12 })).join('\n\n')).toMatchSnapshot();
  });
  it('ひつじが0匹なら、ひつじの行を出さない', () => {
    for (const d of days) expect(buildHallPost(config, d, { sheep: 0, people: 0 })).not.toContain('ひつじ');
  });
});
