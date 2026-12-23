import type { Event } from 'nostr-tools/core';
import { finalizeEvent, generateSecretKey, getPublicKey } from 'nostr-tools/pure';
import { dTagFor } from '../core/context';
import { nowSec } from '../core/date';
import { drawMikuji, drawYume, kakiKey, mikujiKey, YUME_KEY } from './core';
import type { ShrineStore } from './store';

const ema = ['家内安全', '今年こそ早起きできますように', '健康第一', 'おいしいものをたくさん食べて、よく寝て、元気にすごす一年にしたい', '積みゲーがへりますように🎮', 'みんなが笑って暮らせますように', 'Nostrがもっと楽しくなりますように！', '合格祈願', '鬱蒼とした薔薇園を憂う', 'たくさん寝る'];
const kakizome = ['初日の出', '夢', '謹賀新年', 'おもち', '健康', 'ゆっくりいこう', 'スーパーひつじ', '早寝早起', '福🐑', 'がんばらない'];

/** テスト用の仮の人（n人） */
export function fakeEvents(store: ShrineStore, n: number): Event[] {
  const { config } = store.ctx;
  const day = store.day() ?? config.endDate;
  const out: Event[] = [];
  for (let i = 0; i < n; i++) {
    const sk = generateSecretKey();
    const pk = getPublicKey(sk);
    const make = (key: string, tag: string[], content = '') =>
      out.push(finalizeEvent({ kind: config.kind, created_at: nowSec() - (n - i) * 60, content, tags: [['d', dTagFor(store.ctx, key)], tag, ['t', store.ctx.tTag]] }, sk));
    if (i % 3 !== 2) make(YUME_KEY, ['yume', drawYume(config, pk).id]);
    if (i % 4 !== 3) make(mikujiKey(day), ['omikuji', drawMikuji(config, pk, day).id]);
    const isEma = i % 2 === 0;
    make(kakiKey(day), ['style', isEma ? 'ema' : 'kakizome'], (isEma ? ema : kakizome)[Math.floor(i / 2) % 10]);
  }
  return out;
}
