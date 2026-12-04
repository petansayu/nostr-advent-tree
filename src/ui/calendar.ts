import { windowMessages } from '../config/windows-2026';
import { formatJa } from '../core/date';
import { windowDates, windowState } from '../core/windows';
import type { Store } from '../store';
import { clear, h, overlay, toast } from './dom';
import { assetUrl } from './sprites';
import { spriteImage } from './tierzoom';

/**
 * ツリーの下の「窓のカレンダー」。1〜25 の窓を毎日ひとつずつ開ける。
 * 開けると、その日の限定の飾りと、ぺぇさんの一言（と絵があれば絵）が出る。
 * 一度開けた窓は、この端末では開いたまま（端末に保存。保存できなければ毎回閉じた状態から）。
 */

const key = (tTag: string) => `nostr-advent-tree:opened-windows:${tTag}`;

function loadOpened(tTag: string): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(key(tTag)) ?? '[]'));
  } catch {
    return new Set();
  }
}

function saveOpened(tTag: string, s: Set<string>) {
  try {
    localStorage.setItem(key(tTag), JSON.stringify([...s]));
  } catch {
    /* 保存できなくても動く */
  }
}

const dayNum = (date: string) => Number(date.slice(8, 10));

function openWindow(store: Store, date: string) {
  const o = store.ctx.config.limiteds.find((x) => x.date === date);
  const pic = h('img', { class: 'window-art', alt: '', src: assetUrl(`windows/${date}.png`), hidden: true });
  pic.addEventListener('load', () => (pic.hidden = false));
  overlay(
    h(
      'div',
      { class: 'window-detail' },
      h('h2', {}, `${formatJa(date)}の窓`),
      pic,
      o ? h('div', { class: 'window-ornament' }, spriteImage({ ornament: o }, 3), h('p', {}, `この日の限定の飾り「${o.name}」`)) : '',
      windowMessages[date] ? h('p', { class: 'window-message' }, windowMessages[date]) : '',
    ),
    { className: 'window-panel' },
  );
}

export class Calendar {
  readonly el = h('section', { class: 'calendar', 'aria-label': '窓のカレンダー' });
  private opened: Set<string>;

  constructor(private store: Store) {
    this.opened = loadOpened(store.ctx.tTag);
  }

  update() {
    const { store } = this;
    clear(this.el);
    const t = store.today();
    const decorated = !!store.myDecoration(t);
    const grid = h('div', { class: 'calendar-grid' });
    for (const date of windowDates(store.ctx.config)) {
      const st = windowState(date, t, decorated);
      const isOpen = st === 'openable' && this.opened.has(date);
      const o = store.ctx.config.limiteds.find((x) => x.date === date);
      const btn = h(
        'button',
        {
          class: `window ${isOpen ? 'open' : st}${date === t ? ' today' : ''}`,
          'aria-label': `${dayNum(date)}日の窓${isOpen ? '（開いている）' : st === 'future' ? '（まだ開けられない）' : ''}`,
          disabled: st === 'future',
          onclick: () => this.tap(date, st),
        },
        isOpen && o ? spriteImage({ ornament: o }, 1.5) : h('span', { class: 'window-door' }, h('span', { class: 'window-num' }, String(dayNum(date)))),
      );
      grid.append(btn);
    }
    this.el.append(h('h3', { class: 'calendar-title' }, '窓のカレンダー'), grid);
    this.el.append(h('p', { class: 'calendar-help' }, 'その日に飾ると、その日の窓が開けられます（過ぎた日の窓は、だれでも開けられます）'));
  }

  private tap(date: string, st: ReturnType<typeof windowState>) {
    if (st === 'future') return;
    if (st === 'today-locked') {
      toast(this.store.signer ? '今日のガチャを引いて飾ると、開けられます' : 'ログインして今日飾ると、開けられます');
      return;
    }
    if (!this.opened.has(date)) {
      this.opened.add(date);
      saveOpened(this.store.ctx.tTag, this.opened);
      // 扉が開く動き
      const btn = this.el.querySelectorAll<HTMLElement>('.window')[Number(date.slice(8, 10)) - 1];
      btn?.classList.add('opening');
      setTimeout(() => {
        this.update();
        openWindow(this.store, date);
      }, 450);
      return;
    }
    openWindow(this.store, date);
  }
}
