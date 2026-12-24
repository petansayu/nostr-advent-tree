import { describe, expect, it } from 'vitest';
import { buildPost, slotForHour } from '../src/bot/posts';
import config from '../src/config/2026';

const post = (date: string, slot: 'morning' | 'noon' | 'evening', total: number, totalDayAgo: number, yesterday: string) =>
  buildPost({ config, date, slot, total, totalDayAgo }, yesterday);

describe('daily posts', () => {
  it('時間帯の判定（遅れても大丈夫）', () => {
    expect(slotForHour(7)).toBe('morning');
    expect(slotForHour(9)).toBe('morning');
    expect(slotForHour(11)).toBe('noon');
    expect(slotForHour(13)).toBe('noon');
    expect(slotForHour(20)).toBe('evening');
    expect(slotForHour(23)).toBe('evening');
  });

  it('朝：日数と限定', () => {
    expect(post('2026-12-10', 'morning', 0, 0, '2026-12-09')).toBe(
      'おはようございます！Nostr Advent Tree 2026は10日目。\n今日の限定オーナメントは「雪うさぎ」です。\nhttps://petansayu.github.io/nostr-advent-tree/2026/ #adventtree2026',
    );
  });

  it('昼：次の演出まで', () => {
    expect(post('2026-12-01', 'noon', 10, 0, '2026-11-30')).toContain('いまツリーには10個の飾り！\nあと15個で「雪」が出現します。');
  });

  it('昼：目安に届いた日は演出のお知らせ', () => {
    const s = post('2026-12-02', 'noon', 30, 20, '2026-12-01');
    expect(s.startsWith('雪が降りはじめた！\nいまツリーには30個の飾り！')).toBe(true);
  });

  it('昼：保証日に出た演出', () => {
    expect(post('2026-12-08', 'noon', 50, 45, '2026-12-07').startsWith('イルミネーションが点いた！')).toBe(true);
  });

  it('昼：前の日にもう出ていた演出はくり返さない', () => {
    expect(post('2026-12-03', 'noon', 40, 30, '2026-12-02')).not.toContain('雪が降りはじめた');
  });

  it('12/25 の朝：前の日までの数があれば、ぺぇさんが決めた文', () => {
    const p = (date: string, slot: 'morning' | 'noon') =>
      buildPost({ config, date, slot, total: 900, totalDayAgo: 890, finalTotal: 864 }, '2026-12-24');
    expect(p('2026-12-25', 'morning')).toBe(
      'Nostr Advent Tree 2026、いよいよ最終日です🎄 12/24までで864個の飾りがツリーに集まりました。オーナメントを押すと、飾った人とメッセージが見られます。 今日の限定オーナメントで、ツリーを一緒に完成させましょう。\nhttps://petansayu.github.io/nostr-advent-tree/2026/ #adventtree2026',
    );
    expect(p('2026-12-25', 'noon')).not.toContain('864');
    expect(p('2026-12-24', 'morning')).not.toContain('864');
  });

  it('12/25 は特別な文面', () => {
    expect(post('2026-12-25', 'morning', 0, 0, '2026-12-24').startsWith('ついに最終日！')).toBe(true);
    expect(post('2026-12-25', 'evening', 321, 300, '2026-12-24')).toContain('星が灯りました。ご参加ありがとう！\nツリーには321個');
  });
});

describe('記事のリンク（ARTICLE_URL）', () => {
  const url = 'https://example.com/advent/2026/24';
  const withUrl = (date: string, slot: 'morning' | 'noon' | 'evening', u: string | null) =>
    buildPost({ config, date, slot, total: 400, totalDayAgo: 390, articleUrl: u }, '2026-12-23');
  it('12/24・12/25 は朝・昼・晩とも最後に1行足す', () => {
    for (const d of ['2026-12-24', '2026-12-25'])
      for (const s of ['morning', 'noon', 'evening'] as const)
        expect(withUrl(d, s, url).endsWith(`\nNostr Advent Calendar 2026 にこの企画の記事を書きました → ${url}`)).toBe(true);
  });
  it('12/23 以前には足さない', () => {
    expect(withUrl('2026-12-23', 'noon', url)).not.toContain('Advent Calendar');
  });
  it('空や形がおかしいときは今までどおり', () => {
    const plain = withUrl('2026-12-24', 'noon', null);
    for (const bad of ['', '   ', 'http://example.com', 'example.com', 'https://a.com https://b.com', 'javascript:alert(1)'])
      expect(withUrl('2026-12-24', 'noon', bad)).toBe(plain);
  });
  it('前後の空白は取る', () => {
    expect(withUrl('2026-12-25', 'evening', `  ${url}\n`)).toContain(`→ ${url}`);
  });
});

describe('皆勤賞のお祝いの投稿とバッジ', () => {
  const pk = (c: string) => c.repeat(64);
  const att = {
    periodDays: 25,
    tiers: [],
    until: '2026-12-25',
    attendees: [
      { pubkey: pk('a'), days: 25, longestStreak: 25, tier: 'perfect' as const },
      { pubkey: pk('b'), days: 25, longestStreak: 25, tier: 'perfect' as const },
      { pubkey: pk('c'), days: 20, longestStreak: 9, tier: 'many' as const },
    ],
  };

  it('皆勤賞の人だけをメンションし、印のタグを付ける', async () => {
    const { awardsPost } = await import('../src/bot/awards');
    const { npubEncode } = await import('nostr-tools/nip19');
    const p = awardsPost(config, att);
    expect(p.content).toContain('25日間、毎日ツリーに飾ってくれた2人に、皆勤賞を贈ります！');
    expect(p.content).toContain(`nostr:${npubEncode(pk('a'))}`);
    expect(p.content).not.toContain(npubEncode(pk('c')));
    expect(p.tags).toContainEqual(['advent-tree-post', '2026:awards']);
    expect(p.tags.filter((t) => t[0] === 'p').map((t) => t[1])).toEqual([pk('a'), pk('b')]);
  });

  it('主催者は、お祝いの投稿にだけ載せない（バッジは贈る）', async () => {
    const { awardsPost, NOT_IN_POST, perfectPeople } = await import('../src/bot/awards');
    const withOrganizer = { ...att, attendees: [...att.attendees, { pubkey: NOT_IN_POST[0], days: 25, longestStreak: 25, tier: 'perfect' as const }] };
    expect(awardsPost(config, withOrganizer)).toEqual(awardsPost(config, att));
    expect(perfectPeople(withOrganizer)).toContain(NOT_IN_POST[0]);
  });

  it('バッジの定義と授与（100人ずつ）', async () => {
    const { badgeDefinitionTags, badgeAwardTagSets } = await import('../src/bot/awards');
    const def = badgeDefinitionTags(config);
    expect(def).toContainEqual(['d', 'advent-tree-2026-perfect']);
    expect(def).toContainEqual(['image', 'https://petansayu.github.io/nostr-advent-tree/2026/badge-perfect.png', '1024x1024']);
    const many = Array.from({ length: 150 }, (_, i) => i.toString(16).padStart(64, '0'));
    const sets = badgeAwardTagSets(config, pk('f'), many);
    expect(sets.length).toBe(2);
    expect(sets[0][0]).toEqual(['a', `30009:${pk('f')}:advent-tree-2026-perfect`]);
    expect(sets[0].length).toBe(101);
    expect(sets[1].length).toBe(51);
  });
});
