import type { Ornament } from '../config/types';
import { readUint32BE, sha256Bytes } from '../core/hash';
import { asset, sprite } from './sprites';

/**
 * ツリー本体は Growth の画像（tree/day-01〜25.png、200×216）を2倍で描く。
 * 木全体が日ごとに大きくなる。今日の木を「見えている日数」の数だけ横の帯に分け、
 * 下の帯から 12/1、12/2… の飾りを付ける。飾れる場所（スロット）は帯の中の木の幅から計算する。
 * 寸法は論理ドット（1ドット = CSSの約1px）。
 */
export const W = 384;
export const CX = W / 2;
const SCALE = 2;
const IMG_W = 200;
const IMG_DX = CX - (IMG_W * SCALE) / 2; // 画像の左端（-8）
const TOP_PAD = 36; // 星の分
const ROW_GAP = 15; // 飾りの列の間隔（縦）
const SLOT_GAP = 18; // 飾りの間隔（横）
const ORN = 24;
// 幹と植木鉢（trunk-pot.png は 72×72。0〜7行目が切り口、8〜21行目が幹、22行目からが鉢）
// どちらも木の画像の「後ろ」に描く。幹は画像の切り株を使わず、幹の1行（BARK_ROW）を縦に伸ばして
// まっすぐな幹にし、葉がしっかり茂っている所まで差し込む。植木鉢は POT_FROM 行目から下だけを使う。
const TRUNK_POT_H = 72;
const BARK_ROW = 14;
const POT_FROM = 20;
const POT_TOP_ROW = 22;
const POT_UNDER_TREE = 4; // 鉢のふちを木の裾の何ドット上まで隠すか
const TRUNK_INTO_FOLIAGE = 12; // 葉が茂っている所から、さらに何ドット上まで幹を伸ばすか
// 雪原（ground.png は 384×256、平らな雪の上端が y=219）
const GROUND_SNOW_Y = 219;
const GROUND_BELOW = 37; // 鉢の底より下に見える雪原の高さ

export const treeImageName = (day: number) => `tree/day-${String(day).padStart(2, '0')}.png`;

// ---------------------------------------------------------------- 木の形

interface Silhouette {
  top: number; // 画像の中で木がある一番上の行
  bottom: number; // 一番下の行
  left: number[]; // 行ごとの左端（なければ -1）
  right: number[];
  /** 幹のあたり（まんなか16ドット）が葉でほぼ埋まっている一番下の行 */
  solidBottom: number;
  /** 画像の各ドットが葉かどうか（1 = 葉） */
  mask: Uint8Array;
  width: number;
}

const silCache = new Map<number, Silhouette>();

function silhouette(day: number): Silhouette | null {
  const cached = silCache.get(day);
  if (cached) return cached;
  const img = asset(treeImageName(day));
  if (!img) return null;
  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0);
  const { data } = g.getImageData(0, 0, c.width, c.height);
  const left: number[] = [],
    right: number[] = [];
  let top = -1,
    bottom = -1;
  for (let y = 0; y < c.height; y++) {
    let l = -1,
      r = -1;
    for (let x = 0; x < c.width; x++)
      if (data[(y * c.width + x) * 4 + 3] > 128) {
        if (l < 0) l = x;
        r = x;
      }
    left.push(l);
    right.push(r);
    if (l >= 0) {
      if (top < 0) top = y;
      bottom = y;
    }
  }
  const mid = Math.floor(c.width / 2);
  let solidBottom = top;
  for (let y = top; y <= bottom; y++) {
    let n = 0;
    for (let x = mid - 8; x < mid + 8; x++) if (data[(y * c.width + x) * 4 + 3] > 128) n++;
    if (n >= 12) solidBottom = y;
  }
  const mask = new Uint8Array(c.width * c.height);
  for (let i = 0; i < mask.length; i++) mask[i] = data[i * 4 + 3] > 128 ? 1 : 0;
  const s = { top, bottom, left, right, solidBottom, mask, width: c.width };
  silCache.set(day, s);
  return s;
}

export interface SlotPos {
  x: number; // 中心
  y: number; // 中心
}

