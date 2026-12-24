import type { GrowthStage } from '../config/types';
import { h, overlay } from './dom';
import { asset } from './sprites';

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

/** お祝い画面を見た印（保存する名前） */
const CELEBRATED = 'celebrated-night';

/** お祝い画面に出す数 */
export interface FinalStats {
  total: number;
  people: number;
  /** ログイン中の人が参加した日数（ログインしていなければ null） */
  myDays: number | null;
}

/** まだ見ていない演出があれば、お知らせを出す（見たかどうかは端末に保存） */
export function announceNewStages(
  tTag: string,
  achieved: GrowthStage[],
  /** お祝い画面を出してよい時刻か（最終日の夜から） */
  celebrateReady: boolean,
  stats: () => FinalStats,
  onShare?: (st: FinalStats) => void,
  extra?: () => HTMLElement,
) {
  const seen = loadSeen(tTag);
  const fresh = achieved.filter((s) => IMPLEMENTED.has(s.id) && !seen.has(s.id));
  // 最終日の夜からは、ほかのお知らせの代わりに完成のお祝い画面を1回だけ。
  // 「見た」は星のお知らせとは別に覚える（最終日の朝に見てしまった人にも、夜にもう一度出すため）
  const party = celebrateReady && !seen.has(CELEBRATED);
  if (fresh.length === 0 && !party) return;
  // ほかの画面（飾る途中など）を開いているときは、閉じたあとの描き直しで出す
  if (party && document.querySelector('.overlay')) return;
  for (const s of fresh) seen.add(s.id);
  if (party) seen.add(CELEBRATED);
  saveSeen(tTag, seen);
  if (party) return celebrate(stats(), onShare, extra?.());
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

// ---------------------------------------------------------------- 完成のお祝い画面（12/25）

const CW = 160, // ドット（画面では2倍）
  CH = 96;
const FIRE_COLORS = ['#ffd75a', '#ff6b6b', '#7fd6ff', '#9dff8a', '#ff9be0', '#ffffff'];

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number; // 秒
  color: string;
}

/** 完成のお祝い画面。光る星のまわりに花火が上がる */
/** extra: 数字の下に足す欄（参加の記録） */
export function celebrate(st: FinalStats, onShare?: (st: FinalStats) => void, extra?: HTMLElement) {
  const canvas = document.createElement('canvas');
  canvas.width = CW;
  canvas.height = CH;
  canvas.className = 'celebrate-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  const g = canvas.getContext('2d')!;
  const sparks: Spark[] = [];
  let alive = true;
  let last = performance.now();
  let nextBurst = 0;
  const burst = (x: number, y: number) => {
    const color = FIRE_COLORS[Math.floor(Math.random() * FIRE_COLORS.length)];
    const n = 18;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const sp = 22 + Math.random() * 8;
      sparks.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.9 + Math.random() * 0.4, color });
    }
  };
  const frame = (now: number) => {
    if (!alive) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (now >= nextBurst) {
      // 星の左右に交互に
      const side = Math.random() < 0.5 ? -1 : 1;
      burst(CW / 2 + side * (30 + Math.random() * 40), 14 + Math.random() * 40);
      nextBurst = now + 450 + Math.random() * 500;
    }
    g.clearRect(0, 0, CW, CH);
    // 星のまわりの光（市松模様で、ゆっくり大きさが変わる）
    const cx = CW / 2,
      cy = CH / 2;
    const r = 22 + Math.sin(now / 400) * 3;
    g.fillStyle = 'rgba(255, 215, 90, 0.55)';
    for (let yy = -30; yy <= 30; yy++)
      for (let xx = -30; xx <= 30; xx++) {
        const d = Math.sqrt(xx * xx + yy * yy);
        if (d > 17 && d < r && (xx + yy) % 2 === 0) g.fillRect(cx + xx, cy + yy, 1, 1);
      }
    // 8方向の光の筋（回る）
    g.fillStyle = 'rgba(255, 240, 170, 0.8)';
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + now / 3000;
      for (let d = 26; d < 26 + 8 + (k % 2) * 6; d += 2) g.fillRect(Math.round(cx + Math.cos(a) * d), Math.round(cy + Math.sin(a) * d), 1, 1);
    }
    const star = asset('star-on.png');
    if (star) {
      g.imageSmoothingEnabled = false;
      g.drawImage(star, cx - 16, cy - 16, 32, 32);
    }
    // 花火
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i];
      p.life -= dt;
      if (p.life <= 0) {
        sparks.splice(i, 1);
        continue;
      }
      p.vy += 18 * dt; // 少し落ちる
      p.vx *= 0.97;
      p.vy *= 0.97;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.life < 0.3 && Math.random() < 0.5) continue; // 消えぎわはチラチラ
      g.fillStyle = p.color;
      g.fillRect(Math.round(p.x), Math.round(p.y), 1, 1);
    }
    requestAnimationFrame(frame);
  };

  const lines = [h('p', { class: 'celebrate-sub' }, 'ツリーが完成しました'), h('p', {}, `${st.total}個の飾りが集まりました`), h('p', {}, `${st.people}人が参加してくれました`)];
  if (st.myDays) lines.push(h('p', { class: 'celebrate-mine' }, `あなたは${st.myDays}日参加しました。ありがとう！`));
  const { close } = overlay(
    h(
      'div',
      { class: 'celebrate' },
      canvas,
      h('h2', { class: 'celebrate-title' }, 'メリークリスマス！'),
      ...lines,
      extra ?? '',
      h(
        'div',
        { class: 'row celebrate-buttons' },
        onShare ? h('button', { class: 'btn', onclick: () => onShare(st) }, 'Nostrでシェア') : '',
        h('button', { class: 'btn primary', onclick: () => close() }, 'ツリーを見る'),
      ),
    ),
    { className: 'celebrate-panel', onClose: () => (alive = false) },
  );
  requestAnimationFrame(frame);
}
