/**
 * おやすみ大広間の絵（ChatGPT 製）を切り分けて、サイト用の大きさにする。
 *   npx tsx scripts/convert-oshogatsu.ts [元の絵のフォルダ]
 *
 * 出力：src/oshogatsu/assets/（画面の絵）、public/oshogatsu/（シェア用の画像とアイコン）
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
const solid = (i: Img, x: number, y: number) => i.d[(y * i.w + x) * 4 + 3] > 0;

/** まん中あたり（35〜65%）で、いちばん広いすき間の中央。すき間がなければエラー */
function cut(i: Img, b: Box, axis: 'x' | 'y'): number {
  const [len, across] = axis === 'x' ? [b.width, b.height] : [b.height, b.width];
  let best = { at: -1, n: 0 };
  for (let p = Math.floor(len * 0.35), run = 0; p < len * 0.65; p++) {
    let n = 0;
    for (let q = 0; q < across; q++) if (axis === 'x' ? solid(i, b.left + p, b.top + q) : solid(i, b.left + q, b.top + p)) n++;
    run = n <= 2 ? run + 1 : 0;
    if (run > best.n) best = { at: p - (run >> 1), n: run };
  }
  if (best.n < 4) throw new Error('切り分けるすき間が見つかりません');
  return best.at;
}
const halves = (i: Img, b: Box, axis: 'x' | 'y'): Box[] => {
  const c = cut(i, b, axis);
  return axis === 'x' ? [{ ...b, width: c }, { ...b, left: b.left + c, width: b.width - c }] : [{ ...b, height: c }, { ...b, top: b.top + c, height: b.height - c }];
};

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

/** シートを切り分けて保存する。square なら正方形の中央に、そうでなければ余白なしで */
async function sheet(name: string, ids: string[], size: number, square: boolean) {
  const i = await load(name);
  const all = { left: 0, top: 0, width: i.w, height: i.h };
  const boxes = (ids.length === 2 ? [all] : halves(i, all, 'y')).flatMap((r) => halves(i, r, 'x')).map((b) => trim(i, b));
  await Promise.all(
    ids.map(async (id, k) => {
      const s = img(i).extract(boxes[k]);
      const r = square ? s.resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }) : s.resize(size, size, { fit: 'inside' });
      await r.png({ palette: true, colours: 128, compressionLevel: 9 }).toFile(out(`${OUT}/${id}.png`));
    }),
  );
  console.log(name, boxes.map((b) => `${b.width}x${b.height}`).join(' '));
}
const dreams = (n: string, ids: string[]) => sheet(n, ids.map((x) => `dreams/${x}`), 256, true);
const props = (n: string, ids: string[]) => sheet(n, ids.map((x) => `props/${x}`), 320, false);

await Promise.all([
  dreams('dream-normal-1', ['omochi', 'mikan', 'daruma', 'koma']),
  dreams('dream-normal-2', ['hagoita', 'temari', 'tako', 'otoshidama']),
  dreams('dream-normal-3', ['dango', 'yutanpo', 'pillow', 'shooting-star']),
  dreams('dream-rare-1', ['fuji', 'hawk', 'eggplant', 'takarabune']),
  dreams('dream-rare-2', ['maneki-neko', 'purple-ostrich', 'golden-sheep', 'moon-rabbit']),
  dreams('dream-limited-1', ['santa-lost', 'broom-rabbit', 'giant-mochi', 'mikan-mountain']),
  dreams('dream-limited-2', ['datemaki-futon', 'golden-bell']),
  props('props-1', ['box', 'cleaning', 'kagamimochi', 'kadomatsu']),
  props('props-2', ['kotatsu', 'jubako', 'soba', 'bell']),
  props('props-3', ['byobu', 'shishimai', 'shimekazari', 'bonsai']),
  sheet('futon-1', [0, 1, 2, 3].map((n) => `futon/${n}`), 320, false),
  sheet('futon-2', [4, 5, 6, 7].map((n) => `futon/${n}`), 320, false),
  sheet('sheep', ['stand', 'jump', 'sleep', 'newyear'].map((x) => `sheep/${x}`), 256, true),
  sheet('omikuji', ['box', 'shake', 'folded'].map((x) => `omikuji/${x}`).concat('omikuji/paper'), 480, false),
]);
// ぺぇうさ（48×48 のドット絵）。余白を切り、ほかの飾りと同じくなめらかに縮めても崩れないよう、4倍にしておく
await Promise.all(
  ['futon', 'shoji', 'kadomatsu', 'mikan', 'kotatsu', 'omikuji'].map(async (id) => {
    const i = await load(`peeusa/peeusa-${id}`);
    const b = trim(i, { left: 0, top: 0, width: i.w, height: i.h });
    await img(i).extract(b).resize(b.width * 4, b.height * 4, { kernel: 'nearest' }).png({ palette: true, compressionLevel: 9 }).toFile(out(`${OUT}/peeusa/${id}.png`));
  }),
);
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
await sharp(`${RAW}/tatami.png`).png({ palette: true }).toFile(out(`${OUT}/tatami.png`));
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
await sharp(`${OUT}/sheep/sleep.png`).resize(180, 180).png({ palette: true }).toFile(`${PUB}/icon.png`);
// 参加記念バッジ
const badge = await load('badge');
for (const [size, name] of [[1024, 'badge'], [256, 'badge-256']] as const) await img(badge).resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png({ compressionLevel: 9 }).toFile(`${PUB}/${name}.png`);
