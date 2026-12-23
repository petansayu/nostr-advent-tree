import { createHash } from 'node:crypto';
import { finalizeEvent, generateSecretKey, getPublicKey } from 'nostr-tools/pure';
import { describe, expect, it } from 'vitest';
import { makeCtx } from '../src/core/context';
import { addDays } from '../src/core/date';
import { badgeTargets } from '../src/hatsumode/badge';
import config from '../src/hatsumode/config';
import { checkOne, cleanName, cleanText, collect, drawMikuji, drawYume, fireAt, guestsMuteAddr, hasInk, kakiKey, mikujiKey, openDay, YUME_KEY } from '../src/hatsumode/core';
import { itemEmoji, whatEmoji, whereEmoji, whoEmoji } from '../src/hatsumode/placeholder';
import { omikujiItems, omikujiTexts, yumeLuck, yumeWhat, yumeWhere, yumeWho } from '../src/hatsumode/words';
import { GuestBook, MAX_GUESTS } from '../src/hatsumode/guest';
import { ShrineStore } from '../src/hatsumode/store';
import hall from '../src/oshogatsu/config';
import { checkOne as checkHall } from '../src/oshogatsu/core';

const jst = (s: string) => Date.parse(`${s}+09:00`) / 1000;
const pk = (i: number) => createHash('sha256').update(`p${i}`).digest('hex');
const ctx = makeCtx(config, '');
const none = new Set<string>();
const sk = generateSecretKey();
const me = getPublicKey(sk);
const ev = (key: string, at: string, tags: string[][] = [], content = '', c = ctx) =>
  finalizeEvent({ kind: 31225, created_at: jst(at), content, tags: [['d', `${c.dPrefix}:${key}`], ...tags] }, sk);
const later = jst('2027-01-20T00:00:00');

describe('時間', () => {
  it('1/2 5:00 から 1/16 4:59 まで。朝5時で切り替え', () => {
    const f = (s: string) => openDay(config, jst(s));
    expect(f('2027-01-02T04:59:59')).toBeNull();
    expect(f('2027-01-02T05:00:00')).toBe('2027-01-02');
    expect(f('2027-01-03T04:59:59')).toBe('2027-01-02');
    expect(f('2027-01-16T04:59:59')).toBe('2027-01-15');
    expect(f('2027-01-16T05:00:00')).toBeNull();
    expect(fireAt(config)).toBe(jst('2027-01-15T18:00:00'));
  });
});

describe('言葉と抽選', () => {
  it('数と重なり', () => {
    expect([whereEmoji, whoEmoji, whatEmoji, itemEmoji].map((l) => l.length)).toEqual([20, 20, 20, 40]);
    for (const [l, n] of [[yumeWhere, 20], [yumeWho, 20], [yumeWhat, 20], [omikujiTexts, 40], [omikujiItems, 40]] as const) {
      expect(l).toHaveLength(n);
      expect(new Set(l).size).toBe(n);
    }
    expect(yumeLuck.reduce((a, l) => a + l.weight, 0)).toBe(100);
  });
  it('公開後に変えてはいけない並び順（2026-12-23 ぺぇさん確認済み）', () => {
    expect({ yumeWhere, yumeWho, yumeWhat, yumeLuck, omikujiTexts, omikujiItems }).toMatchSnapshot();
    expect([drawYume(config, pk(1)).id, drawMikuji(config, pk(1), '2027-01-05').id]).toMatchSnapshot();
  });
  it('初夢は同じ人なら同じ。全部の言葉が出て、★は重みどおり', () => {
    expect(drawYume(config, pk(1))).toEqual(drawYume(config, pk(1).toUpperCase()));
    const n = 10000;
    const seen = [new Set(), new Set(), new Set()];
    const stars: Record<number, number> = {};
    for (let i = 0; i < n; i++) {
      const y = drawYume(config, pk(i));
      [y.where, y.who, y.what].forEach((w, k) => seen[k].add(w));
      stars[y.stars] = (stars[y.stars] ?? 0) + 1;
    }
    expect(seen.map((s) => s.size)).toEqual([20, 20, 20]);
    for (const l of yumeLuck) expect(Math.abs(stars[l.stars] / n - l.weight / 100)).toBeLessThan(0.02);
  });
  it('おみくじは、14日間で同じ一言もアイテムも2度出ない', () => {
    for (let i = 0; i < 300; i++) {
      const all = Array.from({ length: 14 }, (_, d) => drawMikuji(config, pk(i), addDays(config.startDate, d)));
      expect(new Set(all.map((m) => m.text)).size).toBe(14);
      expect(new Set(all.map((m) => m.item)).size).toBe(14);
    }
  });
});

