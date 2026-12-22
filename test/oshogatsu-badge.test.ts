import { describe, expect, it } from 'vitest';
import { BADGE_FROM, hallBadgeAwardTagSets, hallBadgeDefinitionTags, hallBadgePost, participants } from '../src/oshogatsu/badge';
import config from '../src/oshogatsu/config';
import type { Collected } from '../src/oshogatsu/core';

describe('参加記念バッジ', () => {
  it('贈れるのは、おみくじの締め切り（1/2 朝5時）から', () => expect(BADGE_FROM).toBe(Date.parse('2027-01-02T05:00:00+09:00') / 1000));
  it('寝た人と、おみくじだけの人を、重ならずに数える', () => {
    const r = { byNight: new Map([['2026-12-26', [{ pubkey: 'b' }, { pubkey: 'a' }]], ['2026-12-27', [{ pubkey: 'a' }]]]), omikuji: new Map([['c', {}], ['a', {}]]) } as unknown as Collected;
    expect(participants(r)).toEqual(['a', 'b', 'c']);
  });
  it('100人ずつに分ける', () => {
    const sets = hallBadgeAwardTagSets(config, 'org', Array.from({ length: 205 }, (_, i) => `p${i}`));
    expect(sets.map((s) => s.length - 1)).toEqual([100, 100, 5]);
    expect(sets[2][0]).toEqual(['a', '30009:org:oshogatsu-2027-participant']);
  });
  it('名前・説明・お知らせの文', () => {
    expect(hallBadgeDefinitionTags(config)).toMatchSnapshot();
    expect(hallBadgePost(config, 12)).toMatchSnapshot();
  });
});
