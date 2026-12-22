import type { Event } from 'nostr-tools/core';
import { finalizeEvent, generateSecretKey, getPublicKey } from 'nostr-tools/pure';
import { dTagFor } from '../core/context';
import { nowSec } from '../core/date';
import { NEW_YEAR } from './config';
import { drawDream, drawFortune, isNewYear, nightsUntil } from './core';
import type { HallStore } from './store';

/** テスト用の仮の人（n人。ときどき休む） */
export function fakeEvents(store: HallStore, n: number) {
  const { config } = store.ctx;
  const out: Event[] = [];
  for (let i = 0; i < n; i++) {
    const sk = generateSecretKey();
    const pk = getPublicKey(sk);
    const make = (date: string, tag: string[]) =>
      out.push(finalizeEvent({ kind: config.kind, created_at: nowSec() - (n - i) * 60, content: `むにゃむにゃ${i + 1}`, tags: [['d', dTagFor(store.ctx, date)], tag, ['t', store.ctx.tTag]] }, sk));
    nightsUntil(config, store.now()).forEach((d, k) => (i + k) % 5 !== 4 && make(d, ['dream', drawDream(config, pk, d).id]));
    if (isNewYear(store.now()) && i % 3 !== 2) make(NEW_YEAR, ['omikuji', drawFortune(config, pk).id]);
  }
  return out;
}
