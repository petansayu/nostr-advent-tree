/**
 * 消灯後の大広間の絵（1536×1024）から、明かりのついた部屋の絵を作る。形はそのままで、色だけを置きかえる。
 * 柱や棚の位置は、room-night.png と room-newyear.png で共通。絵を描き直したら、位置も直すこと。
 */
import sharp from 'sharp';

type Rgb = readonly [number, number, number];
type Rect = readonly [x0: number, y0: number, x1: number, y1: number];
const [W, H] = [1536, 1024];

/** 木の部分（天井の梁をのぞく） */
const WOOD: Rect[] = [
  [0, 111, W, 145], [366, 145, 398, 958], [1218, 145, 1255, 958], [0, 403, 366, 441], [398, 434, W, 472],
  [12, 441, 45, 958], [45, 441, 366, 454], [45, 882, 366, 958], [0, 938, W, 958], [474, 472, 500, 938], [1514, 472, W, 958], [1255, 682, 1514, 697],
];
const LANTERN: Rect = [391, 808, 476, 958];
const SHOJI: Rect = [494, 472, 1218, 938];
const PANEL: Rect = [398, 472, 474, 808];
const ALCOVE: Rect = [45, 454, 366, 882];
const SHELF: Rect = [1255, 472, 1514, 938];

const inside = (r: Rect, x: number, y: number) => x >= r[0] && y >= r[1] && x < r[2] && y < r[3];
const C = {
  ceiling: [138, 92, 62], beam: [104, 67, 48], shade: [190, 146, 94], wall: [232, 201, 148], wallDim: [221, 187, 132], sunny: [252, 226, 168],
  wood: [122, 78, 54], paper: [252, 240, 210],
  tatami: [142, 160, 102], tatamiSeam: [104, 122, 76], tatamiSunny: [196, 200, 128], glass: [240, 232, 212],
} satisfies Record<string, Rgb>;

/** view は窓の外の景色（色を変えない所）。sun は朝日がさしこむ絵かどうか */
export async function lightRoom(file: string, view: Rect, sun: boolean): Promise<Buffer> {
  const meta = await sharp(file).metadata();
  if (meta.width !== W || meta.height !== H) throw new Error(`${file} の大きさが ${W}×${H} ではありません`);
  const src = await sharp(file).removeAlpha().raw().toBuffer();
  // うすいムラを消してから、色を決める
  const d = await sharp(file).removeAlpha().median(3).raw().toBuffer();
  const color = (x: number, y: number, r: number, g: number, b: number): Rgb | null => {
    const l = 0.3 * r + 0.59 * g + 0.11 * b;
    if (inside(view, x, y)) return null;
    if (y >= 958) return y < 967 || l < (sun ? 50 : 44) ? C.tatamiSeam : sun && l > 110 ? C.tatamiSunny : C.tatami;
    if (inside(LANTERN, x, y)) return y > 936 ? C.wood : x >= 400 && x < 468 && y > 820 && l > 135 ? (sun ? C.glass : null) : C.beam;
    if (y < 111) return l > 42 ? C.beam : C.ceiling;
    if (inside(PANEL, x, y)) return l > 105 ? C.sunny : l > 72 ? C.wall : C.wallDim;
    if (WOOD.some((k) => inside(k, x, y))) return C.wood;
    if (inside(SHOJI, x, y)) return y < 925 && (l > 150 || (l > 112 && b > r - 12)) ? C.paper : C.wood;
    if (inside(ALCOVE, x, y)) {
      if (y < 505 && r > b) return C.wood;
      if (x < 90 || y < 540) return C.wallDim;
      return sun && r > b ? C.sunny : C.wall;
    }
    if (inside(SHELF, x, y)) return l < 31 ? C.shade : C.wallDim;
    return y < 169 ? C.shade : x >= 1255 ? C.wallDim : C.wall;
  };
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 3;
      const c = color(x, y, d[p], d[p + 1], d[p + 2]);
      [d[p], d[p + 1], d[p + 2]] = c ?? [src[p], src[p + 1], src[p + 2]];
    }
  return sharp(d, { raw: { width: W, height: H, channels: 3 } }).png().toBuffer();
}
