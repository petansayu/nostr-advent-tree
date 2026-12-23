import { h, toast } from '../ui/dom';
import { art } from './assets';
import type { Mikuji, Yume } from './core';
import { itemEmoji, whatEmoji, whereEmoji, whoEmoji } from './placeholder';

/**
 * 初夢とおみくじを1枚の画像にする（Nostr のアカウントがない人も、LINE や X などに送れるように）。
 */
const W = 800;
const H = 1000;
const SANS = '"Hiragino Maru Gothic ProN", "Hiragino Sans", "Yu Gothic UI", "Meiryo", sans-serif';

const load = (src: string | undefined) =>
  new Promise<HTMLImageElement | null>((ok) => {
    if (!src) return ok(null);
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => ok(null);
    i.src = src;
  });

/** 枠の中に、形を変えずに置く。絵がなければ絵文字 */
function put(g: CanvasRenderingContext2D, img: HTMLImageElement | null, emoji: string, x: number, bottom: number, size: number) {
  if (img) {
    const k = Math.min(size / img.width, size / img.height);
    return g.drawImage(img, x + (size - img.width * k) / 2, bottom - img.height * k, img.width * k, img.height * k);
  }
  g.font = `${size * 0.8}px ${SANS}`;
  g.textAlign = 'center';
  g.textBaseline = 'bottom';
  g.fillText(emoji, x + size / 2, bottom);
}
/** 幅に入るよう、字の大きさを下げて1行で書く */
function line(g: CanvasRenderingContext2D, text: string, y: number, size: number, color: string, bold = true, max = W - 180) {
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = color;
  const set = (s: number) => (g.font = `${bold ? 'bold ' : ''}${s}px ${SANS}`);
  set(size);
  const w = g.measureText(text).width;
  if (w > max) set(Math.floor((size * max) / w));
  g.fillText(text, W / 2, y);
}
/** 長い一言は、「、」や「。」のうしろか、まんなかで2行に分ける */
export function twoLines(text: string): string[] {
  if (text.length <= 13) return [text];
  const mid = text.length / 2;
  const cuts = [...text].flatMap((c, i) => (/[、。」]/.test(c) && i + 1 < text.length ? [i + 1] : []));
  const near = cuts.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid))[0];
  const at = near && Math.abs(near - mid) <= text.length * 0.3 ? near : Math.ceil(mid);
  return [text.slice(0, at), text.slice(at)];
}

function start(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = Object.assign(document.createElement('canvas'), { width: W, height: H });
  return [c, c.getContext('2d')!];
}
const toBlob = (c: HTMLCanvasElement) => new Promise<Blob>((ok, ng) => c.toBlob((b) => (b ? ok(b) : ng(new Error('画像を作れませんでした'))), 'image/png'));

export async function yumeImage(y: Yume, title: string): Promise<Blob> {
  const [a, b, d] = y.art;
  const [bg, where, who, what] = await Promise.all([load(art('yume-card')), load(art(`where/${a}`)), load(art(`who/${b}`)), load(art(`what/${d}`))]);
  const [c, g] = start();
  if (bg) g.drawImage(bg, 0, 0, W, H);
  else {
    const grad = g.createLinearGradient(0, 0, W, H);
    [['#fbe9ae', 0], ['#e8b84a', 0.45], ['#fff3c4', 0.55], ['#dca63a', 1]].forEach(([col, at]) => grad.addColorStop(at as number, col as string));
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
    g.strokeStyle = '#a8741a';
    g.lineWidth = 12;
    g.strokeRect(20, 20, W - 40, H - 40);
  }
  line(g, '今年の初夢', 182, 32, '#5a1f24', false);
  const [px, py, pw, ph] = [118, 208, 564, 376];
  g.save();
  g.beginPath();
  g.rect(px, py, pw, ph);
  g.clip();
  if (where) g.drawImage(where, px, py, pw, ph);
  else {
    g.fillStyle = `hsl(${a * 18}, 52%, 60%)`;
    g.fillRect(px, py, pw, ph);
    g.globalAlpha = 0.55;
    put(g, null, whereEmoji[a], px + 190, py + 250, 220);
    g.globalAlpha = 1;
  }
  put(g, who, whoEmoji[b], px + 40, py + ph - 18, 226);
  put(g, what, whatEmoji[d], px + 333, py + ph - 18, 192);
  g.restore();
  g.strokeStyle = '#a8741a';
  g.lineWidth = 6;
  g.strokeRect(px, py, pw, ph);
  [y.where, y.who, `${y.what}夢`].forEach((t, i) => line(g, t, 634 + i * 60, 43, '#5a1f24'));
  line(g, `縁起のよさ ${'★'.repeat(y.stars)}${'☆'.repeat(5 - y.stars)}`, 814, 34, '#b3261e');
  line(g, title, 855, 24, '#5a1f24', false);
  return toBlob(c);
}

export async function mikujiImage(m: Mikuji, dateLabel: string, title: string): Promise<Blob> {
  const [bg, item] = await Promise.all([load(art('mikuji-paper')), load(art(`items/${m.art}`))]);
  const [c, g] = start();
  // 紙のまわりが透明な絵でも、送り先で黒くならないように塗っておく
  g.fillStyle = '#a8322f';
  g.fillRect(0, 0, W, H);
  if (bg) g.drawImage(bg, 25, 0, W - 50, H);
  else {
    g.fillStyle = '#fffdf5';
    g.fillRect(40, 40, W - 80, H - 80);
    g.strokeStyle = '#c8473f';
    g.lineWidth = 6;
    g.strokeRect(62, 62, W - 124, H - 124);
  }
  line(g, dateLabel, 218, 32, '#c8473f', false);
  const lines = twoLines(m.text);
  lines.forEach((t, i) => line(g, t, 345 + (i - (lines.length - 1) / 2) * 74, 52, '#4a2c1e', true, W - 230));
  line(g, 'ラッキーアイテム', 484, 30, '#c8473f', false);
  put(g, item, itemEmoji[m.art], 300, 725, 200);
  line(g, m.item, 775, 42, '#4a2c1e');
  line(g, title, 845, 26, '#8a7a66', false);
  return toBlob(c);
}

/** data URL を Blob にする（fetch は、公開ページの connect-src で止められるので使わない） */
export const dataUrlBlob = (u: string) => new Blob([Uint8Array.from(atob(u.slice(u.indexOf(',') + 1)), (c) => c.charCodeAt(0))], { type: 'image/png' });

/** 画像を送る・保存するボタン。押してすぐ送れるよう、画像は先に作っておく（あとから作ると iPhone で断られる） */
export function shareButton(make: () => Promise<Blob>, fileName: string, text: string, primary: boolean): HTMLElement {
  const btn = h('button', { class: `btn big ${primary ? 'primary' : ''}`, disabled: true }, '画像で送る・保存する');
  let file: File | null = null;
  make().then(
    (b) => {
      file = new File([b], fileName, { type: 'image/png' });
      btn.disabled = false;
    },
    () => (btn.textContent = '画像を作れませんでした'),
  );
  const save = (f: File) => {
    const url = URL.createObjectURL(f);
    h('a', { href: url, download: f.name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    toast('画像を保存しました');
  };
  btn.addEventListener('click', async () => {
    if (!file) return;
    // スマホは共有の画面（LINE や X など）、パソコンは保存
    const touch = matchMedia('(pointer: coarse)').matches;
    if (!touch || !navigator.canShare?.({ files: [file] })) return save(file);
    try {
      await navigator.share({ files: [file], text });
    } catch (e) {
      if (!(e instanceof Error && e.name === 'AbortError')) save(file);
    }
  });
  return btn;
}
