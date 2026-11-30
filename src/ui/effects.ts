import type { GrowthStage } from '../config/types';
import { h, overlay } from './dom';

/**
 * 成長演出のうち、画面全体にかかるもの（いまは雪）。
 * 夜空と同じく、1ドット = CSSの2px のドット絵で描く。
 */
const DOT = 2;

interface Flake {
  x: number;
  y: number;
  vy: number; // ドット/秒
  phase: number;
  size: 1 | 2;
}

export class Snow {
  private canvas = document.createElement('canvas');
  private g = this.canvas.getContext('2d')!;
  private flakes: Flake[] = [];
  private running = false;
  private raf = 0;
  private last = 0;

  constructor() {
    this.canvas.className = 'snow-layer';
    this.canvas.setAttribute('aria-hidden', 'true');
    document.addEventListener('visibilitychange', () => (document.hidden ? this.pause() : this.running && this.resume()));
    window.addEventListener('resize', () => this.resize());
  }

  set(on: boolean) {
    if (on === this.running) return;
    this.running = on;
    if (on) {
      document.body.append(this.canvas);
      this.resize();
      this.resume();
    } else {
      this.pause();
      this.canvas.remove();
    }
  }

  private resize() {
    if (!this.running) return;
    const r = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width / DOT)),
      hh = Math.max(1, Math.round(r.height / DOT));
    if (w === this.canvas.width && hh === this.canvas.height) return;
    this.canvas.width = w;
    this.canvas.height = hh;
    const n = Math.round((w * hh) / 900); // 画面の広さに合わせた数
    this.flakes = Array.from({ length: n }, () => this.newFlake(true));
  }

  private newFlake(anywhere: boolean): Flake {
    return {
      x: Math.random() * this.canvas.width,
      y: anywhere ? Math.random() * this.canvas.height : -2,
      vy: 6 + Math.random() * 10,
      phase: Math.random() * Math.PI * 2,
      size: Math.random() < 0.25 ? 2 : 1,
    };
  }

  private resume() {
    cancelAnimationFrame(this.raf);
    this.last = performance.now();
    const tick = (now: number) => {
      // 30fps くらいで十分
      if (now - this.last >= 33) {
        this.step(Math.min(0.1, (now - this.last) / 1000), now);
        this.last = now;
      }
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  private pause() {
    cancelAnimationFrame(this.raf);
  }

  private step(dt: number, now: number) {
    const { g, canvas } = this;
    g.clearRect(0, 0, canvas.width, canvas.height);
    for (const f of this.flakes) {
      f.y += f.vy * dt;
      const x = f.x + Math.sin(now / 1400 + f.phase) * 3;
      if (f.y > canvas.height + 2) Object.assign(f, this.newFlake(false));
      g.fillStyle = f.size === 2 ? 'rgba(255,255,255,0.95)' : 'rgba(230,240,255,0.8)';
      g.fillRect(Math.round(x), Math.round(f.y), f.size, f.size);
    }
  }
}

// ---------------------------------------------------------------- 初めて出たときのお知らせ

function seenKey(tTag: string) {
  return `nostr-advent-tree:seen-stages:${tTag}`;
}

function loadSeen(tTag: string): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(seenKey(tTag)) ?? '[]'));
  } catch {
    return new Set();
  }
}

function saveSeen(tTag: string, seen: Set<string>) {
  try {
    localStorage.setItem(seenKey(tTag), JSON.stringify([...seen]));
  } catch {
    /* 保存できなくても動く（毎回お知らせが出るだけ） */
  }
}

/**
 * 画面に出せるようになった演出。演出を作ったらここに足す。
 * まだ作っていない演出はお知らせしない（「見た」にも記録しないので、作ったあとでお知らせが出る）。
 */
const IMPLEMENTED = new Set(['snow', 'lights', 'presents', 'snowman', 'aurora', 'star']);

/** まだ見ていない演出があれば、お知らせを出す（見たかどうかは端末に保存） */
export function announceNewStages(tTag: string, achieved: GrowthStage[]) {
  const seen = loadSeen(tTag);
  const fresh = achieved.filter((s) => IMPLEMENTED.has(s.id) && !seen.has(s.id));
  if (fresh.length === 0) return;
  for (const s of fresh) seen.add(s.id);
  saveSeen(tTag, seen);
  const { close } = overlay(
    h(
      'div',
      { class: 'announce' },
      h('div', { class: 'announce-star', 'aria-hidden': 'true' }, '✦'),
      ...fresh.map((s) => h('p', { class: 'announce-text' }, s.announce)),
      h('button', { class: 'btn primary', onclick: () => close() }, 'ツリーを見る'),
    ),
    { className: 'announce-panel' },
  );
}
