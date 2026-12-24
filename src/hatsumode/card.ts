import { h, toast } from '../ui/dom';
import { art } from './assets';
import type { Mikuji, Yume } from './core';
import { itemEmoji, whatEmoji, whereEmoji, whoEmoji } from './placeholder';

/**
 * 初夢とおみくじを1枚の画像にする（Nostr のアカウントがない人も、LINE や X などに送れるように）。
 */
const W = 800;
const H = 1000;
/** 絵の雰囲気に合わせた字体（2026-12-23 ぺぇさんが選んだ） */
const FONT = 'Kaisei Decol';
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
/** 使う字の分だけ、字体を読み込む。読めなければ、端末の字体で書く */
const loadFont = (text: string) => Promise.race([document.fonts.load(`700 40px "${FONT}"`, text).catch(() => []), new Promise((r) => setTimeout(r, 8000))]);

/** 文字の1ドットの大きさ */
const DOT = 2;
/** 幅に入るよう、字の大きさを下げて1行で書く。絵になじむよう、小さく書いてドットにしてから拡大する */
function line(g: CanvasRenderingContext2D, text: string, y: number, size: number, color: string, max = W - 180) {
  const c = Object.assign(document.createElement('canvas'), { width: W / DOT, height: Math.ceil((size * 2) / DOT) });
  const k = c.getContext('2d', { willReadFrequently: true })!;
  const set = (s: number) => (k.font = `700 ${s / DOT}px "${FONT}", ${SANS}`);
  set(size);
  const w = k.measureText(text).width * DOT;
  if (w > max) set(Math.floor((size * max) / w));
  k.textAlign = 'center';
  k.textBaseline = 'middle';
  k.fillText(text, c.width / 2, c.height / 2);
  const d = k.getImageData(0, 0, c.width, c.height);
  const rgb = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  // 細い線が消えないよう、うすい所も拾う
  for (let i = 0; i < d.data.length; i += 4) d.data.set([...rgb, d.data[i + 3] >= (size < 40 ? 55 : 90) ? 255 : 0], i);
  k.putImageData(d, 0, 0);
  g.imageSmoothingEnabled = false;
  g.drawImage(c, 0, Math.round(y / DOT) * DOT - c.height, W, c.height * DOT);
  g.imageSmoothingEnabled = true;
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
  const [bg, where, who, what] = await Promise.all([load(art('yume-card')), load(art(`where/${a}`)), load(art(`who/${b}`)), load(art(`what/${d}`)), loadFont(`今年の初夢${y.where}${y.who}${y.what}縁起のよさ★☆${title}`)]);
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
  line(g, '今年の初夢', 128, 36, '#5a1f24');
  const [px, py, pw, ph] = [118, 168, 564, 376];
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
  [y.where, y.who, `${y.what}夢`].forEach((t, i) => line(g, t, 594 + i * 60, 46, '#5a1f24', W - 240));
  line(g, `縁起のよさ ${'★'.repeat(y.stars)}${'☆'.repeat(5 - y.stars)}`, 776, 38, '#b3261e');
  line(g, title, 828, 28, '#5a1f24');
  return toBlob(c);
}

export async function mikujiImage(m: Mikuji, dateLabel: string, title: string): Promise<Blob> {
  const [bg, item] = await Promise.all([load(art('mikuji-paper')), load(art(`items/${m.art}`)), loadFont(`${dateLabel}${m.text}ラッキーアイテム${m.item}${title}`)]);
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
  line(g, dateLabel, 250, 36, '#c8302c');
  const lines = twoLines(m.text);
  lines.forEach((t, i) => line(g, t, 366 + (i - (lines.length - 1) / 2) * 74, 54, '#4a2c1e', W - 210));
  line(g, 'ラッキーアイテム', 500, 38, '#c8302c');
  put(g, item, itemEmoji[m.art], 300, 738, 200);
  line(g, m.item, 788, 46, '#4a2c1e');
  line(g, title, 856, 30, '#7a6852');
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
