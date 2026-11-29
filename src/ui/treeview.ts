import { phaseOf } from '../core/context';
import { addDays, daysBetween, formatSlash } from '../core/date';
import { layoutTier, slotCount, TIER_COUNT, type TierLayout } from '../core/slots';
import type { Store } from '../store';
import { onSpritesChanged } from './sprites';
import { drawDynamic, drawStatic, geometry, tierAt, W, type TierDraw, type TreeState } from './tree';

export interface TierInfo {
  index: number;
  date: string;
  layout: TierLayout;
}

/** 今日の時点で何段見せるか */
export function visibleTiers(store: Store): number {
  const t = store.today();
  const p = phaseOf(store.ctx, t);
  if (p === 'before') return 0;
  if (p === 'after') return TIER_COUNT;
  return daysBetween(store.ctx.config.startDate, t) + 1;
}

export function tierInfo(store: Store, i: number): TierInfo {
  const date = addDays(store.ctx.config.startDate, i);
  return { index: i, date, layout: layoutTier(store.byDate.get(date) ?? [], date, slotCount(i)) };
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
    const visible = visibleTiers(this.store);
    const geo = geometry(visible);
    const tiers: TierDraw[] = [];
    for (let i = 0; i < visible; i++) tiers.push(toTierDraw(this.store, tierInfo(this.store, i)));
    const t = this.store.today();
    this.state = { geo, tiers, starLit: t >= this.store.ctx.config.endDate };
    for (const c of [this.canvas, this.staticLayer]) {
      c.width = W;
      c.height = geo.height;
    }
    this.canvas.style.aspectRatio = `${W} / ${geo.height}`;
    drawStatic(this.staticLayer.getContext('2d')!, this.state);
    this.frame();
    this.loop();
  }

  /** 今日の段の位置（キャンバス上の y、0〜1） */
  todayRatio(): number {
    if (!this.state || this.state.geo.visible === 0) return 0;
    return this.state.geo.tierTop(this.state.geo.visible - 1) / this.state.geo.height;
  }

  private frame() {
    if (!this.state) return;
    this.g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.g.drawImage(this.staticLayer, 0, 0);
    drawDynamic(this.g, this.state, performance.now());
  }

  private loop() {
    clearInterval(this.timer);
    if (document.hidden) return;
    this.timer = window.setInterval(() => this.frame(), 125);
  }
}
