import { npubEncode } from 'nostr-tools/nip19';
import { describe, expect, it } from 'vitest';
import { isOurs, organizer } from '../scripts/lib/signed';
import { AWARDS, inWorkPeriod, jamDue, kanji, openPost, parseEntry, parseWorks, resultPost, schedulePost, toInbox, workPost } from '../src/gamejam/core';
import { dueDate } from '../src/hatsumode/posts';

const at = (s: string) => Date.parse(`${s}:00+09:00`) / 1000;
const hex = 'a'.repeat(64);
const npub = npubEncode(hex);
const form = '作品名：「お粥番」\nURL：https://example.com/a?x=1\n一言：7分煮ます\nAIに最初に送った一言：お粥を煮て\n#七草粥ゲームジャム';

describe('七草粥ゲームジャム', () => {
  it('投稿の形を読み取る', () => {
    expect(parseEntry(form)).toEqual({ ok: true, title: 'お粥番', url: 'https://example.com/a?x=1', say: '7分煮ます', prompt: 'お粥を煮て' });
    expect(parseEntry('できた！ https://img.example/a.png https://example.com/b')).toMatchObject({ ok: false, title: '', url: 'https://example.com/b' });
    expect(parseEntry('作品名：x\nURL：javascript:alert(1)').ok).toBe(false);
    expect(parseEntry('作品名：\nURL：\n一言：\n').ok).toBe(false);
  });
  it('企画用アカウントの投稿と重なりを除いて、npub を付ける', () => {
    const e = { id: 'b'.repeat(64), pubkey: hex, kind: 1, created_at: at('2027-01-07T10:00'), content: form, tags: [], sig: '' };
    const r = toInbox([e, e, { ...e, id: 'c'.repeat(64), pubkey: organizer }], new Map([[hex, 'てすと']]), organizer);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ npub, by: 'てすと', at: '2027-01-07T10:00' });
  });
  it('works.js を読む（動かさない）', () => {
    expect(parseWorks('// 説明\nwindow.WORKS = [{"title":"a","url":"./7byo/"}];\n')[0].url).toBe('https://petansayu.github.io/nanakusa-jam/7byo/');
    expect(() => parseWorks('window.WORKS = [alert(1)];')).toThrow();
    expect(() => parseWorks('window.WORKS = [{"title":"a","url":"http://x.example/"}];')).toThrow();
  });
  it('時刻。初詣のお知らせが出る瞬間には、始まらない', () => {
    expect(jamDue(at('2027-01-07T08:59'))).toBeNull();
    expect(jamDue(at('2027-01-07T09:00'))).toBe('2027-01-07');
    expect(jamDue(at('2027-01-08T00:00'))).toBeNull();
    for (const t of ['2027-01-07T09:00', '2027-01-11T18:00', '2027-01-12T09:00', '2027-01-14T18:00']) expect(jamDue(at(t))).toBe(t.slice(0, 10));
    expect(dueDate(at('2027-01-07T09:00'))).toBeNull();
    expect([inWorkPeriod(at('2027-01-06T23:59')), inWorkPeriod(at('2027-01-14T23:59')), inWorkPeriod(at('2027-01-15T00:00'))]).toEqual([false, true, false]);
  });
  it('作品のお知らせ：作者にメンションし、ほかの人へのメンションやハッシュタグは広めない', () => {
    const d = workPost({ title: 'お粥番', url: 'https://example.com/', say: `見て\nnostr:${npub} #宣伝`, npub }, 3);
    expect(d.content).toBe(`🌿お椀に新しい草が浮かびました！\n「お粥番」 by nostr:${npub}\n見て 宣伝\n🎮 https://example.com/\nただいま三草粥。七草粥まであと4作品！\n🥣 https://petansayu.github.io/nanakusa-jam/\n#七草粥ゲームジャム`);
    expect(d.tags).toContainEqual(['p', hex]);
    expect(workPost({ title: 'a', url: 'https://example.com/' }, 8).content).toContain('ただいま八草粥。\n');
  });
  it('結果発表は、賞が入っているときだけ', () => {
    expect(() => resultPost([{ title: 'a', url: 'https://example.com/' }])).toThrow();
    const d = resultPost([{ title: 'a', url: 'https://example.com/', award: AWARDS[1], npub }, { title: 'b', url: 'https://example.com/b', award: AWARDS[0], npub }]);
    expect(d.content.indexOf('せり賞')).toBeLessThan(d.content.indexOf('なずな賞'));
    expect(d.tags.filter((t) => t[0] === 'p')).toHaveLength(1);
  });
  it('PC が日本のリレーに届ける対象になる', () => {
    for (const d of [openPost(1), schedulePost('2027-01-12', 9)]) expect(isOurs({ id: '', sig: '', pubkey: organizer, kind: 1, created_at: 0, content: d.content, tags: d.tags })).toBe(true);
  });
  it('漢数字', () => expect([1, 7, 10, 11, 24, 100].map(kanji)).toEqual(['一', '七', '十', '十一', '二十四', '100']));
});
