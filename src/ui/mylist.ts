import { formatJa } from '../core/date';
import { rarityLabel } from '../core/gacha';
import type { Decoration } from '../core/validate';
import type { Store } from '../store';
import { h, overlay } from './dom';
import { openDetail, spriteImage } from './tierzoom';

/** ログイン中の人の、これまでの飾り（日付順）。ほかの人の分は出さない（ぺぇさん決定 2026-12-23） */
export function myDecorations(store: Store): Decoration[] {
  return [...store.byDate.keys()].sort().flatMap((date) => store.myDecoration(date) ?? []);
}

/** 「これまでの飾り」の画面。行をタップすると飾りの詳細 */
export function openMyList(store: Store) {
  const mine = myDecorations(store);
  overlay(
    h(
      'div',
      { class: 'my-list' },
      h('h2', {}, 'これまでの飾り'),
      h('p', { class: 'muted' }, mine.length ? `${mine.length}日分。タップすると大きく見られます` : 'まだ飾りがありません'),
      h(
        'ul',
        {},
        ...mine.map((d) =>
          h(
            'li',
            {},
            h(
              'button',
              { class: 'my-item', onclick: () => openDetail(store, d) },
              spriteImage(d, 2),
              h(
                'span',
                { class: 'my-text' },
                h('span', { class: 'my-date' }, formatJa(d.date), h('span', { class: `rarity r-${d.ornament.rarity}` }, ` ${rarityLabel[d.ornament.rarity]}`)),
                h('span', { class: 'my-name' }, `「${d.ornament.name}」`),
                h('span', { class: `my-message${d.message ? '' : ' none'}` }, d.message || '（メッセージなし）'),
              ),
            ),
          ),
        ),
      ),
    ),
  );
}
