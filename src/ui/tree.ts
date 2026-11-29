import type { Ornament } from '../config/types';
import { readUint32BE, sha256Bytes } from '../core/hash';
import { slotCount, TIER_COUNT } from '../core/slots';
import { asset, sprite } from './sprites';

/** ツリーの寸法（論理ドット。1ドット = CSSの1px） */
export const W = 360;
export const CX = W / 2;
export const TH = 36; // 段の高さ
const SKIRT = 6; // 下の段にかぶさる裾
const TOP_PAD = 44; // 星の分
// 幹と植木鉢（trunk-pot.png は 72×72。上6ドットは段の裾の下に隠れる）
const TRUNK_H = 30;
const POT_H = 36;
// 植木鉢の下に見える雪原の高さ（ground.png は 360×240、平らな雪の上端が y=205）
const GROUND_H = 29;
const GROUND_SNOW_Y = 205;

export const tierBottomWidth = (i: number) => Math.round(76 + (224 * (TIER_COUNT - 1 - i)) / (TIER_COUNT - 1));
export const tierTopWidth = (i: number) => tierBottomWidth(i) - 44;

export interface SlotPos {
  x: number; // 中心
  y: number; // 中心
}

/** 段の中での y（0〜TH+SKIRT）における幅 */
function widthAt(i: number, y: number) {
  const wb = tierBottomWidth(i),
    wt = tierTopWidth(i);
  return wt + ((wb - wt) * Math.min(y, TH + SKIRT)) / (TH + SKIRT);
}

/** 段の中のスロット位置（段の上端を y=0 とする相対座標）。左から順に並ぶ */
export function slotPositions(i: number): SlotPos[] {
  const n = slotCount(i);
  const lower = Math.ceil(n / 2),
    upper = n - lower;
  const row = (count: number, cy: number) => {
    const w = widthAt(i, cy);
    const left = CX - w / 2 + 14,
      right = CX + w / 2 - 14;
    return Array.from({ length: count }, (_, k) => ({
      x: Math.round(count === 1 ? CX : left + ((right - left) * k) / (count - 1)),
      y: cy,
    }));
  };
  return [...row(lower, 27), ...row(upper, 12)].sort((a, b) => a.x - b.x || a.y - b.y);
}

export interface Geometry {
  visible: number; // 表示する段の数（0〜25）
  height: number;
  tierTop(i: number): number;
  trunkTop: number;
}

export function geometry(visible: number): Geometry {
  const trunkTop = TOP_PAD + visible * TH + SKIRT - 2;
  return {
    visible,
    height: trunkTop + TRUNK_H + POT_H + GROUND_H,
    tierTop: (i) => TOP_PAD + (visible - 1 - i) * TH,
    trunkTop,
  };
}

// ---------------------------------------------------------------- 描画

export interface OrnamentDraw {
  ornament: Ornament;
  mine: boolean;
  seed: string;
}

export interface TierDraw {
  index: number;
  label: string;
  /** スロット番号 → 飾り */
  slots: (OrnamentDraw | null)[];
  overflow: number;
}

const C = {
  outline: '#173322',
  dark: '#1f4a2a',
  base: '#2f6b3a',
  light: '#4f9a50',
  snow: '#eef6ff',
  snowShade: '#b9d0ea',
  trunk: '#7a4a2a',
  trunkDark: '#5a321c',
  pot: '#b8423a',
  potDark: '#8a2c28',
  gold: '#e8b84a',
  plate: '#f3e6c4',
  plateText: '#4a2c1e',
};

/** 1つの段の形（ドット絵）。oy は段の上端 */
export function drawTierShape(g: CanvasRenderingContext2D, i: number, oy: number) {
  const total = TH + SKIRT;
  for (let y = 0; y < total; y++) {
    const w = Math.round(widthAt(i, y));
    const x0 = Math.round(CX - w / 2),
      x1 = x0 + w;
    // 裾のギザギザ（下4ドット）：12ドットごとに丸くたれ下がる
    const fromBottom = total - 1 - y;
    for (let x = x0; x < x1; x++) {
      if (fromBottom < 3 && Math.abs(((x - x0) % 12) - 6) > 3 + fromBottom) continue;
      const rel = (x - x0) / w;
      let col = C.base;
      if (x === x0 || x === x1 - 1 || fromBottom === 0) col = C.outline;
      else if (rel < 0.28 && (x + y) % 2 === 0) col = C.light;
      else if (rel < 0.14) col = C.light;
      else if (rel > 0.8 && (x + y) % 2 === 0) col = C.dark;
      else if (rel > 0.9) col = C.dark;
      else if (fromBottom < 3) col = C.dark;
      g.fillStyle = col;
      g.fillRect(x, oy + y, 1, 1);
    }
    if (y === 0) {
      // 上の縁にうっすら雪
      g.fillStyle = C.snow;
      g.fillRect(x0 + 2, oy, w - 4, 1);
    }
  }
}