export interface Band {
  index: number; // 0 = 一番下（12/1）
  top: number;
  bottom: number;
  /** 帯のまんなかでの木の左右の端 */
  left: number;
  right: number;
  slots: SlotPos[];
}

export interface Geometry {
  day: number; // 表示する木の画像（1〜25）
  visible: number; // 帯の数（0〜25）
  height: number;
  /** 画像の上端（キャンバス上の y） */
  imgY: number;
  tipX: number;
  tipY: number;
  treeBottom: number;
  /** trunk-pot.png の0行目の y */
  trunkTop: number;
  /** 木の後ろに伸ばす幹の上端の y */
  barkTop: number;
  bands: Band[];
  /** イルミネーション：電球の位置と色（0=赤 1=黄 2=青 3=緑） */
  bulbs: Bulb[];
  /** 電球をつなぐ電線（ゆるく垂れた線の点の並び） */
  wires: SlotPos[][];
}

export interface Bulb {
  x: number;
  y: number;
  color: number;
}

/**
 * イルミネーションの電球を並べる。木を斜めに横切る電線を何本か張り、
 * 電線にそって約15ドットおきに電球を付ける。木の外にはみ出す電球は付けない。
 */
/** キャンバスの (x, y) のまわり（3×3ドット）が、すべて木の葉の上か */
function onFoliage(sil: Silhouette, imgY: number, x: number, y: number): boolean {
  for (const [dx, dy] of [[0, 0], [-3, 0], [3, 0], [0, -3], [0, 3]]) {
    const ix = Math.floor((x + dx - IMG_DX) / SCALE),
      iy = Math.floor((y + dy - imgY) / SCALE);
    if (ix < 0 || iy < 0 || ix >= sil.width || !sil.mask[iy * sil.width + ix]) return false;
  }
  return true;
}

function lightString(sil: Silhouette, imgY: number, tipY: number, treeBottom: number): { bulbs: Bulb[]; wires: SlotPos[][] } {
  const bulbs: Bulb[] = [];
  const wires: SlotPos[][] = [];
  const treeH = treeBottom - tipY;
  const lines = Math.max(2, Math.round(treeH / 40));
  for (let i = 0; i < lines; i++) {
    const yBase = tipY + (treeH * (i + 0.75)) / (lines + 0.25);
    const [l, r] = extentAt(sil, imgY, yBase);
    const x0 = l + 8,
      x1 = r - 8;
    if (x1 - x0 < 24) continue;
    const sag = Math.min(12, (x1 - x0) * 0.08); // まんなかが垂れる
    const tilt = (i % 2 ? 1 : -1) * Math.min(14, (x1 - x0) * 0.07); // 交互に斜めに
    const at = (t: number) => ({ x: x0 + (x1 - x0) * t, y: yBase + sag * 4 * t * (1 - t) + tilt * (t - 0.5) });
    const wire: SlotPos[] = [];
    for (let x = 0; x <= x1 - x0; x++) {
      const p = at(x / (x1 - x0));
      const wx = Math.round(p.x),
        wy = Math.round(p.y);
      const ix = Math.floor((wx - IMG_DX) / SCALE),
        iy = Math.floor((wy - imgY) / SCALE);
      if (ix >= 0 && iy >= 0 && ix < sil.width && sil.mask[iy * sil.width + ix]) wire.push({ x: wx, y: wy });
    }
    wires.push(wire);
    const n = Math.max(2, Math.round((x1 - x0) / 15));
    for (let k = 0; k <= n; k++) {
      const p = at(k / n);
      if (!onFoliage(sil, imgY, Math.round(p.x), Math.round(p.y) + 3)) continue;
      bulbs.push({ x: Math.round(p.x), y: Math.round(p.y) + 3, color: (k + i) % 4 });
    }
  }
  return { bulbs, wires };
}

/** 画像の行 → キャンバスの y */
const rowToY = (imgY: number, row: number) => imgY + row * SCALE;

/**
 * 木の形から、あるキャンバスの y での左右の端。
 * 枝のすき間で細くならないよう、前後数行で一番広いところを使う。
 */
