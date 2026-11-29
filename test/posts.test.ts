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

  it('12/25 は特別な文面', () => {
    expect(post('2026-12-25', 'morning', 0, 0, '2026-12-24').startsWith('ついに最終日！')).toBe(true);
    expect(post('2026-12-25', 'evening', 321, 300, '2026-12-24')).toContain('星が灯りました。ご参加ありがとう！\nツリーには321個');
  });
});
