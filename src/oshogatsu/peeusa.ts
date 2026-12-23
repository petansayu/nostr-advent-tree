import { h, toast } from '../ui/dom';
import { art } from './assets';
import { peeusaSpots, type PeeusaSpot } from './config';

/**
 * ぺぇうさ探し。毎晩、部屋のどこかに1匹かくれている。サイトに説明は書かない。
 * 見つけた夜は、この端末の中にだけ覚えておく（Nostr には何も送らない）。
 */
export class PeeusaHunt {
  private found = new Set<string>();
  private key: string;

  constructor(tTag: string) {
    this.key = `nostr-oshogatsu:peeusa:${tTag}`;
    this.load();
  }

  /** ほかのタブで見つけた分も合わせる */
  private load() {
    try {
      const v: unknown = JSON.parse(localStorage.getItem(this.key) ?? '[]');
      if (Array.isArray(v)) for (const s of peeusaSpots) if (v.includes(s.night)) this.found.add(s.night);
    } catch {
      /* 読めない端末では、開いている間だけ覚えておく */
    }
  }

  /** 見つけた数を返す */
  find(night: string): number {
    this.load();
    this.found.add(night);
    try {
      localStorage.setItem(this.key, JSON.stringify([...this.found]));
    } catch {
      /* 保存できない端末 */
    }
    return this.found.size;
  }

  /** 部屋に置くぺぇうさ。絵がなければ出さない */
  element(spot: PeeusaSpot): HTMLElement | null {
    const src = art(`peeusa/${spot.id}`);
    if (!src) return null;
    const el = h('button', { class: 'prop peeusa', type: 'button', 'aria-label': 'ぺぇうさ', style: `left:${spot.x}%;bottom:${spot.y}%;width:${spot.w}%` }, h('img', { class: 'pix', src, alt: '' }));
    el.addEventListener('click', () => {
      const n = this.find(spot.night);
      const all = peeusaSpots.length;
      el.classList.remove('hop');
      void el.offsetWidth; // 続けてタップしても、もう一度跳ねるように
      el.classList.add('hop');
      document.querySelectorAll('.toast').forEach((t) => t.remove());
      toast(`ぺぇうさを見つけた！（${n}/${all}）${n === all ? ' ぜんぶ見つけた！' : ''}`);
    });
    return el;
  }
}
