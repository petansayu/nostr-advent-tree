import { expect, test } from 'vitest';
import { ABOUTS, ACCOUNT_NAME, nextProfile, TREE_NAME } from '../src/bot/profile';

const jst = (s: string) => Date.parse(`${s}:00+09:00`) / 1000;
const tree = { name: TREE_NAME, display_name: TREE_NAME, about: 'ツリー', lud16: 'a@b.c' };
const hall = nextProfile(tree, jst('2026-12-26T20:00'))!;

test('12/26 20:00 から変わり、ほかの項目は残る', () => {
  expect(nextProfile(tree, jst('2026-12-26T19:59'))).toBeNull();
  expect(hall).toMatchObject({ name: ACCOUNT_NAME, display_name: ACCOUNT_NAME, about: ABOUTS[0].about, lud16: 'a@b.c' });
});
test('変えたあとは、1/2 の朝5時まで何もしない', () => {
  expect(nextProfile(hall, jst('2027-01-02T04:59'))).toBeNull();
  const shrine = nextProfile(hall, jst('2027-01-02T12:00'))!;
  expect(shrine.about).toBe(ABOUTS[1].about);
  expect(nextProfile(shrine, jst('2027-01-07T12:00'))).toBeNull();
});
test('手で直したプロフィールと、企画が終わったあとは変えない', () => {
  expect(nextProfile({ ...tree, name: '別の名前' }, jst('2026-12-26T20:00'))).toBeNull();
  expect(nextProfile({ ...hall, about: '手で書いた' }, jst('2027-01-02T12:00'))).toBeNull();
  expect(nextProfile(tree, jst('2027-01-16T00:00'))).toBeNull();
});
