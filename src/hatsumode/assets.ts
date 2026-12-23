import { h } from '../ui/dom';

/**
 * 絵は src/hatsumode/assets/ に置くと自動で使われる。なければ仮の見た目になる。
 *   logo|shrine|shrine-fire|yume-card.webp  fire.png  mikuji-box|mikuji-shake|mikuji-folded|mikuji-paper.png
 *   sheep/pray|write|draw|sleep.png  props/<飾りのID>.png  ema/0〜7.png  kakizome/0〜7.png
 *   where/0〜19.webp  who/0〜19.png  what/0〜19.png  items/0〜39.png（番号は words.ts の並び順）
 */
const files = import.meta.glob<string>('./assets/**/*.{png,webp}', { eager: true, query: '?url', import: 'default' });
export const art = (name: string): string | undefined => files[`./assets/${name}.png`] ?? files[`./assets/${name}.webp`];

export function picture(name: string, emoji: string, size: number, alt = ''): HTMLElement {
  const src = art(name);
  return src
    ? h('img', { class: 'pix', src, alt, width: size, height: size })
    : h('span', { class: 'ph', style: `font-size:${Math.round(size * 0.72)}px;width:${size}px;height:${size}px`, role: alt ? 'img' : undefined, 'aria-label': alt || undefined, 'aria-hidden': alt ? undefined : 'true' }, emoji);
}