function extentAt(sil: Silhouette, imgY: number, y: number): [number, number] {
  const row = Math.floor((y - imgY) / SCALE);
  let l = Infinity,
    r = -Infinity;
  for (let k = row - 4; k <= row + 4; k++) {
    if (k < sil.top || k > sil.bottom) continue;
    if (sil.left[k] < 0) continue;
    l = Math.min(l, sil.left[k]);
    r = Math.max(r, sil.right[k]);
  }
  if (!isFinite(l)) return [CX, CX];
  return [IMG_DX + l * SCALE, IMG_DX + (r + 1) * SCALE];
}

/** 木の画像がまだ読み込めていなければ null */
export function geometry(day: number, visible: number): Geometry | null {
  const sil = silhouette(day);
  if (!sil) return null;
  const imgY = TOP_PAD - sil.top * SCALE;
  const tipY = rowToY(imgY, sil.top);
  const treeBottom = rowToY(imgY, sil.bottom + 1);
  const tipRow = sil.top;
  const tipX = IMG_DX + ((sil.left[tipRow] + sil.right[tipRow] + 1) / 2) * SCALE;
  // 鉢のふちが木の裾に少し隠れる位置。幹は葉が茂っている所の少し上まで
  const trunkTop = treeBottom - POT_UNDER_TREE - POT_TOP_ROW;
  const barkTop = Math.min(trunkTop + POT_FROM, rowToY(imgY, sil.solidBottom + 1) - TRUNK_INTO_FOLIAGE);
  const height = trunkTop + TRUNK_POT_H + GROUND_BELOW;

  const bands: Band[] = [];
  if (visible > 0) {
    // 帯の境目：どの日も飾れる数がだいたい同じになるよう、木の面積（使える幅）で等分する。
    // 高さで等分すると、今日の帯が細い先端になって、ほとんど飾れなくなるため。
    const ys: number[] = [];
    const cum: number[] = [0];
    for (let y = tipY; y < treeBottom; y++) {
      const [l, r] = extentAt(sil, imgY, y);
      ys.push(y);
      cum.push(cum[cum.length - 1] + Math.max(0, r - l - ORN));
    }
    const total = cum[cum.length - 1];
    /** 下から k 本目の帯の上端の y（k = visible なら木のてっぺん） */
    const boundary = (k: number) => {
      if (k <= 0) return treeBottom;
      if (k >= visible) return tipY;
      const target = total * (1 - k / visible); // 上から数えた面積
      let i = 0;
      while (i < ys.length && cum[i + 1] < target) i++;
      return ys[Math.min(i, ys.length - 1)];
    };
    for (let k = 0; k < visible; k++) {
      const top = boundary(k + 1);
      const bottom = boundary(k);
      const bandH = bottom - top;
      const rows = Math.max(1, Math.round(bandH / ROW_GAP));
      const slots: SlotPos[] = [];
      for (let r = 0; r < rows; r++) {
        const y = Math.round(top + ((r + 0.5) * bandH) / rows);
        const [l, rr] = extentAt(sil, imgY, y);
        const usable = rr - l - ORN - 4;
        if (usable < 0) continue;
        const count = Math.floor(usable / SLOT_GAP) + 1;
        const x0 = l + 2 + ORN / 2,
          x1 = rr - 2 - ORN / 2;
        for (let i = 0; i < count; i++) slots.push({ x: Math.round(count === 1 ? (l + rr) / 2 : x0 + ((x1 - x0) * i) / (count - 1)), y });
      }
      if (slots.length === 0) {
        const y = Math.round((top + bottom) / 2);
        const [l, rr] = extentAt(sil, imgY, y);
        slots.push({ x: Math.round((l + rr) / 2), y });
      }
      slots.sort((a, b) => a.x - b.x || a.y - b.y);
      const [l, rr] = extentAt(sil, imgY, (top + bottom) / 2);
      bands.push({ index: k, top, bottom, left: l, right: rr, slots });
    }
  }
  const { bulbs, wires } = lightString(sil, imgY, tipY, treeBottom);
  return { day, visible, height, imgY, tipX, tipY, treeBottom, trunkTop, barkTop, bands, bulbs, wires };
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

function drawPlate(g: CanvasRenderingContext2D, x: number, y: number, text: string, w = 26) {
  g.fillStyle = '#4a2c1e';
  g.fillRect(x, y, w, 11);
  g.fillStyle = '#f3e6c4';
  g.fillRect(x + 1, y + 1, w - 2, 9);
  g.fillStyle = '#4a2c1e';
  g.font = 'bold 8px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, x + w / 2, y + 6);
}

/** 星（32×32）。lit で光る */
export function drawStar(g: CanvasRenderingContext2D, cx: number, cy: number, lit: boolean) {
  const img = asset(lit ? 'star-on.png' : 'star-off.png');
  if (img) g.drawImage(img, Math.round(cx - 16), Math.round(cy - 16), 32, 32);
}

export function drawTreeImage(g: CanvasRenderingContext2D, geo: Geometry) {
  const img = asset(treeImageName(geo.day));
  if (!img) return;
  g.imageSmoothingEnabled = false;
  g.drawImage(img, IMG_DX, geo.imgY, img.naturalWidth * SCALE, img.naturalHeight * SCALE);
}

function drawTrunkPotGround(g: CanvasRenderingContext2D, geo: Geometry) {
  const potBottom = geo.trunkTop + TRUNK_POT_H;
  const ground = asset('ground.png');
  const trunk = asset('trunk-pot.png');
  // 平らな雪の上端が、鉢の底より6ドット上にくるように
  if (ground) g.drawImage(ground, 0, potBottom - 6 - GROUND_SNOW_Y);
  if (!trunk) return;
  const x = CX - 36;
  // まっすぐな幹（幹の1行を縦に伸ばす）。この後に木の画像を重ねるので、上の部分は葉に隠れる
  g.drawImage(trunk, 0, BARK_ROW, 72, 1, x, geo.barkTop, 72, geo.trunkTop + POT_FROM + 2 - geo.barkTop);
  // 植木鉢
  g.drawImage(trunk, 0, POT_FROM, 72, TRUNK_POT_H - POT_FROM, x, geo.trunkTop + POT_FROM, 72, TRUNK_POT_H - POT_FROM);
}

// 根元の飾り（プレゼント・雪だるま）。どちらも木と同じ2倍で描く（1倍だと小さすぎて何かわからないため）。
// 下の端を鉢の底より少し下にして、雪に少し埋まって見えるようにする
const BASE_SCALE = 2;
const BASE_SINK = 4;
const POT_LEFT = 6; // trunk-pot.png の鉢の左端の列
const POT_RIGHT = 65; // 右端の列
// プレゼントの山（presents.png は 48×32）：鉢の右どなりに、鉢に少し重ねる
const PRESENTS_OVER_POT = 14;
// 雪だるま（snowman.png は 32×40）：鉢の左どなりに、鉢から少し離す
const SNOWMAN_GAP = 4;

function baseImage(g: CanvasRenderingContext2D, geo: Geometry, name: string, place: (w: number) => number) {
  const img = asset(name);
  if (!img) return;
  const w = img.naturalWidth * BASE_SCALE,
    hh = img.naturalHeight * BASE_SCALE;
  const potBottom = geo.trunkTop + TRUNK_POT_H;
  g.imageSmoothingEnabled = false;
  g.drawImage(img, place(w), potBottom + BASE_SINK - hh, w, hh);
}

function drawPresents(g: CanvasRenderingContext2D, geo: Geometry) {
  baseImage(g, geo, 'presents.png', () => CX - 36 + POT_RIGHT + 1 - PRESENTS_OVER_POT);
}

function drawSnowman(g: CanvasRenderingContext2D, geo: Geometry) {
  baseImage(g, geo, 'snowman.png', (w) => CX - 36 + POT_LEFT - SNOWMAN_GAP - w);
}

// オーロラ（aurora.png は 384×256）。ツリーのキャンバスの一番上から、木の後ろの夜空に重ねる。
// 縁取りが濃いので、少しだけ透かして夜空になじませる
const AURORA_ALPHA = 0.8;

function drawAurora(g: CanvasRenderingContext2D) {
  const img = asset('aurora.png');
  if (!img) return;
  g.save();
  g.globalAlpha = AURORA_ALPHA;
  g.imageSmoothingEnabled = false;
  g.drawImage(img, 0, 0, W, (W * img.naturalHeight) / img.naturalWidth);
  g.restore();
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
    g.fillRect(hx, hy + 1, 5, 1);
    g.fillRect(hx + 1, hy + 2, 3, 1);
    g.fillRect(hx + 2, hy + 3, 1, 1);
  }
}

