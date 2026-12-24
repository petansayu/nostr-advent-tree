import { createHash } from 'node:crypto';
import { finalizeEvent, generateSecretKey, getPublicKey } from 'nostr-tools/pure';
import { describe, expect, it } from 'vitest';
import tree from '../src/config/2026';
import { makeCtx } from '../src/core/context';
import { checkEvent, optsFor } from '../src/core/validate';
import config, { fortunes, NEW_YEAR, peeusaSpots } from '../src/oshogatsu/config';
import { canDrawOmikuji, checkOne, collect, drawDream, drawFortune, isNewYear, nightsUntil, propsAt, roomAt, sleepableNight, sleepsLeft } from '../src/oshogatsu/core';

const jst = (s: string) => Date.parse(`${s}+09:00`) / 1000;
const pk = (i: number) => createHash('sha256').update(`p${i}`).digest('hex');
const ctx = makeCtx(config, '');
const none = new Set<string>();

describe('部屋の明かり', () => {
  const f = (page: string, s: string) => roomAt(config, page, jst(s));
  it('夜0時から朝5時まで消灯する', () => {
    expect(f('2026-12-26', '2026-12-26T00:30:00')).toBe('room-night'); // 始まる前
    expect(f('2026-12-28', '2026-12-28T23:59:59')).toBe('room-night');
    expect(f('2026-12-28', '2026-12-29T00:00:00')).toBe('room-dark');
    expect(f('2026-12-27', '2026-12-29T04:59:59')).toBe('room-dark');
    expect(f('2026-12-28', '2026-12-29T05:00:00')).toBe('room-night');
    expect(f('2026-12-31', '2027-01-01T04:59:59')).toBe('room-dark');
    expect(f('2026-12-31', '2027-01-03T02:00:00')).toBe('room-night'); // 終わったあと
  });
  it('お正月の部屋は、元日の朝7時に明るくなる', () => {
    expect(f(NEW_YEAR, '2027-01-01T00:00:00')).toBe('room-dawn');
    expect(f(NEW_YEAR, '2027-01-01T06:59:59')).toBe('room-dawn');
    expect(f(NEW_YEAR, '2027-01-01T07:00:00')).toBe('room-newyear');
    expect(f(NEW_YEAR, '2027-01-02T02:00:00')).toBe('room-newyear');
  });
});

describe('日付（朝5時で切り替え）', () => {
  it('寝られる時間', () => {
    const f = (s: string) => sleepableNight(config, jst(s));
    expect(f('2026-12-26T19:59:59')).toBeNull();
    expect(f('2026-12-26T20:00:00')).toBe('2026-12-26');
    expect(f('2026-12-27T04:59:59')).toBe('2026-12-26');
    expect(f('2026-12-27T05:00:00')).toBe('2026-12-27');
    expect(f('2026-12-28T13:00:00')).toBe('2026-12-28');
    expect(f('2027-01-01T04:59:59')).toBe('2026-12-31');
    expect(f('2027-01-01T05:00:00')).toBeNull();
  });
  it('お正月とおみくじの時間', () => {
    expect(isNewYear(jst('2026-12-31T23:59:59'))).toBe(false);
    expect(isNewYear(jst('2027-01-01T00:00:00'))).toBe(true);
    expect(canDrawOmikuji(jst('2027-01-01T00:00:00'))).toBe(true);
    expect(canDrawOmikuji(jst('2027-01-02T04:59:59'))).toBe(true);
    expect(canDrawOmikuji(jst('2027-01-02T05:00:00'))).toBe(false);
  });
  it('あと何回寝るとお正月', () => {
    expect(sleepsLeft(config, jst('2026-12-24T12:00:00'), false)).toBe(6);
    expect(sleepsLeft(config, jst('2026-12-26T21:00:00'), false)).toBe(6);
    expect(sleepsLeft(config, jst('2026-12-27T02:00:00'), true)).toBe(5);
    expect(sleepsLeft(config, jst('2026-12-31T21:00:00'), false)).toBe(1);
    expect(sleepsLeft(config, jst('2026-12-31T21:00:00'), true)).toBe(0);
    expect(sleepsLeft(config, jst('2027-01-01T01:00:00'), false)).toBe(0);
  });
  it('夜の一覧', () => {
    expect(nightsUntil(config, jst('2026-12-26T19:00:00'))).toEqual([]);
    expect(nightsUntil(config, jst('2026-12-28T04:00:00'))).toEqual(['2026-12-26', '2026-12-27']);
    expect(nightsUntil(config, jst('2027-01-05T00:00:00'))).toHaveLength(6);
  });
  it('掃除の道具は 12/27 だけ、鏡餅は残る', () => {
    const ids = (d: string) => propsAt(d).map((p) => p.id);
    expect(ids('2026-12-27')).toContain('cleaning');
    expect(ids('2026-12-28')).not.toContain('cleaning');
    expect(ids(NEW_YEAR)).toContain('kagamimochi');
  });
});