function drawPlate(g: CanvasRenderingContext2D, x: number, y: number, text: string, w = 26) {
  g.fillStyle = C.plateText;
  g.fillRect(x, y, w, 11);
  g.fillStyle = C.plate;
  g.fillRect(x + 1, y + 1, w - 2, 9);
  g.fillStyle = C.plateText;
  g.font = 'bold 8px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, x + w / 2, y + 6);
}

/** 星（32×32）。lit で光る */
export function drawStar(g: CanvasRenderingContext2D, cx: number, cy: number, lit: boolean, t = 0) {
  const img = asset(lit ? 'star-on.png' : 'star-off.png');
  if (img) {
    g.drawImage(img, cx - 16, cy - 16, 32, 32);
    return;
  }
  const R = 15,
    r = 6.5;
  const pts: [number, number][] = [];
  for (let k = 0; k < 10; k++) {
    const a = -Math.PI / 2 + (k * Math.PI) / 5;
    const rr = k % 2 === 0 ? R : r;
    pts.push([Math.cos(a) * rr, Math.sin(a) * rr]);
  }
  const inside = (x: number, y: number) => {
    let c = false;
    for (let a = 0, b = pts.length - 1; a < pts.length; b = a++) {
      const [xa, ya] = pts[a],
        [xb, yb] = pts[b];
      if (ya > y !== yb > y && x < ((xb - xa) * (y - ya)) / (yb - ya) + xa) c = !c;
    }
    return c;
  };
  if (lit) {
    const pulse = 0.5 + 0.5 * Math.sin(t / 300);
    g.fillStyle = `rgba(255, 230, 140, ${0.25 + 0.2 * pulse})`;
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      for (let d = 18; d < 24 + pulse * 3; d += 2) g.fillRect(Math.round(cx + Math.cos(a) * d), Math.round(cy + Math.sin(a) * d), 2, 2);
    }
  }
  for (let y = -16; y < 16; y++)
    for (let x = -16; x < 16; x++) {
      if (!inside(x + 0.5, y + 0.5)) continue;
      const edge = !inside(x - 0.5, y + 0.5) || !inside(x + 1.5, y + 0.5) || !inside(x + 0.5, y - 0.5) || !inside(x + 0.5, y + 1.5);
      g.fillStyle = edge ? '#7a5a1e' : lit ? (x + y < -4 ? '#fff4b0' : '#ffd23f') : x + y < -4 ? '#b8a06a' : '#8f7a4a';
      g.fillRect(cx + x, cy + y, 1, 1);
    }
}

function drawTrunkPotGround(g: CanvasRenderingContext2D, geo: Geometry) {
  const y0 = geo.trunkTop;
  const potBottom = y0 + TRUNK_H + POT_H;
  const ground = asset('ground.png');
  const trunk = asset('trunk-pot.png');
  if (ground && trunk) {
    // 平らな雪の上端が、鉢の底より6ドット上にくるように
    g.drawImage(ground, 0, potBottom - 6 - GROUND_SNOW_Y);
    g.drawImage(trunk, CX - 36, y0 - 6);
    return;
  }
  g.fillStyle = C.trunkDark;
  g.fillRect(CX - 12, y0, 24, TRUNK_H);
  g.fillStyle = C.trunk;
  g.fillRect(CX - 11, y0, 16, TRUNK_H);
  // 植木鉢
  const py = y0 + TRUNK_H;
  for (let y = 0; y < POT_H; y++) {
    const w = 64 - Math.round((y * 14) / POT_H);
    const x0 = CX - w / 2;
    g.fillStyle = C.potDark;
    g.fillRect(x0, py + y, w, 1);
    g.fillStyle = y === 0 || y === POT_H - 1 ? C.potDark : C.pot;
    g.fillRect(x0 + 1, py + y, w - 10, 1);
  }
  g.fillStyle = C.gold;
  g.fillRect(CX - 31, py + 10, 60, 3);
  g.fillStyle = C.snow;
  g.fillRect(CX - 30, py, 60, 2);
  // 雪原
  const gy = py + POT_H - 6;
  for (let y = 0; y < GROUND_H + 6; y++) {
    g.fillStyle = y < 2 ? C.snowShade : (y + Math.floor(y / 3)) % 7 === 0 ? C.snowShade : C.snow;
    const inset = Math.max(0, 40 - y * 6);
    g.fillRect(inset, gy + y, W - inset * 2, 1);
  }
  // 鉢を雪の上に重ね直す（下端）
  g.fillStyle = C.potDark;
  g.fillRect(CX - 25, py + POT_H - 6, 50, 6);
}