export interface TreeState {
  geo: Geometry;
  tiers: TierDraw[]; // index 0 = 一番下
  starLit: boolean;
  /** イルミネーションが点いているか */
  lights: boolean;
  /** プレゼントが出ているか */
  presents: boolean;
  /** 雪だるまが出ているか */
  snowman: boolean;
  /** オーロラが出ているか */
  aurora: boolean;
}

/** 木・札・幹など、動かない部分 */
export function drawStatic(g: CanvasRenderingContext2D, s: TreeState) {
  const { geo } = s;
  g.clearRect(0, 0, W, geo.height);
  if (s.aurora) drawAurora(g);
  drawTrunkPotGround(g, geo);
  drawTreeImage(g, geo);
  if (s.presents) drawPresents(g, geo);
  if (s.snowman) drawSnowman(g, geo);
  // 日付の札（飾りきれなかった数も「12/3 +5」のように同じ札に）。
  // 下の帯は細いので、重なるときは上へずらす
  let lastY = Infinity;
  for (const tier of [...s.tiers].sort((a, b) => a.index - b.index)) {
    const b = geo.bands[tier.index];
    const text = tier.overflow > 0 ? `${tier.label} +${tier.overflow}` : tier.label;
    const w = tier.overflow > 0 ? 26 + 6 * String(tier.overflow).length + 6 : 26;
    const y = Math.min(Math.round((b.top + b.bottom) / 2) - 5, lastY - 12);
    lastY = y;
    drawPlate(g, Math.min(W - w - 1, Math.round(b.right) + 2), y, text, w);
  }
}