describe('記録の判定', () => {
  it('初夢・おみくじは、結果が合うものだけ', () => {
    const y = drawYume(config, me);
    expect(checkOne(ctx, ev(YUME_KEY, '2027-01-05T12:00:00', [['yume', y.id]]), later, none)?.type).toBe('yume');
    expect(checkOne(ctx, ev(YUME_KEY, '2027-01-05T12:00:00', [['yume', 'x']]), later, none)).toBeNull();
    expect(checkOne(ctx, ev(YUME_KEY, '2027-01-02T04:00:00', [['yume', y.id]]), later, none)).toBeNull();
    const m = drawMikuji(config, me, '2027-01-05');
    expect(checkOne(ctx, ev(mikujiKey('2027-01-05'), '2027-01-06T04:00:00', [['omikuji', m.id]]), later, none)?.type).toBe('mikuji');
    expect(checkOne(ctx, ev(mikujiKey('2027-01-05'), '2027-01-06T05:00:00', [['omikuji', m.id]]), later, none)).toBeNull();
  });
  it('絵馬・書き初めの文字を整える', () => {
    const k = (style: string, text: string) => checkOne(ctx, ev(kakiKey('2027-01-05'), '2027-01-05T12:00:00', [['style', style]], text), later, none);
    expect(k('ema', '  健康\n\n第一 ')).toMatchObject({ type: 'kaki', style: 'ema', message: '健康 第一', date: '2027-01-05' });
    expect(k('kakizome', 'あいうえおかきくけこ')).toMatchObject({ message: 'あいうえおかきく' });
    expect(k('ema', ' \n ')).toBeNull();
    expect(k('ema', '\u200b\u200d')).toBeNull();
    expect(k('poster', 'あ')).toBeNull();
    expect([cleanText('a\u2028b'), hasInk('🐑'), hasInk('\u3164\u2800')]).toEqual(['a b', true, false]);
  });
  it('日付がおかしいもの・署名が違うもの・ミュートした人は出ない', () => {
    const ok = ev(kakiKey('2027-01-05'), '2027-01-05T12:00:00', [['style', 'ema']], '願い');
    const bad = (key: string) => checkOne(ctx, ev(key, '2027-01-05T12:00:00', [['style', 'ema']], '願い'), later, none);
    expect([bad('kaki:2027-01-06'), bad('kaki:2027-01-05:x'), bad('kaki'), bad('kaki:2027-02-30')]).toEqual([null, null, null, null]);
    expect(checkOne(ctx, { ...JSON.parse(JSON.stringify(ok)), content: '別の文' }, later, none)).toBeNull();
    expect(checkOne(ctx, ok, later, new Set([me]))).toBeNull();
    expect(checkOne(ctx, ok, later, new Set([`31225:${me}:hatsumode-2027:kaki:2027-01-05`]))).toBeNull();
    expect(checkOne(ctx, ok, jst('2027-01-05T11:00:00'), none)).toBeNull();
  });
  it('同じ日の作品は新しい1枚だけ。大広間の記録とは混ざらない', () => {
    const a = ev(kakiKey('2027-01-05'), '2027-01-05T12:00:00', [['style', 'ema']], '古い');
    const b = ev(kakiKey('2027-01-05'), '2027-01-05T13:00:00', [['style', 'kakizome']], '新しい');
    const r = collect(ctx, [b, a], later, none);
    expect(r.kaki.map((k) => k.message)).toEqual(['新しい']);
    expect(r.people.size).toBe(1);
    expect(checkHall(makeCtx(hall, ''), a, later, none)).toBeNull();
  });
});

