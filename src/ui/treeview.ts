import { phaseOf } from '../core/context';
import { growthState } from '../core/growth';
import { addDays, daysBetween, formatSlash } from '../core/date';
import { layoutTier, TIER_COUNT, type TierLayout } from '../core/slots';
import type { Store } from '../store';
import { onSpritesChanged } from './sprites';
import { drawBurst, drawDynamic, drawStatic, findOrnamentPos, geometry, tierAt, W, type Geometry, type TierDraw, type TreeState } from './tree';

export interface TierInfo {
  index: number;
  date: string;
  layout: TierLayout;
}

/** 今日の時点で何本の帯（何日分）を見せるか */
export function visibleTiers(store: Store): number {
  const t = store.today();
  const p = phaseOf(store.ctx, t);
  if (p === 'before') return 0;
  if (p === 'after') return TIER_COUNT;
  return daysBetween(store.ctx.config.startDate, t) + 1;
}

/** 今日の木の画像（開始前は1日目の苗木、終了後は25日目） */
export function treeDay(store: Store): number {
  return Math.max(1, visibleTiers(store));
}

/** 今日の木の形。画像がまだなら null */
export function currentGeometry(store: Store): Geometry | null {
  return geometry(treeDay(store), visibleTiers(store));
}

export function tierInfo(store: Store, geo: Geometry, i: number): TierInfo {
  const date = addDays(store.ctx.config.startDate, i);
  return { index: i, date, layout: layoutTier(store.byDate.get(date) ?? [], date, geo.bands[i].slots.length) };
}

export function toTierDraw(store: Store, info: TierInfo): TierDraw {
  const me = store.signer?.pubkey;
  return {
    index: info.index,
    label: formatSlash(info.date),
    overflow: info.layout.overflow.length,
    slots: info.layout.slots.map((d) => (d ? { ornament: d.ornament, mine: d.pubkey === me, seed: `${d.pubkey}:${d.date}` } : null)),
  };
}

/** メイン画面のツリー */
export class TreeView {
  canvas = document.createElement('canvas');
  private g = this.canvas.getContext('2d')!;
  private staticLayer = document.createElement('canvas');
  private state: TreeState | null = null;
  private timer = 0;
  private flashSeed: string | null = null;
  private flashStart = 0;
  private static FLASH_MS = 1800;

  constructor(
    private store: Store,
    private onTier: (i: number) => void,
  ) {
    this.canvas.className = 'tree-canvas';
    this.canvas.addEventListener('click', (ev) => {
      if (!this.state) return;
      const r = this.canvas.getBoundingClientRect();
      const y = ((ev.clientY - r.top) / r.height) * this.canvas.height;
      const i = tierAt(this.state.geo, y);
      if (i !== null) this.onTier(i);
    });
    onSpritesChanged(() => this.update());
    document.addEventListener('visibilitychange', () => this.loop());
  }

  update() {
    const geo = currentGeometry(this.store);
    if (!geo) return; // 木の画像を読み込んだら、もう一度呼ばれる
    const tiers: TierDraw[] = [];
    for (let i = 0; i < geo.visible; i++) tiers.push(toTierDraw(this.store, tierInfo(this.store, geo, i)));
    const t = this.store.today();
    const achieved = growthState(this.store.ctx.config, this.store.total, t).achieved;
    const has = (id: string) => achieved.some((s) => s.id === id);
    this.state = { geo, tiers, starLit: t >= this.store.ctx.config.endDate, lights: has('lights'), presents: has('presents'), snowman: has('snowman'), aurora: has('aurora') };
    for (const c of [this.canvas, this.staticLayer]) {
      c.width = W;
      c.height = geo.height;
    }
    this.canvas.style.aspectRatio = `${W} / ${geo.height}`;
    const sg = this.staticLayer.getContext('2d')!;
    sg.imageSmoothingEnabled = false;
    drawStatic(sg, this.state);
    this.frame();
    this.loop();
  }

  /** 今日の帯の位置（キャンバスの高さに対する割合） */
  todayRatio(): number {
    if (!this.state || this.state.geo.visible === 0) return 0;
    const b = this.state.geo.bands[this.state.geo.visible - 1];
    return b.top / this.state.geo.height;
  }

  /** 飾りに「キラッ」を出す（seed = 公開鍵:日付） */
  flash(seed: string) {
    this.flashSeed = seed;
    this.flashStart = performance.now();
    this.loop();
  }

  /** 飾りの位置（キャンバスの高さに対する割合）。なければ null */
  ornamentRatio(seed: string): number | null {
    if (!this.state) return null;
    const p = findOrnamentPos(this.state, seed);
    return p ? p.y / this.state.geo.height : null;
  }

  private frame() {
    if (!this.state) return;
    const now = performance.now();
    this.g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.g.drawImage(this.staticLayer, 0, 0);
    drawDynamic(this.g, this.state, now);
    if (this.flashSeed) {
      const p = (now - this.flashStart) / TreeView.FLASH_MS;
      const pos = findOrnamentPos(this.state, this.flashSeed);
      if (p >= 1) {
        this.flashSeed = null;
        this.loop();
      } else if (pos) drawBurst(this.g, pos.x, pos.y, Math.max(0, p), this.flashSeed);
    }
  }

  private loop() {
    clearInterval(this.timer);
    if (document.hidden) return;
    // キラッの間はなめらかに、ふだんは控えめに描き直す
    this.timer = window.setInterval(() => this.frame(), this.flashSeed ? 33 : 125);
  }
}