function hashFrac(s: string, k: number) {
  return (readUint32BE(sha256Bytes(`${s}:${k}`), 0) % 1000) / 1000;
}

/** 飾り1つ（中心 cx,cy）。キラキラなどの演出つき */
export function drawOrnament(g: CanvasRenderingContext2D, o: OrnamentDraw, cx: number, cy: number, t: number) {
  const x = cx - 12,
    y = cy - 12;
  if (o.ornament.rarity === 'limited') {
    const p = 0.5 + 0.5 * Math.sin(t / 500 + hashFrac(o.seed, 1) * 6);
    g.fillStyle = `rgba(255, 215, 90, ${0.18 + 0.22 * p})`;
    for (let yy = -15; yy <= 15; yy++)
      for (let xx = -15; xx <= 15; xx++) {
        const d = xx * xx + yy * yy;
        if (d <= 225 && d > 90 && (xx + yy) % 2 === 0) g.fillRect(cx + xx, cy + 1 + yy, 1, 1);
      }
  }
  g.drawImage(sprite(o.ornament), x, y, 24, 24);
  if (o.ornament.rarity === 'rare' || o.ornament.rarity === 'limited') {
    // 小さなキラキラ（2つ。時間で位置と明るさが変わる）
    for (let k = 0; k < 2; k++) {
      const cycle = Math.floor(t / 700 + hashFrac(o.seed, k + 2) * 10);
      const on = (t / 700 + hashFrac(o.seed, k + 2) * 10) % 1 < 0.45;
      if (!on) continue;
      const sx = Math.round(x + 2 + hashFrac(o.seed, cycle * 7 + k) * 20);
      const sy = Math.round(y + 2 + hashFrac(o.seed, cycle * 13 + k) * 20);
      g.fillStyle = o.ornament.rarity === 'limited' ? '#fff3a0' : '#ffffff';
      g.fillRect(sx, sy - 1, 1, 3);
      g.fillRect(sx - 1, sy, 3, 1);
    }
  }
  if (o.mine) {
    // 自分の飾りの印：下に小さなハート
    const hx = cx - 3,
      hy = cy + 13;
    g.fillStyle = '#ff6b8a';
    g.fillRect(hx, hy, 2, 1);
    g.fillRect(hx + 3, hy, 2, 1);
    g.fillRect(hx - 0, hy + 1, 5, 1);
    g.fillRect(hx + 1, hy + 2, 3, 1);
    g.fillRect(hx + 2, hy + 3, 1, 1);
  }
}

export interface TreeState {
  geo: Geometry;
  tiers: TierDraw[]; // index 0 = 一番下
  starLit: boolean;
}

/** 段の形・札・幹など、動かない部分 */
export function drawStatic(g: CanvasRenderingContext2D, s: TreeState) {
  const { geo } = s;
  g.clearRect(0, 0, W, geo.height);
  drawTrunkPotGround(g, geo);
  for (let i = 0; i < geo.visible; i++) drawTierShape(g, i, geo.tierTop(i));
  for (const tier of s.tiers) {
    const top = geo.tierTop(tier.index);
    const wb = tierBottomWidth(tier.index);
    drawPlate(g, Math.min(W - 27, CX + wb / 2 + 2), top + TH - 12, tier.label);
    if (tier.overflow > 0) drawPlate(g, Math.max(1, CX - wb / 2 - 28), top + TH - 12, `+${tier.overflow}`);
  }
}

export function drawDynamic(g: CanvasRenderingContext2D, s: TreeState, t: number, withStar = true) {
  const { geo } = s;
  if (withStar) {
    // 星：一番上に見えている段のてっぺん
    const starY = geo.visible > 0 ? geo.tierTop(geo.visible - 1) - 12 : geo.trunkTop - 14;
    drawStar(g, CX, starY, s.starLit, t);
  }
  for (const tier of s.tiers) {
    const top = geo.tierTop(tier.index);
    const pos = slotPositions(tier.index);
    tier.slots.forEach((o, k) => {
      if (o) drawOrnament(g, o, pos[k].x, top + pos[k].y, t);
    });
  }
}

/** y 座標（ツリーのキャンバス上）がどの段か */
export function tierAt(geo: Geometry, y: number): number | null {
  for (let i = geo.visible - 1; i >= 0; i--) {
    const top = geo.tierTop(i);
    if (y >= top - 6 && y < top + TH) return i;
  }
  return null;
}
