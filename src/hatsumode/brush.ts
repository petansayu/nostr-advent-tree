import { graphemes } from '../core/text';
import { art } from './assets';
import type { KakiStyle } from './config';

/**
 * 文字を、筆の書体のドット絵にする。
 * 小さいキャンバスに筆の書体で書き、「濃いか、ないか」の2つに分けてドットにしてから、にじませずに拡大する。
 */
const FONT = '"Yuji Boku", "HGGyoshotai", "HG行書体", "Yu Mincho", "Hiragino Mincho ProN", serif';
const INK = [38, 28, 30];
/** これより薄い所は消す（0〜255）。小さいと線が消えやすいので、低めにする */
const CUT = 95;

export const SIZE: Record<KakiStyle, { w: number; h: number }> = { ema: { w: 164, h: 164 }, kakizome: { w: 96, h: 232 } };

const isEmoji = (g: string) => /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(g);
const canvas = (w: number, h: number) => Object.assign(document.createElement('canvas'), { width: w, height: h });

interface Glyph {
  g: string;
  /** まんなかの位置 */
  x: number;
  y: number;
  size: number;
  rot?: boolean;
}

/** 絵馬の上の飾りが終わる高さ（柄ごと）。ここから下に書く */
const EMA_TOP = [94, 90, 101, 104, 97, 94, 103, 103];

/** 絵馬：横書き。上の飾りの下に、入るいちばん大きい字で置く */
function layoutEma(g2: CanvasRenderingContext2D, text: string, design: number): Glyph[] {
  const top0 = EMA_TOP[design] ?? 104;
  const box = { x: 12, y: top0, w: 140, h: 159 - top0 };
  const gs = graphemes(text);
  let last: Glyph[] = [];
  for (const size of [44, 40, 36, 33, 30, 28, 26, 24, 22, 20, 18, 17, 16, 15, 14, 13, 12, 11, 10]) {
    g2.font = `${size}px ${FONT}`;
    const lh = size * 1.08;
    // 行数を決めると、それぞれの行の高さが決まり、使える幅も決まる
    for (let n = 1; n * lh <= box.h; n++) {
      const top = box.y + (box.h - n * lh) / 2;
      const lines: { g: string; w: number }[][] = [[]];
      let used = 0;
      for (const g of gs) {
        const w = Math.min(g2.measureText(g).width, box.w);
        // 行の頭に「、。」などを置かない
        if (used + w > box.w && (!/^[、。，．！？!?）」』ー…]$/.test(g) || used + w > box.w + size * 0.6)) {
          lines.push([]);
          used = 0;
        }
        if (g === ' ' && !lines[lines.length - 1].length) continue;
        lines[lines.length - 1].push({ g, w });
        used += w;
      }
      last = lines.flatMap((l, i) => {
        let x = box.x + (box.w - l.reduce((a, c) => a + c.w, 0)) / 2;
        return l.map(({ g, w }) => ({ g, x: (x += w) - w / 2, y: top + lh * (i + 0.5), size }));
      });
      // 最後の行が1文字だけになるなら、もう少し小さい字を試す
      const lonely = lines.length > 1 && lines[lines.length - 1].length === 1 && size > 11;
      if (lines.length <= n && !lonely) return last;
    }
  }
  return last;
}

/** 書き初め：縦書き。5文字までは1行、6文字からは2行（右から左） */
function layoutKakizome(text: string): Glyph[] {
  const box = { x: 16, y: 52, w: 64, h: 150 };
  const gs = graphemes(text).filter((g) => g !== ' ');
  const per = gs.length <= 5 ? gs.length : Math.ceil(gs.length / 2);
  const cols = Math.ceil(gs.length / per);
  const size = Math.floor(Math.min(cols === 1 ? 58 : 31, box.h / per));
  const step = Math.min(box.h / per, size * 1.15);
  const top = box.y + (box.h - step * per) / 2;
  return gs.map((g, i) => {
    const col = Math.floor(i / per);
    let x = box.x + box.w / 2 + ((cols - 1) / 2 - col) * (size + 1);
    let y = top + step * ((i % per) + 0.5);
    if (/^[、。，．]$/.test(g)) [x, y] = [x + size * 0.6, y - size * 0.6];
    else if (/^[ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮ]$/.test(g)) [x, y] = [x + size * 0.1, y - size * 0.1];
    return { g, x, y, size, rot: /^[ー〜～…‥－—\-~=＝（）()「」『』【】［］[\]<>＜＞:：→←]$/.test(g) };
  });
}

