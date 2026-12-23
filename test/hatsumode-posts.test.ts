import { describe, expect, it } from 'vitest';
import config from '../src/hatsumode/config';
import { buildShrinePost, dueDate, POST_TIMES } from '../src/hatsumode/posts';

const f = (s: string) => dueDate(Date.parse(`${s}+09:00`) / 1000);
const days = Object.keys(POST_TIMES);

describe('ゆるゆる初詣のお知らせ', () => {
  it('出す時間', () => {
    expect(f('2027-01-02T11:59:59')).toBeNull();
    expect(f('2027-01-02T12:00:00')).toBe('2027-01-02');
    expect(f('2027-01-02T23:59:59')).toBe('2027-01-02');
    expect(f('2027-01-03T00:00:00')).toBeNull();
    expect(f('2027-01-07T12:30:00')).toBe('2027-01-07');
    expect(f('2027-01-11T12:00:00')).toBe('2027-01-11');
    expect(f('2027-01-15T17:59:59')).toBeNull();
    expect(f('2027-01-15T18:00:00')).toBe('2027-01-15');
    expect(f('2027-01-16T00:00:00')).toBeNull();
  });
  it('確認済みの文面（4回分）', () => {
    expect(days.map((d) => buildShrinePost(config, d, { people: 34, works: 120 })).join('\n\n')).toMatchSnapshot();
  });
  it('0のときは数を出さない', () => {
    for (const d of days) expect(buildShrinePost(config, d, { people: 0, works: 0 })).not.toMatch(/0[人枚]/);
  });
});
