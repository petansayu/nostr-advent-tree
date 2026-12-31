import type { Event } from 'nostr-tools/core';
import { expect, test } from 'vitest';
import { missingRecords } from '../scripts/lib/records';

const ev = (id: string, pubkey: string, d: string, created_at: number): Event => ({ id, pubkey, created_at, kind: 31225, tags: [['d', d]], content: '', sig: '' });

test('やぶみに無い記録と、古い版しか無い記録だけを、いちばん新しい版で選ぶ', () => {
  const a1 = ev('a1', 'A', 'x', 1);
  const a2 = ev('a2', 'A', 'x', 2);
  const b = ev('b', 'B', 'x', 1);
  const c = ev('c', 'C', 'x', 1);
  const people = new Set(['A', 'B']);
  expect(missingRecords([a1, a2, b, c], [a1, b], people).map((e) => e.id)).toEqual(['a2']);
  expect(missingRecords([a2, b, c], [], people).map((e) => e.id)).toEqual(['a2', 'b']); // 数えない人（C）は送らない
  expect(missingRecords([a1, b], [a2, b], people)).toEqual([]); // やぶみのほうが新しければ送らない
});