/** 飾り（と星）。only を渡すとその帯の飾りだけ */
export function drawDynamic(g: CanvasRenderingContext2D, s: TreeState, t: number, withStar = true, only?: number) {
  const { geo } = s;
  if (withStar) drawStar(g, geo.tipX, geo.tipY - 12, s.starLit);
  for (const tier of s.tiers) {
    if (only !== undefined && tier.index !== only) continue;
    const pos = geo.bands[tier.index].slots;
    tier.slots.forEach((o, k) => {
      if (o) drawOrnament(g, o, pos[k].x, pos[k].y, t);
    });
  }
  // イルミネーションは飾りの手前に（飾りが多くても見えるように）
  if (s.lights) drawLights(g, geo, t);
}

/** y 座標（ツリーのキャンバス上）がどの帯か */
export function tierAt(geo: Geometry, y: number): number | null {
  for (const b of geo.bands) if (y >= b.top && y < b.bottom) return b.index;
  // 一番上・一番下の帯は、少し外側をタップしても反応させる
  const n = geo.bands.length;
  if (n && y < geo.bands[n - 1].top && y >= geo.bands[n - 1].top - 16) return n - 1;
  if (n && y >= geo.bands[0].bottom && y < geo.bands[0].bottom + 12) return 0;
  return null;
}

/**
 * 自分の飾りが付いたときの「キラッ」。p は 0〜1（経過の割合）。
 * 8方向に光の粒が広がりながら消え、まんなかが一瞬白く光る。まわりに小さな星がまたたく。
 */
