/**
 * おやすみ大広間の部屋、ロゴ、シェア用の画像を、サイト用の大きさにする（小物は convert-props.ts）。
 *   npx tsx scripts/convert-oshogatsu.ts [元の絵のフォルダ]
 *
 * 出力：src/oshogatsu/assets/（画面の絵）、public/oshogatsu/（シェア用の画像）
 * もとの絵はドットが大きくはっきりしているので、ドットに作り直さず、なめらかに縮小する。
 */
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import sharp from 'sharp';
import { lightRoom } from './lib/light-room';

const ROOT = resolve(import.meta.dirname, '..');
const RAW = process.argv[2] ?? 'C:/dev/web/nostr-advent-tree/assets/raw/oshogatsu';
const OUT = `${ROOT}/src/oshogatsu/assets`;
const PUB = `${ROOT}/public/oshogatsu`;
const FAINT = 40; // これより薄いドットは消し残しのもやとして捨てる（影は残す）

interface Img {
  w: number;
  h: number;
  d: Buffer;
}
interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}
const out = (p: string) => (mkdirSync(dirname(p), { recursive: true }), p);

async function load(name: string): Promise<Img> {
  const { data, info } = await sharp(`${RAW}/${name}.png`).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 3; i < data.length; i += 4) if (data[i] < FAINT) data[i] = 0;
  return { w: info.width, h: info.height, d: data };
}
const img = (i: Img) => sharp(i.d, { raw: { width: i.w, height: i.h, channels: 4 } });

function trim(i: Img, b: Box): Box {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -1, -1];
  for (let y = b.top; y < b.top + b.height; y++)
    for (let x = b.left; x < b.left + b.width; x++)
      if (i.d[(y * i.w + x) * 4 + 3] >= 100) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
  return { left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}

// 部屋：もとの絵は、消灯後（room-dark）と元日の夜明け前（room-dawn）。明かりのついた部屋は、同じ絵の色を置きかえて作る
const lit = await lightRoom(`${RAW}/room-night.png`, [821, 484, 893, 937], false);
const day = await lightRoom(`${RAW}/room-newyear.png`, [559, 480, 1137, 920], true);
const room = (src: string | Buffer, to: string) => sharp(src).resize(1200).webp({ quality: 90 }).toFile(out(`${OUT}/${to}.webp`));
const part = (src: string | Buffer, to: string, width: number, [x0, y0, x1, y1]: number[]) =>
  sharp(src).extract({ left: x0, top: y0, width: x1 - x0, height: y1 - y0 }).resize(width).webp({ quality: 90 }).toFile(out(`${OUT}/${to}.webp`));
await Promise.all([
  room(lit, 'room-night'),
  room(`${RAW}/room-night.png`, 'room-dark'),
  room(day, 'room-newyear'),
  room(`${RAW}/room-newyear.png`, 'room-dawn'),
  // 1/1 に初めて開いたときの演出：窓の景色と、その上で開く障子（左右）
  part(`${RAW}/room-newyear.png`, 'sunrise', 800, [559, 480, 1137, 920]),
  part(lit, 'shoji-left', 320, [502, 476, 820, 938]),
  part(lit, 'shoji-right', 320, [893, 476, 1211, 938]),
]);
const logo = await load('logo');
await img(logo).extract(trim(logo, { left: 0, top: 0, width: logo.w, height: logo.h })).resize(960).webp({ quality: 90 }).toFile(`${OUT}/logo.webp`);
// シェア用の画像（1200×630）。ChatGPT の絵には文字がないので、右上の暗い壁にロゴを重ねる
const title = await img(logo).extract(trim(logo, { left: 0, top: 0, width: logo.w, height: logo.h })).resize({ height: 268 }).png().toBuffer({ resolveWithObject: true });
await sharp(`${RAW}/ogp.png`)
  .resize(1200, 800)
  .extract({ left: 0, top: 125, width: 1200, height: 630 })
  .composite([{ input: title.data, left: 1160 - title.info.width, top: 56 }])
  .jpeg({ quality: 90, chromaSubsampling: '4:4:4' })
  .toFile(out(`${PUB}/ogp.jpg`));