describe('ゲスト参加', () => {
  const storage = () => {
    const m = new Map<string, string>();
    return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  };
  it('呼び名を整える', () => {
    expect(cleanName(' おもち\n\u202e好き ')).toBe('おもち 好き');
    expect(cleanName('あ'.repeat(30))).toBe('あ'.repeat(12));
  });
  it('ゲストの作品は名前つきで出て、まとめて隠せる。ほかの人の分は残る', () => {
    const mk = (tags: string[][]) => ev(kakiKey('2027-01-05'), '2027-01-05T12:00:00', [['style', 'ema'], ...tags], '願い');
    expect(checkOne(ctx, mk([['guest', 'おもち']]), later, none)).toMatchObject({ guest: 'おもち' });
    expect(checkOne(ctx, mk([['guest', ' ']]), later, none)).toMatchObject({ guest: '名無し' });
    const hide = new Set([guestsMuteAddr(ctx)]);
    expect(checkOne(ctx, mk([['guest', 'おもち']]), later, hide)).toBeNull();
    expect(checkOne(ctx, mk([['guest', '']]), later, hide)).toBeNull();
    expect(checkOne(ctx, mk([]), later, hide)?.type).toBe('kaki');
  });
  it('鍵は端末に残り、開きなおしても同じ人。何人分か覚える', () => {
    const st = storage();
    const book = new GuestBook(ctx, st);
    const a = book.create('あ');
    const b = book.create('い');
    expect(a.pubkey).not.toBe(b.pubkey);
    expect(new GuestBook(ctx, st).restore()?.pubkey).toBe(b.pubkey);
    book.leave();
    const again = new GuestBook(ctx, st);
    expect(again.restore()).toBeNull();
    expect(again.resume(again.list[0]).pubkey).toBe(a.pubkey);
    for (let i = 2; i < MAX_GUESTS; i++) again.create('x');
    expect(() => again.create('x')).toThrow();
    // 本番とテスト用は混ざらない。こわれた記録でも動く
    expect(new GuestBook(makeCtx(config, '?test=1'), st).list).toHaveLength(0);
    for (const k of st.m.keys()) st.m.set(k, '{"guests":[{"sk":1},null]}');
    expect(new GuestBook(ctx, st).list).toHaveLength(0);
  });
  it('この企画の記録にしか署名しない', async () => {
    const g = new GuestBook(ctx, null).create('あ');
    const t = { created_at: later, tags: [], content: '' };
    await expect(g.sign({ kind: 1, ...t })).rejects.toThrow();
    await expect(g.sign({ kind: 0, ...t })).rejects.toThrow();
    expect((await g.sign({ kind: 31225, ...t })).pubkey).toBe(g.pubkey);
  });
  it('初夢とおみくじは、端末の中の記録だけで決まる', () => {
    const store = new ShrineStore(ctx, () => jst('2027-01-05T12:00:00'), storage());
    const g = store.guests.create('あ');
    store.setSigner(g);
    expect([store.myYume(), store.myMikuji('2027-01-05')]).toEqual([null, null]);
    store.guests.markDone(g.guest, YUME_KEY);
    store.guests.markDone(g.guest, mikujiKey('2027-01-05'));
    expect(store.myYume()?.yume).toEqual(drawYume(config, g.pubkey));
    expect(store.myMikuji('2027-01-05')?.mikuji).toEqual(drawMikuji(config, g.pubkey, '2027-01-05'));
    expect(store.myMikuji('2027-01-06')).toBeNull();
    expect(store.events.size).toBe(0);
  });
});

describe('参加記念バッジの申し込み', () => {
  it('お参りして申し込んだ人だけが対象。申し込みだけでは、お参りした人に数えない', () => {
    const at = Date.parse('2027-01-03T12:00:00+09:00') / 1000;
    const ctx = makeCtx(config, '');
    const make = (sk: Uint8Array, key: string, tag: string[]) => finalizeEvent({ kind: config.kind, created_at: at, content: '', tags: [['d', `${config.dPrefix}:${key}`], tag, ['t', config.tTag]] }, sk);
    const [a, b] = [generateSecretKey(), generateSecretKey()];
    const r = collect(ctx, [make(a, 'hatsuyume', ['yume', drawYume(config, getPublicKey(a)).id]), make(a, 'badge', ['badge', 'want']), make(b, 'badge', ['badge', 'want']), make(b, 'badge', ['badge', 'x'])], at, new Set());
    expect(r.badge).toHaveLength(2);
    expect(r.people.size).toBe(1);
    expect(badgeTargets(r)).toEqual([getPublicKey(a)]);
  });
});
