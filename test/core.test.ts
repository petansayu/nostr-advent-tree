import { createHash, randomBytes } from 'node:crypto';
import { finalizeEvent, generateSecretKey, getPublicKey } from 'nostr-tools/pure';
import { describe, expect, it, vi } from 'vitest';
import config from '../src/config/2026';
import { canCelebrate, makeCtx } from '../src/core/context';
import { addDays, jstDateOf, jstMidnight } from '../src/core/date';
import { acceptedOrnaments, drawOrnament } from '../src/core/gacha';
import { growthState } from '../src/core/growth';
import { layoutTier, slotCount } from '../src/core/slots';
import { countChars, truncateChars } from '../src/core/text';
import { checkEvent, collectDecorations, optsFor } from '../src/core/validate';

/** 仕様書の式を node:crypto でそのまま書いた、別実装。boost＝12/6 からの限定 10%（ノーマルの上の端 0.65〜0.70 が限定） */
function referenceDraw(pubkey: string, date: string, boost = true): string {
  const h = createHash('sha256').update(`${pubkey}:${date}:nostr-advent-tree-2026`).digest();
  const r = h.readUInt32BE(0) / 2 ** 32;
  const n = h.readUInt32BE(4);
  const lo = boost && date >= '2026-12-06' ? 0.65 : 0.7;
  const normals = boost && date >= '2026-12-13' ? [...config.normals, ...config.normalsAdded!.ornaments] : config.normals;
  if (r < lo) return normals[n % normals.length].id;
  if (r < 0.7) return config.limiteds.find((o) => o.date === date)!.id;
  if (r < 0.95) return config.rares[n % 4].id;
  return config.limiteds.find((o) => o.date === date)!.id;
}