export function drawBurst(g: CanvasRenderingContext2D, cx: number, cy: number, p: number, seed: string) {
  const ease = 1 - (1 - p) * (1 - p);
  const alpha = Math.max(0, 1 - p);
  const rgba = (r: number, gg: number, b: number, a: number) => `rgba(${r}, ${gg}, ${b}, ${Math.max(0, a)})`;
  // まんなかの光（4方向に伸びる十字の星。最初に大きく、すぐ小さくなる）
  if (p < 0.45) {
    const q = p / 0.45;
    const s = Math.round(4 + 14 * (1 - Math.abs(q - 0.25) / 0.75));
    g.fillStyle = rgba(255, 255, 255, 1 - q * 0.7);
    g.fillRect(cx - s, cy - 1, s * 2 + 1, 3);
    g.fillRect(cx - 1, cy - s, 3, s * 2 + 1);
    g.fillRect(cx - 3, cy - 3, 7, 7);
    g.fillStyle = rgba(255, 236, 140, 1 - q);
    g.fillRect(cx - 2, cy - 2, 5, 5);
  }
  // 広がる光の輪（点線）
  const ring = 8 + 26 * ease;
  g.fillStyle = rgba(255, 248, 210, alpha * 0.8);
  for (let k = 0; k < 24; k++) {
    const a = (k * Math.PI * 2) / 24;
    g.fillRect(Math.round(cx + Math.cos(a) * ring) - 1, Math.round(cy + Math.sin(a) * ring) - 1, 2, 2);
  }
  // 8方向に飛ぶ光の粒（金と白）
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4 + Math.PI / 8;
    const d = 12 + 30 * ease;
    g.fillStyle = k % 2 === 0 ? rgba(255, 215, 90, alpha) : rgba(255, 255, 255, alpha);
    g.fillRect(Math.round(cx + Math.cos(a) * d) - 1, Math.round(cy + Math.sin(a) * d) - 1, 3, 3);
    g.fillRect(Math.round(cx + Math.cos(a) * (d - 6)), Math.round(cy + Math.sin(a) * (d - 6)), 2, 2);
  }
  // まわりにまたたく星
  for (let k = 0; k < 6; k++) {
    const start = hashFrac(seed, 40 + k) * 0.45;
    const q = (p - start) / 0.45;
    if (q < 0 || q > 1) continue;
    const a = hashFrac(seed, 50 + k) * Math.PI * 2;
    const d = 16 + hashFrac(seed, 60 + k) * 20;
    const x = Math.round(cx + Math.cos(a) * d),
      y = Math.round(cy + Math.sin(a) * d);
    const s = q < 0.3 || q > 0.7 ? 2 : 3;
    g.fillStyle = rgba(255, 243, 160, 1 - q * 0.8);
    g.fillRect(x - s, y, s * 2 + 1, 1);
    g.fillRect(x, y - s, 1, s * 2 + 1);
  }
}

/** 飾りの位置（seed = 公開鍵:日付）。見つからなければ null */
export function findOrnamentPos(s: TreeState, seed: string): SlotPos | null {
  for (const tier of s.tiers) {
    const k = tier.slots.findIndex((o) => o?.seed === seed);
    if (k >= 0) return s.geo.bands[tier.index].slots[k];
  }
  return null;
}

const BULB_NAMES = ['bulb-red.png', 'bulb-yellow.png', 'bulb-blue.png', 'bulb-green.png'];
const BULB_GLOW = ['255, 90, 90', '255, 220, 90', '120, 180, 255', '110, 230, 120'];

/**
 * イルミネーション。電線を細く描き、電球を順番に点滅させる（3つに1つずつ消えて流れて見える）。
 * 点いている電球のまわりには、その色の光をうっすら。
 */
export function drawLights(g: CanvasRenderingContext2D, geo: Geometry, t: number) {
  g.fillStyle = 'rgba(40, 28, 20, 0.55)';
  for (const wire of geo.wires) for (const p of wire) g.fillRect(p.x, p.y, 1, 1);
  const step = Math.floor(t / 650);
  geo.bulbs.forEach((b, j) => {
    const on = (j + step) % 3 !== 0;
    const img = asset(BULB_NAMES[b.color]);
    if (on) {
      g.fillStyle = 'rgba(' + BULB_GLOW[b.color] + ', 0.28)';
      for (let yy = -7; yy <= 7; yy++)
        for (let xx = -7; xx <= 7; xx++) {
          const d = xx * xx + yy * yy;
          if (d <= 49 && d > 16 && (xx + yy) % 2 === 0) g.fillRect(b.x + xx, b.y + yy, 1, 1);
        }
    }
    g.globalAlpha = on ? 1 : 0.4;
    if (img) g.drawImage(img, b.x - 5, b.y - 5, 10, 10);
    else {
      g.fillStyle = 'rgb(' + BULB_GLOW[b.color] + ')';
      g.fillRect(b.x - 2, b.y - 2, 4, 4);
    }
    g.globalAlpha = 1;
  });
}
