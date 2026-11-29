import type { Ornament } from '../config/types';
import { readUint32BE, sha256Bytes } from '../core/hash';

/**
 * オーナメントの画像。assets/ornaments/<id>.png（24×24）を読む。
 * まだ画像がないものは、仮の絵をコードで描く。
 */
export type Sprite = HTMLImageElement | HTMLCanvasElement;

const ASSET_BASE = `${import.meta.env.BASE_URL}2026/assets/`;
export const assetUrl = (path: string) => `${ASSET_BASE}${path}`;

const sprites = new Map<string, Sprite>();
const listeners = new Set<() => void>();
export const onSpritesChanged = (f: () => void) => listeners.add(f);

export function sprite(o: Ornament): Sprite {
  let s = sprites.get(o.id);
  if (s) return s;
  s = placeholder(o);
  sprites.set(o.id, s);
  const img = new Image();
  img.onload = () => {
    sprites.set(o.id, img);
    listeners.forEach((f) => f());
  };
  img.src = assetUrl(`ornaments/${o.id}.png`);
  return s;
}

const assets = new Map<string, HTMLImageElement | null>();

/** 背景・装飾の画像。読み込めたら画像、まだ（または失敗）なら null */
export function asset(name: string): HTMLImageElement | null {
  if (assets.has(name)) return assets.get(name)!;
  assets.set(name, null);
  const img = new Image();
  img.onload = () => {
    assets.set(name, img);
    listeners.forEach((f) => f());
  };
  img.src = assetUrl(name);
  return null;
}

const PAL = ['#d9534f', '#4a7fd4', '#e8b84a', '#c9ced6', '#d96aa7', '#8a5a3c', '#5aa86a', '#9a6ad9', '#e07b39', '#57c1c9'];

/** 仮の絵：金具付きの玉。色は ID から決める。レアは白い星、限定は金の縁 */
function placeholder(o: Ornament): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 24;
  const g = c.getContext('2d')!;
  const col = PAL[readUint32BE(sha256Bytes(o.id), 0) % PAL.length];
  const px = (x: number, y: number, w: number, hh: number, color: string) => {
    g.fillStyle = color;
    g.fillRect(x, y, w, hh);
  };
  px(10, 1, 4, 1, '#e8b84a');
  px(9, 2, 1, 2, '#e8b84a');
  px(14, 2, 1, 2, '#e8b84a');
  px(9, 4, 6, 2, '#b8862a');
  // 玉（r=8 の円）
  for (let y = 0; y < 17; y++)
    for (let x = 0; x < 17; x++) {
      const dx = x - 8,
        dy = y - 8,
        d = dx * dx + dy * dy;
      if (d <= 64) {
        const edge = d > 49;
        px(4 + x, 6 + y, 1, 1, edge ? (o.rarity === 'limited' ? '#f5d76e' : '#4a2c1e') : col);
      }
    }
  px(8, 9, 2, 2, 'rgba(255,255,255,0.85)');
  if (o.rarity === 'rare') {
    px(12, 12, 1, 5, '#fff');
    px(10, 14, 5, 1, '#fff');
  }
  if (o.rarity === 'limited') {
    px(11, 13, 3, 3, '#fff6c8');
  }
  return c;
}