describe('date', () => {
  it('日本時間で日付を切る', () => {
    // 2026-11-30T15:00:00Z = 2026-12-01 00:00 JST
    const t = Date.UTC(2026, 10, 30, 15, 0, 0) / 1000;
    expect(jstDateOf(t)).toBe('2026-12-01');
    expect(jstDateOf(t - 1)).toBe('2026-11-30');
    expect(jstMidnight('2026-12-01')).toBe(t);
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('gacha', () => {
  it('別実装と一致する', () => {
    for (let i = 0; i < 2000; i++) {
      const pk = randomBytes(32).toString('hex');
      const date = addDays('2026-12-01', i % 25);
      expect(drawOrnament(config, pk, date).id).toBe(referenceDraw(pk, date));
    }
  });

  it('固定の入力で固定の結果（公開後に計算が変わっていないかの見張り）', () => {
    const pk = '0'.repeat(64);
    const results = ['2026-12-01', '2026-12-10', '2026-12-25'].map((d) => drawOrnament(config, pk, d).id);
    expect(results).toEqual(['2026-12-01', '2026-12-10', '2026-12-25'].map((d) => referenceDraw(pk, d)));
    expect(results).toMatchSnapshot();
  });

  it('確率がだいたい 70 / 25 / 5（12/5 まで）、65 / 25 / 10（12/6 から）', () => {
    const N = 40000;
    for (const [date, normal, limited] of [['2026-12-05', 0.7, 0.05], ['2026-12-06', 0.65, 0.1], ['2026-12-25', 0.65, 0.1]] as const) {
      const c = { normal: 0, rare: 0, limited: 0 };
      for (let i = 0; i < N; i++) c[drawOrnament(config, randomBytes(32).toString('hex'), date).rarity]++;
      expect(Math.abs(c.normal / N - normal)).toBeLessThan(0.01);
      expect(Math.abs(c.rare / N - 0.25)).toBeLessThan(0.01);
      expect(Math.abs(c.limited / N - limited)).toBeLessThan(0.01);
    }
  });

  it('12/13 からノーマルは23種類。ノーマルの確率は 65% のまま、どれも出る。12/12 までは変わらない', () => {
    expect(config.normalsAdded!.ornaments.length).toBe(15);
    const ids = [...config.normals, ...config.normalsAdded!.ornaments, ...config.rares, ...config.limiteds].map((o) => o.id);
    expect(new Set(ids).size).toBe(ids.length);
    const N = 40000;
    const seen = new Map<string, number>();
    let normal = 0;
    for (let i = 0; i < N; i++) {
      const o = drawOrnament(config, randomBytes(32).toString('hex'), '2026-12-13');
      if (o.rarity === 'normal') {
        normal++;
        seen.set(o.id, (seen.get(o.id) ?? 0) + 1);
      }
    }
    expect(Math.abs(normal / N - 0.65)).toBeLessThan(0.01);
    expect(seen.size).toBe(23);
    for (let i = 0; i < 2000; i++) {
      const pk = randomBytes(32).toString('hex');
      const o = drawOrnament(config, pk, '2026-12-12');
      if (o.rarity === 'normal') expect(config.normals.some((x) => x.id === o.id)).toBe(true);
    }
  });

  it('12/5 までの結果は、公開したときの式とまったく同じ', () => {
    for (let i = 0; i < 2000; i++) {
      const pk = randomBytes(32).toString('hex');
      const date = addDays('2026-12-01', i % 5);
      expect(drawOrnament(config, pk, date).id).toBe(referenceDraw(pk, date, false));
    }
  });

  it('12/6 から変わるのは「ノーマル → 限定」だけで、上げる前の結果も有効', () => {
    for (let i = 0; i < 4000; i++) {
      const pk = randomBytes(32).toString('hex');
      const date = addDays('2026-12-06', i % 20);
      const now = referenceDraw(pk, date);
      const before = referenceDraw(pk, date, false);
      const ids = acceptedOrnaments(config, pk, date).map((o) => o.id);
      expect(ids[0]).toBe(now);
      expect(ids).toContain(before);
      // 変わるのは「ノーマル → 限定」か「ノーマル → 別のノーマル（12/13 から）」だけ。レアと限定は変わらない
      if (now !== before) expect(config.normals.some((o) => o.id === before)).toBe(true);
    }
  });

  it('25日すべてに限定がある', () => {
    for (let i = 0; i < 25; i++) expect(config.limiteds.some((o) => o.date === addDays('2026-12-01', i))).toBe(true);
  });
});

describe('slots', () => {
  it('スロット数は下20〜上4', () => {
    expect(slotCount(0)).toBe(20);
    expect(slotCount(24)).toBe(4);
  });
});

describe('text', () => {
  it('絵文字も1文字', () => {
    expect(countChars('あ👨‍👩‍👧🎄')).toBe(3);
    expect(truncateChars('🎄'.repeat(105), 100)).toBe('🎄'.repeat(100));
  });
});

describe('validate', () => {
  const ctx = makeCtx(config, '');
  const sk = generateSecretKey();
  const pk = getPublicKey(sk);
  const make = (date: string, createdAt: number, ornament?: string, content = 'hi', dPrefix = 'advent-tree-2026') =>
    finalizeEvent(
      {
        kind: 31225,
        created_at: createdAt,
        content,
        tags: [
          ['d', `${dPrefix}:${date}`],
          ['ornament', ornament ?? drawOrnament(config, pk, date).id],
          ['t', 'adventtree2026'],
        ],
      },
      sk,
    );
  const noon = (date: string) => jstMidnight(date) + 12 * 3600;
  const opts = optsFor(ctx, noon('2026-12-26'), new Set());

  it('正しいイベントは有効', () => {
    const r = checkEvent(ctx, make('2026-12-10', noon('2026-12-10')), opts);
    expect(typeof r).toBe('object');
  });
  it('署名が違う', () => {
    const e = make('2026-12-10', noon('2026-12-10'));
    // リレーからは素のJSONで届くので、検証済みの印を落として確かめる
    const tampered = JSON.parse(JSON.stringify({ ...e, content: 'x' }));
    expect(checkEvent(ctx, tampered, opts)).toBe('signature');
  });
  it('dタグの頭と日付の範囲', () => {
    expect(checkEvent(ctx, make('2026-12-10', noon('2026-12-10'), undefined, '', 'other'), opts)).toBe('dtag');
    expect(checkEvent(ctx, make('2026-11-30', noon('2026-11-30'), 'candle'), opts)).toBe('date-range');
  });
  it('あとから過去の日に飾れない', () => {
    expect(checkEvent(ctx, make('2026-12-10', noon('2026-12-11')), opts)).toBe('created-day');
  });
  it('未来すぎる', () => {
    const now = noon('2026-12-10');
    expect(checkEvent(ctx, make('2026-12-10', now + 601), optsFor(ctx, now, new Set()))).toBe('future');
    expect(typeof checkEvent(ctx, make('2026-12-10', now + 599), optsFor(ctx, now, new Set()))).toBe('object');
  });
  it('ガチャ結果と違う', () => {
    const right = drawOrnament(config, pk, '2026-12-10').id;
    const wrong = right === 'red-ball' ? 'blue-ball' : 'red-ball';
    expect(checkEvent(ctx, make('2026-12-10', noon('2026-12-10'), wrong), opts)).toBe('ornament');
  });
  it('ミュート', () => {
    expect(checkEvent(ctx, make('2026-12-10', noon('2026-12-10')), optsFor(ctx, opts.now, new Set([pk])))).toBe('muted');
  });
  it('テスト用の設定では条件3を外し、テスト用のdタグだけ通す', () => {
    const tctx = makeCtx(config, '?test=1&date=2026-12-10');
    const topts = optsFor(tctx, opts.now, new Set());
    expect(typeof checkEvent(tctx, make('2026-12-10', noon('2026-11-30'), undefined, '', 'advent-tree-2026-test'), topts)).toBe('object');
    expect(checkEvent(tctx, make('2026-12-10', noon('2026-12-10')), topts)).toBe('dtag');
  });
  it('同じ人・同じ日は新しいほう、並びは公開鍵の順', () => {
    const a = make('2026-12-10', noon('2026-12-10'), undefined, 'old');
    const b = make('2026-12-10', noon('2026-12-10') + 60, undefined, 'new');
    const map = collectDecorations(ctx, [b, a], opts);
    expect(map.get('2026-12-10')!.map((d) => d.message)).toEqual(['new']);
  });
});

describe('layout', () => {
  it('届いた順に関係なく同じ並び、あふれたら overflow', () => {
    const ctx = makeCtx(config, '');
    const evs = Array.from({ length: 25 }, () => {
      const sk = generateSecretKey();
      const pk = getPublicKey(sk);
      const date = '2026-12-10';
      return finalizeEvent(
        { kind: 31225, created_at: jstMidnight(date) + 100, content: '', tags: [['d', `advent-tree-2026:${date}`], ['ornament', drawOrnament(config, pk, date).id]] },
        sk,
      );
    });
    const opts = optsFor(ctx, jstMidnight('2026-12-26'), new Set());
    const l1 = layoutTier(collectDecorations(ctx, evs, opts).get('2026-12-10')!, '2026-12-10', 20);
    const l2 = layoutTier(collectDecorations(ctx, [...evs].reverse(), opts).get('2026-12-10')!, '2026-12-10', 20);
    expect(l1.slots.map((d) => d?.pubkey)).toEqual(l2.slots.map((d) => d?.pubkey));
    expect(l1.slots.every((d) => d)).toBe(true);
    expect(l1.overflow.length).toBe(5);
  });
});

describe('growth', () => {
  it('目安か保証日の早いほう', () => {
    expect(growthState(config, 0, '2026-12-01').next).toMatchObject({ remaining: 25 });
    expect(growthState(config, 30, '2026-12-01').achieved.map((s) => s.id)).toEqual(['snow']);
    expect(growthState(config, 0, '2026-12-08').achieved.map((s) => s.id)).toEqual(['snow', 'lights']);
    expect(growthState(config, 0, '2026-12-08').next).toMatchObject({ remaining: 200 });
  });
});

describe('スクリーンショット用の表示（?snapshot=）', () => {
  it('本番のデータのまま、「今日」がその日になる', async () => {
    const { today } = await import('../src/core/context');
    const sctx = makeCtx(config, '?snapshot=2026-12-01');
    expect(sctx.test).toBe(false);
    expect(sctx.tTag).toBe(config.tTag);
    expect(today(sctx)).toBe('2026-12-01');
  });
  it('その日より後の飾りは数えない', async () => {
    const { Store } = await import('../src/store');
    const sctx = makeCtx(config, '?snapshot=2026-12-01');
    const sk = generateSecretKey();
    const pk = getPublicKey(sk);
    const ev = (date: string) =>
      finalizeEvent(
        {
          kind: config.kind,
          created_at: jstMidnight(date) + 3600,
          content: '',
          tags: [
            ['d', `${config.dPrefix}:${date}`],
            ['ornament', drawOrnament(config, pk, date).id],
          ],
        },
        sk,
      );
    // 12/3 の 0:10（日本時間）に、12/1 の分を撮るとき
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-02T15:10:00Z'));
    try {
      const store = new Store(sctx);
      store.addEvents([ev('2026-12-01'), ev('2026-12-02')]);
      expect(store.total).toBe(1);
      expect([...store.byDate.keys()]).toEqual(['2026-12-01']);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('ミュート（人ごと・飾りごと）', () => {
  it('飾りごとのミュートは、その人のその日の飾りだけ消す', async () => {
    const { decorationAddr, mutesFromList } = await import('../src/core/mutes');
    const sk = generateSecretKey();
    const pk = getPublicKey(sk);
    const orgSk = generateSecretKey();
    const mk = (date: string, content = '') =>
      finalizeEvent(
        { kind: config.kind, created_at: jstMidnight(date) + 3600, content, tags: [['d', `${config.dPrefix}:${date}`], ['ornament', drawOrnament(config, pk, date).id]] },
        sk,
      );
    const list = finalizeEvent(
      {
        kind: 10000,
        created_at: 1,
        content: '',
        tags: [
          ['a', decorationAddr(config.kind, pk, `${config.dPrefix}:2026-12-10`)],
          ['a', `30023:${pk}:other`],
          ['t', 'word'],
        ],
      },
      orgSk,
    );
    const muted = mutesFromList(list, config.kind);
    expect(muted.size).toBe(1);
    const opts = optsFor(ctx0, jstMidnight('2026-12-26'), muted);
    expect(checkEvent(ctx0, mk('2026-12-10', 'edited'), opts)).toBe('muted');
    expect(typeof checkEvent(ctx0, mk('2026-12-11'), opts)).toBe('object');
  });
  it('kind 10000 は企画用アカウントのときだけ署名する', async () => {
    const { secretKeySigner, signGuarded, setOrganizer, setAllowedKinds } = await import('../src/nostr/signer');
    setAllowedKinds([config.kind, 1]);
    const org = generateSecretKey();
    const other = generateSecretKey();
    setOrganizer(getPublicKey(org));
    const t = { kind: 10000, created_at: 1, content: '', tags: [] };
    await expect(signGuarded(secretKeySigner(other), t)).rejects.toThrow();
    expect((await signGuarded(secretKeySigner(org), t)).kind).toBe(10000);
    await expect(signGuarded(secretKeySigner(org), { ...t, kind: 3 })).rejects.toThrow();
    setOrganizer(null);
  });
});
const ctx0 = makeCtx(config, '');

describe('記事用の集計', () => {
  it('日ごとの数・累計・人数・レア／限定と、毎日参加した人', async () => {
    const { computeStats } = await import('../src/core/stats');
    const orn = (r: 'normal' | 'rare' | 'limited') => ({ id: r, name: r, rarity: r }) as never;
    const dec = (pubkey: string, date: string, r: 'normal' | 'rare' | 'limited' = 'normal') => ({ pubkey, date, ornament: orn(r) }) as never;
    const byDate = new Map([
      ['2026-12-01', [dec('a', '2026-12-01'), dec('b', '2026-12-01', 'rare')]],
      ['2026-12-02', [dec('a', '2026-12-02', 'limited')]],
      ['2026-12-03', [dec('a', '2026-12-03'), dec('c', '2026-12-03', 'rare')]],
      ['2026-12-04', [dec('d', '2026-12-04')]],
    ]);
    const s = computeStats(config, byDate, '2026-12-03');
    expect(s.days.map((d) => [d.decorations, d.cumulative, d.people, d.rare, d.limited])).toEqual([
      [2, 2, 2, 1, 0],
      [1, 3, 1, 0, 1],
      [2, 5, 2, 1, 0],
    ]);
    expect(s.totalPeople).toBe(3);
    expect(s.everyDay).toBe(1);
    expect(computeStats(config, byDate, '2026-11-30').days.length).toBe(0);
    expect(computeStats(config, byDate, '2027-01-10').days.length).toBe(25);
  });
});

describe('参加の記録（皆勤賞など）', () => {
  const dec = (pubkey: string, date: string) => ({ pubkey, date }) as never;
  /** 開始日からの日番号（1〜25）のリストで、その人の参加を作る */
  function build(people: Record<string, number[]>) {
    const byDate = new Map<string, never[]>();
    for (const [pk, days] of Object.entries(people))
      for (const n of days) {
        const d = addDays(config.startDate, n - 1);
        byDate.set(d, [...(byDate.get(d) ?? []), dec(pk, d)]);
      }
    return byDate;
  }
  const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

  it('枠の線は 25日／20日以上／13日以上', async () => {
    const { tiersFor } = await import('../src/core/attendance');
    expect(tiersFor(config).map((t) => [t.id, t.minDays])).toEqual([
      ['perfect', 25],
      ['many', 20],
      ['some', 13],
    ]);
  });

  it('日数・最長の連続・枠を数え、上の枠の人は下に重ねない', async () => {
    const { computeAttendance, byTier } = await import('../src/core/attendance');
    const byDate = build({
      all: range(1, 25),
      twenty: [...range(1, 10), ...range(12, 21)], // 20日、最長10日
      thirteen: [1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21, 22, 23], // 13日、最長3日
      twelve: range(14, 25), // 12日 → 枠なし
      once: [4],
    });
    const a = computeAttendance(config, byDate, '2026-12-31');
    const get = (pk: string) => a.attendees.find((x) => x.pubkey === pk)!;
    expect([get('all').days, get('all').longestStreak, get('all').tier]).toEqual([25, 25, 'perfect']);
    expect([get('twenty').days, get('twenty').longestStreak, get('twenty').tier]).toEqual([20, 10, 'many']);
    expect([get('thirteen').days, get('thirteen').longestStreak, get('thirteen').tier]).toEqual([13, 3, 'some']);
    expect([get('twelve').days, get('twelve').longestStreak, get('twelve').tier]).toEqual([12, 12, null]);
    expect(get('once').tier).toBe(null);
    expect(a.attendees.map((x) => x.pubkey)).toEqual(['all', 'twenty', 'thirteen', 'twelve', 'once']);
    expect(byTier(a).map((g) => g.people.map((p) => p.pubkey))).toEqual([['all'], ['twenty'], ['thirteen']]);
  });

  it('途中の日までで数える（12/25 の途中経過など）', async () => {
    const { computeAttendance } = await import('../src/core/attendance');
    const a = computeAttendance(config, build({ x: range(1, 25) }), addDays(config.startDate, 23));
    expect(a.attendees[0].days).toBe(24);
    expect(a.attendees[0].tier).toBe('many');
    expect(a.until).toBe('2026-12-24');
  });
});

describe('窓のカレンダー', async () => {
  const { windowDates, windowState } = await import('../src/core/windows');
  it('12/1〜12/25 の25個', () => {
    const d = windowDates(config);
    expect(d.length).toBe(25);
    expect(d[0]).toBe('2026-12-01');
    expect(d[24]).toBe('2026-12-25');
  });
  it('今日は飾ったら、過ぎた日はだれでも、先の日は開けられない', () => {
    expect(windowState('2026-12-05', '2026-12-04', true)).toBe('future');
    expect(windowState('2026-12-04', '2026-12-04', false)).toBe('today-locked');
    expect(windowState('2026-12-04', '2026-12-04', true)).toBe('openable');
    expect(windowState('2026-12-03', '2026-12-04', false)).toBe('openable');
    expect(windowState('2026-12-25', '2026-12-26', false)).toBe('openable');
  });
  it('どの日にも一言と限定の飾りがある', async () => {
    const { windowMessages } = await import('../src/config/windows-2026');
    for (const d of windowDates(config)) {
      expect(windowMessages[d]).toBeTruthy();
      expect(config.limiteds.some((o) => o.date === d)).toBe(true);
    }
  });
});

describe('完成のお祝い画面を出す時刻', () => {
  const at = (date: string, h: number, m = 0) => jstMidnight(date) + h * 3600 + m * 60;
  it('最終日の 20:00（日本時間）から', () => {
    const ctx = makeCtx(config, '');
    expect(canCelebrate(ctx, at('2026-12-24', 23, 59))).toBe(false);
    expect(canCelebrate(ctx, at('2026-12-25', 0))).toBe(false);
    expect(canCelebrate(ctx, at('2026-12-25', 19, 59))).toBe(false);
    expect(canCelebrate(ctx, at('2026-12-25', 20))).toBe(true);
    expect(canCelebrate(ctx, at('2026-12-26', 0))).toBe(true);
  });
  it('時の上書きはテスト用だけ', () => {
    expect(canCelebrate(makeCtx(config, '?test=1&date=2026-12-25&hour=20'), at('2026-12-10', 8))).toBe(true);
    expect(canCelebrate(makeCtx(config, '?test=1&date=2026-12-25&hour=8'), at('2026-12-10', 21))).toBe(false);
    expect(canCelebrate(makeCtx(config, '?hour=20'), at('2026-12-25', 8))).toBe(false);
  });
});
