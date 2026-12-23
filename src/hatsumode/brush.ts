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

export const SIZE: Record<KakiStyle, { w: number; h: number }> = { ema: { w: 156, h: 160 }, kakizome: { w: 96, h: 232 } };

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

/** 絵馬の下のすみにある飾り（柄ごと）。side の側の幅 w・上端 y より下には書かない */
const EMA_CORNER: Record<number, { side: 'left' | 'right'; w: number; y: number }> = {
  2: { side: 'left', w: 54, y: 120 },
  3: { side: 'right', w: 45, y: 121 },
  6: { side: 'left', w: 42, y: 121 },
  7: { side: 'right', w: 45, y: 111 },
};

/** 絵馬：横書き。上の飾りの下に、入るいちばん大きい字で置く。下の飾りがある行は、よけて短くする */
function layoutEma(g2: CanvasRenderingContext2D, text: string, design: number): Glyph[] {
  const box = { x: 10, y: 82, w: 136, h: 72 };
  const corner = EMA_CORNER[design];
  /** この高さの行に使える左右の範囲 */
  const span = (bottom: number) => {
    const hit = corner && bottom > corner.y;
    return { x0: hit && corner.side === 'left' ? corner.w : box.x, x1: hit && corner.side === 'right' ? SIZE.ema.w - corner.w : box.x + box.w };
  };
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
      const room = () => {
        const s = span(top + lh * lines.length);
        return s.x1 - s.x0;
      };
      for (const g of gs) {
        const w = Math.min(g2.measureText(g).width, box.w);
        // 行の頭に「、。」などを置かない
        if (used + w > room() && (!/^[、。，．！？!?）」』ー…]$/.test(g) || used + w > room() + size * 0.6)) {
          lines.push([]);
          used = 0;
        }
        if (g === ' ' && !lines[lines.length - 1].length) continue;
        lines[lines.length - 1].push({ g, w });
        used += w;
      }
      last = lines.flatMap((l, i) => {
        const s = span(top + lh * (i + 1));
        let x = (s.x0 + s.x1 - l.reduce((a, c) => a + c.w, 0)) / 2;
        return l.map(({ g, w }) => ({ g, x: (x += w) - w / 2, y: top + lh * (i + 0.5), size }));
      });
      // 最後の行が1文字だけになるなら、もう少し小さい字を試す
      const lonely = lines.length > 1 && lines[lines.length - 1].length === 1 && size > 14;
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

async function draw(style: KakiStyle, text: string, design: number): Promise<HTMLCanvasElement> {
  const src = art(`${style}/${design}`);
  const [img] = await Promise.all([src ? loadImage(src) : null, loadFont(text)]);
  const { w, h } = SIZE[style];
  const out = canvas(w, h);
  const g = out.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  if (img) g.drawImage(img, 0, 0, w, h);
  else drawBase(g, style, design);

  const ink = canvas(w, h);
  const k = ink.getContext('2d', { willReadFrequently: true })!;
  const glyphs = style === 'ema' ? layoutEma(k, text, design) : layoutKakizome(text);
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
  const data = k.getImageData(0, 0, w, h);
  for (let i = 0; i < data.data.length; i += 4) {
    const on = data.data[i + 3] >= CUT;
    data.data.set([...INK, on ? 255 : 0], i);
  }
  k.putImageData(data, 0, 0);
  g.drawImage(ink, 0, 0);
  // 絵文字は色が大事なので、そのまま重ねる
  for (const t of glyphs) if (isEmoji(t.g)) put(g, { ...t, size: Math.round(t.size * 0.85) });
  return out;
}

const cache = new Map<string, Promise<string>>();
/** 作品の画像（data URL）。scale は1ドットの大きさ */
export function kakiImage(style: KakiStyle, text: string, design: number, scale = 1): Promise<string> {
  const key = `${style}:${design}:${scale}:${text}`;
  let p = cache.get(key);
  if (!p) {
    p = draw(style, text, design).then((c) => {
      // 書体が間に合わなかったら、次に開いたときに描き直す
      if (!document.fonts.check('40px "Yuji Boku"', text)) cache.delete(key);
      if (scale === 1) return c.toDataURL();
      const big = canvas(c.width * scale, c.height * scale);
      const g = big.getContext('2d')!;
      g.imageSmoothingEnabled = false;
      g.drawImage(c, 0, 0, big.width, big.height);
      return big.toDataURL();
    });
    p.catch(() => cache.delete(key));
    cache.set(key, p);
    if (cache.size > 600) cache.delete(cache.keys().next().value!);
  }
  return p;
}

/** 作品の img。画像ができるまでは空の枠 */
export function kakiPicture(style: KakiStyle, text: string, design: number, scale = 1, view = 1): HTMLImageElement {
  const { w, h } = SIZE[style];
  const img = document.createElement('img');
  img.className = `kaki-img ${style}`;
  img.width = w * view;
  img.height = h * view;
  img.alt = text;
  kakiImage(style, text, design, scale).then((u) => (img.src = u), () => {});
  return img;
}