describe('夢と運勢', () => {
  it('夢は仕様どおり（別実装と一致）で、65/25/10 に近い', () => {
    const cnt = { normal: 0, rare: 0, limited: 0 };
    for (let i = 0; i < 20000; i++) {
      const date = `2026-12-${26 + (i % 6)}`;
      const got = drawDream(config, pk(i), date);
      const h = createHash('sha256').update(`${pk(i)}:${date}:nostr-oshogatsu-2027`).digest();
      const r = h.readUInt32BE(0) / 2 ** 32;
      const n = h.readUInt32BE(4);
      const want = r < 0.65 ? config.normals[n % 12] : r >= 0.7 && r < 0.95 ? config.rares[n % 8] : config.limiteds[i % 6];
      expect(got.id).toBe(want.id);
      cnt[got.rarity]++;
    }
    expect(cnt.normal / 20000).toBeCloseTo(0.65, 1);
    expect(cnt.rare / 20000).toBeCloseTo(0.25, 1);
    expect(cnt.limited / 20000).toBeCloseTo(0.1, 1);
  });
  it('公開後に変えてはいけない並び順', () => {
    expect([...config.normals, ...config.rares, ...config.limiteds].map((o) => o.id)).toMatchSnapshot();
    expect(fortunes.map((f) => [f.id, f.weight])).toMatchSnapshot();
  });
  it('運勢は重みどおり', () => {
    expect(fortunes.reduce((a, f) => a + f.weight, 0)).toBe(100);
    const c: Record<string, number> = {};
    for (let i = 0; i < 20000; i++) {
      const f = drawFortune(config, pk(i)).id;
      c[f] = (c[f] ?? 0) + 1;
    }
    for (const f of fortunes) expect(Math.abs(c[f.id] / 200 - f.weight)).toBeLessThan(1.5);
  });
});

describe('記録の判定', () => {
  const sk = generateSecretKey();
  const me = getPublicKey(sk);
  const ev = (d: string, tags: string[][], at: string, content = '') =>
    finalizeEvent({ kind: 31225, created_at: jst(at), content, tags: [['d', `oshogatsu-2027:${d}`], ...tags, ['t', 'oshogatsu2027']] }, sk);
  const dream = (d: string) => ['dream', drawDream(config, me, d).id];
  const late = jst('2027-01-03T00:00:00');

  it('0時すぎに寝ても、前の日の夜として有効', () => {
    expect(checkOne(ctx, ev('2026-12-26', [dream('2026-12-26')], '2026-12-27T03:00:00', 'むにゃ'), late, none)?.sleep?.message).toBe('むにゃ');
    expect(checkOne(ctx, ev('2026-12-27', [dream('2026-12-27')], '2026-12-27T03:00:00'), late, none)).toBeNull();
  });
  it('開始前・うその夢・ミュート・未来は無効', () => {
    expect(checkOne(ctx, ev('2026-12-26', [dream('2026-12-26')], '2026-12-26T19:00:00'), late, none)).toBeNull();
    const wrong = config.normals.find((o) => o.id !== drawDream(config, me, '2026-12-28').id)!.id;
    expect(checkOne(ctx, ev('2026-12-28', [['dream', wrong]], '2026-12-28T22:00:00'), late, none)).toBeNull();
    const ok = ev('2026-12-28', [dream('2026-12-28')], '2026-12-28T22:00:00');
    expect(checkOne(ctx, ok, late, none)?.sleep).toBeTruthy();
    expect(checkOne(ctx, ok, late, new Set([me]))).toBeNull();
    expect(checkOne(ctx, ok, late, new Set([`31225:${me}:oshogatsu-2027:2026-12-28`]))).toBeNull();
    expect(checkOne(ctx, ok, jst('2026-12-28T20:00:00'), none)).toBeNull();
    expect(checkOne(ctx, JSON.parse(JSON.stringify({ ...ok, content: '書きかえ' })), late, none)).toBeNull();
  });
  it('1/1 の 0:00〜4:59 は、寝るのもおみくじも有効', () => {
    const f = ['omikuji', drawFortune(config, me).id];
    const evs = [ev('2026-12-31', [dream('2026-12-31')], '2027-01-01T01:00:00'), ev(NEW_YEAR, [f], '2027-01-01T01:01:00')];
    const r = collect(ctx, evs, late, none);
    expect(r.byNight.get('2026-12-31')).toHaveLength(1);
    expect(r.omikuji.get(me)?.fortune.id).toBe(f[1]);
    expect(checkOne(ctx, ev(NEW_YEAR, [f], '2026-12-31T23:59:00'), late, none)).toBeNull();
    expect(checkOne(ctx, ev(NEW_YEAR, [['omikuji', 'x']], '2027-01-01T09:00:00'), late, none)).toBeNull();
  });
  it('ツリーの飾りとは混ざらない', () => {
    const t = makeCtx(tree, '');
    const s = ev('2026-12-26', [dream('2026-12-26')], '2026-12-26T21:00:00');
    expect(typeof checkEvent(t, s, optsFor(t, late, none))).toBe('string');
  });
});

describe('ぺぇうさ探し', () => {
  it('どの夜にも1匹ずつ。入れ替える飾りは、その夜の部屋にある', () => {
    expect(peeusaSpots.map((s) => s.night)).toEqual(['2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', NEW_YEAR]);
    for (const s of peeusaSpots) if (s.replaces) expect(propsAt(s.night).map((p) => p.id)).toContain(s.replaces);
  });
});