/** 仮の板と紙。絵（ema.png / kakizome.png）が届いたら、そちらを使う */
const CLOTH = ['#b23a34', '#2f4f8a', '#2f6b3a', '#a84a68', '#5a3f8a', '#8a5a1c', '#20264e', '#a3302c'];
function drawBase(g: CanvasRenderingContext2D, style: KakiStyle, design: number) {
  const cloth = CLOTH[design] ?? CLOTH[0];
  const { w, h } = SIZE[style];
  const rect = (c: string, x: number, y: number, rw: number, rh: number) => ((g.fillStyle = c), g.fillRect(x, y, rw, rh));
  if (style === 'ema') {
    // 五角形の板。1ドットずつ横線で塗る
    for (let y = 8; y < h; y++) {
      const half = y < 34 ? Math.round(14 + ((y - 8) / 26) * (w / 2 - 14)) : w / 2;
      const edge = y < 11 || y >= h - 3;
      rect('#7a4526', w / 2 - half, y, half * 2, 1);
      if (!edge) rect(y % 9 === 4 ? '#dba968' : '#e9bf80', w / 2 - half + 3, y, half * 2 - 6, 1);
    }
    rect('#7a4526', w / 2 - 2, 17, 4, 4);
    rect('#c8302c', w / 2 - 1, 0, 2, 19);
    for (const [x, c] of [[26, cloth], [w - 34, cloth]] as const) {
      rect(c, x + 2, 33, 4, 8);
      rect(c, x, 35, 8, 4);
      rect('#f7d35c', x + 3, 36, 2, 2);
    }
  } else {
    rect(cloth, 0, 0, w, h);
    for (let y = 2; y < h; y += 8) for (let x = (y % 16 === 2 ? 1 : 5); x < w; x += 8) rect('#d9a03a', x, y, 2, 2);
    rect('#fffaf0', 7, 9, w - 14, h - 18);
    rect('#f1e6d2', 7, 9, w - 14, 1);
    rect('#5a3420', 0, 0, w, 4);
    rect('#5a3420', 0, h - 4, w, 4);
  }
}

const images = new Map<string, Promise<HTMLImageElement | null>>();
function loadImage(src: string) {
  if (!images.has(src))
    images.set(
      src,
      new Promise((ok) => {
        const i = new Image();
        i.onload = () => ok(i);
        i.onerror = () => ok(null);
        i.src = src;
      }),
    );
  return images.get(src)!;
}

/** 書体の、この文字に使う部分だけを読み込む。読めなければ、端末の書体で書く */
async function loadFont(text: string) {
  await Promise.race([document.fonts.load('40px "Yuji Boku"', text).catch(() => []), new Promise((r) => setTimeout(r, 8000))]);
}

/** 文字は1ドットずつ、絵は scale 倍の細かさで描く */
async function draw(style: KakiStyle, text: string, design: number, scale: number): Promise<HTMLCanvasElement> {
  const src = art(`${style}/${design}`);
  const [img] = await Promise.all([src ? loadImage(src) : null, loadFont(text)]);
  const { w, h } = SIZE[style];
  const out = canvas(w * scale, h * scale);
  const g = out.getContext('2d')!;
  g.scale(scale, scale);
  g.imageSmoothingEnabled = style === 'ema';
  g.imageSmoothingQuality = 'high';
  if (img) g.drawImage(img, 0, 0, w, h);
  else drawBase(g, style, design);

  const glyphs = style === 'ema' ? layoutEma(g, text, design) : layoutKakizome(text);
  // 絵馬の小さい字は、線が欠けて読みにくいので、細かいドットで書く
  const fine = style === 'ema' && glyphs.some((t) => t.size < 22) ? (scale % 2 ? scale : 2) : 1;
  const ink = canvas(w * fine, h * fine);
  const k = ink.getContext('2d', { willReadFrequently: true })!;
  k.scale(fine, fine);
  const put = (c: CanvasRenderingContext2D, t: Glyph) => {
    c.save();
    c.translate(Math.round(t.x), Math.round(t.y));
    if (t.rot) c.rotate(Math.PI / 2);
    c.font = `${t.size}px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(t.g, 0, 0);
    c.restore();
  };
  for (const t of glyphs) if (!isEmoji(t.g)) put(k, t);
  const data = k.getImageData(0, 0, ink.width, ink.height);
  for (let i = 0; i < data.data.length; i += 4) {
    const on = data.data[i + 3] >= CUT;
    data.data.set([...INK, on ? 255 : 0], i);
  }
  k.putImageData(data, 0, 0);
  g.imageSmoothingEnabled = false;
  g.drawImage(ink, 0, 0, w, h);
  // 絵文字は色が大事なので、そのまま重ねる
  for (const t of glyphs) if (isEmoji(t.g)) put(g, { ...t, size: Math.round(t.size * 0.85) });
  return out;
}

const cache = new Map<string, Promise<string>>();
/** 並べて見せるときの細かさ。画面の細かさに合わせる（2倍か3倍） */
const VIEW = Math.min(3, Math.max(2, Math.ceil(window.devicePixelRatio || 1)));

/** 作品の画像（data URL）。scale は1ドットの大きさ */
export function kakiImage(style: KakiStyle, text: string, design: number, scale = 1): Promise<string> {
  const key = `${style}:${design}:${scale}:${text}`;
  let p = cache.get(key);
  if (!p) {
    p = draw(style, text, design, scale).then((c) => {
      // 書体が間に合わなかったら、次に開いたときに描き直す
      if (!document.fonts.check('40px "Yuji Boku"', text)) cache.delete(key);
      return c.toDataURL();
    });
    p.catch(() => cache.delete(key));
    cache.set(key, p);
    if (cache.size > 600) cache.delete(cache.keys().next().value!);
  }
  return p;
}

const viewScale = (style: KakiStyle) => (style === 'ema' ? VIEW : 1);
/** 画面で見せる画像ができるまで待つ */
export const kakiReady = (style: KakiStyle, text: string, design: number) => kakiImage(style, text, design, viewScale(style)).catch(() => {});

/** 作品の img。画像ができるまでは空の枠 */
export function kakiPicture(style: KakiStyle, text: string, design: number, scale = viewScale(style), view = 1): HTMLImageElement {
  const { w, h } = SIZE[style];
  const img = document.createElement('img');
  img.className = `kaki-img ${style}`;
  img.width = w * view;
  img.height = h * view;
  img.alt = text;
  kakiImage(style, text, design, scale).then((u) => (img.src = u), () => {});
  return img;
}
