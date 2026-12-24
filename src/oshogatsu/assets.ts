import type { Ornament } from '../config/types';
import { h } from '../ui/dom';
import { dreamEmoji } from './config';

/**
 * 絵は src/oshogatsu/assets/ に置くと自動で使われる。なければ仮の見た目（絵文字・CSS）になる。
 *   dreams/<夢のID>.png  futon/0〜7.png  props/<飾りのID>.png  peeusa/<ID>.png  sheep/stand|jump|sleep|newyear.png
 *   omikuji/box|shake|folded|paper.png  tatami.png
 *   room-night|room-dark|room-dawn|room-newyear|logo|sunrise|shoji-left|shoji-right.webp
 * 絵は scripts/convert-oshogatsu.ts で作る。
 */
const files = import.meta.glob<string>('./assets/**/*.{png,webp}', { eager: true, query: '?url', import: 'default' });
export const art = (path: string): string | undefined => files[`./assets/${path}.png`] ?? files[`./assets/${path}.webp`];

/** 絵、なければ絵文字 */
export function picture(path: string, emoji: string, size: number, alt = ''): HTMLElement {
  const src = art(path);
  return src
    ? h('img', { class: 'pix', src, alt, width: size, height: size })
    : h('span', { class: 'ph', style: `font-size:${Math.round(size * 0.72)}px;width:${size}px;height:${size}px`, role: alt ? 'img' : undefined, 'aria-label': alt || undefined, 'aria-hidden': alt ? undefined : 'true' }, emoji);
}
export const dreamPicture = (o: Ornament, size: number) => picture(`dreams/${o.id}`, dreamEmoji[o.id] ?? '💤', size, o.name);
