/**
 * ゆるゆる初詣の絵（ChatGPT 製）を切り分けて、サイト用の大きさにする。
 *   npx tsx scripts/convert-hatsumode.ts [元の絵のフォルダ] [出力先]
 *
 * 届いていない絵は飛ばす（画面では仮の絵のまま）。切り分けられない絵は、理由を出して残りを続ける。
 * 出力：src/hatsumode/assets/（画面の絵）、public/hatsumode/（シェア用の画像とアイコン）
 */
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import sharp from 'sharp';

const ROOT = resolve(import.meta.dirname, '..');
const RAW = process.argv[2] ?? 'C:/dev/web/nostr-advent-tree/assets/raw/hatsumode';
const OUT = process.argv[3] ? `${process.argv[3]}/assets` : `${ROOT}/src/hatsumode/assets`;
const PUB = process.argv[3] ? `${process.argv[3]}/public` : `${ROOT}/public/hatsumode`;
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
  // 絵の下に、離れて残った細い線があれば落とす
  const empty = (y: number) => {
    for (let x = x0; x <= x1; x++) if (i.d[(y * i.w + x) * 4 + 3] >= 100) return false;
    return true;
  };
  for (let y = y1; y > y1 - 10; y--)
    if (empty(y)) {
      while (empty(y)) y--;
      y1 = y;
      break;
    }
  return { left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}

type Fit = { size: number } | { size: number; square: true } | { exact: [number, number] };
const CLEAR = { r: 0, g: 0, b: 0, alpha: 0 };

/** 2×2のシートを切り分けて保存する（左上→右上→左下→右下） */
async function sheet(name: string, ids: string[], fit: Fit) {
  const i = await load(name);
  if ((await sharp(`${RAW}/${name}.png`).stats()).isOpaque) throw new Error('背景が透明になっていません');
  const all = { left: 0, top: 0, width: i.w, height: i.h };
  const boxes = halves(i, all, 'y').flatMap((r) => halves(i, r, 'x')).map((b) => trim(i, b));
  if (boxes.some((b) => !(b.width > 8 && b.height > 8))) throw new Error('4つ並んでいません');
  await Promise.all(
    ids.map(async (id, k) => {
      const s = img(i).extract(boxes[k]);
      // 絵馬と掛け軸は、画面のドットにぴったり合わせる
      const r = 'exact' in fit ? s.resize(...fit.exact, { fit: 'fill' }) : s.resize(fit.size, fit.size, 'square' in fit ? { fit: 'contain', background: CLEAR } : { fit: 'inside' });
      await r.png({ palette: true, colours: 128, compressionLevel: 9 }).toFile(out(`${OUT}/${id}.png`));
    }),
  );
}
/** 絵馬の板（描き直したもの）。荒くならないよう、元の絵の大きさのまま使う */
async function ema(name: string, first: number) {
  const i = await load(name);
  const all = { left: 0, top: 0, width: i.w, height: i.h };
  const boxes = halves(i, all, 'y').flatMap((r) => halves(i, r, 'x')).map((b) => trim(i, b));
  if (boxes.some((b) => Math.abs(b.width / b.height - 1) > 0.02)) throw new Error('4枚の形がそろっていません');
  await Promise.all(
    boxes.map((b, k) => img(i).extract(b).resize(492, 492, { fit: 'fill' }).png({ palette: true, colours: 128, compressionLevel: 9 }).toFile(out(`${OUT}/ema/${first + k}.png`))),
  );
}
/** 透明の背景つきの1枚。まわりの余白を落とす */
async function single(name: string, width: number, ext: 'png' | 'webp') {
  const i = await load(name);
  // 四すみに残った白い余白を消す（初夢カード）
  if (name === 'yume-card')
    for (let y = 0; y < i.h; y++)
      for (let x = 0; x < i.w; x++) {
        const p = (y * i.w + x) * 4;
        if (Math.min(x, i.w - 1 - x) < 12 && Math.min(y, i.h - 1 - y) < 12 && Math.min(i.d[p], i.d[p + 1], i.d[p + 2]) > 200) i.d[p + 3] = 0;
      }
  const s = img(i).extract(trim(i, { left: 0, top: 0, width: i.w, height: i.h })).resize({ width });
  await (ext === 'png' ? s.png({ palette: true, compressionLevel: 9 }) : s.webp({ quality: 90 })).toFile(out(`${OUT}/${name}.${ext}`));
}
/** 境内の絵（3:2 に切りそろえる） */
const scene = (name: string) => sharp(`${RAW}/${name}.png`).resize(1200, 800, { fit: 'cover' }).webp({ quality: 88 }).toFile(out(`${OUT}/${name}.webp`));
/** 初夢の景色：ぴったり4等分。となりの絵が入らないよう、内側を少し切り落とす */
async function quarters(name: string, first: number) {
  const m = await sharp(`${RAW}/${name}.png`).metadata();
  const [w, h] = [m.width / 2, m.height / 2];
  const cut = Math.round(w * 0.015);
  await Promise.all(
    [0, 1, 2, 3].map((k) =>
      sharp(`${RAW}/${name}.png`)
        .extract({ left: Math.round((k % 2) * w) + cut, top: Math.round((k >> 1) * h) + cut, width: Math.floor(w) - cut * 2, height: Math.floor(h) - cut * 2 })
        .resize(576, 384, { fit: 'cover' })
        .webp({ quality: 86 })
        .toFile(out(`${OUT}/where/${first + k}.webp`)),
    ),
  );
}
/** シェア用の画像。ChatGPT の絵には文字がないので、題字（明るい空で読めるよう濃い赤にする）と日付を重ねる */
async function ogp() {
  const i = await load('logo');
  for (let p = 0; p < i.d.length; p += 4) if (i.d[p + 2] > 170) [i.d[p], i.d[p + 1], i.d[p + 2]] = [0x8e, 0x2f, 0x26];
  const title = await img(i).extract(trim(i, { left: 0, top: 0, width: i.w, height: i.h })).resize({ width: 620 }).png().toBuffer();
  const date = await pixelText('1/2〜1/15', 5, '#5c4a42');
  await sharp(`${RAW}/ogp.png`)
    .resize(1200, 800, { fit: 'cover' })
    .extract({ left: 0, top: 125, width: 1200, height: 630 })
    .composite([{ input: title, left: 56, top: 32 }, { input: date, left: 66, top: 204 }])
    .jpeg({ quality: 90, chromaSubsampling: '4:4:4' })
    .toFile(out(`${PUB}/ogp.jpg`));
}
/** 日付の文字。筆の書体は小さくすると「1」が「7」に見えるので、ドットで描いておく */
const GLYPHS: Record<string, string[]> = {
  '1': ['..##.', '.###.', '####.', '..##.', '..##.', '..##.', '..##.', '..##.', '#####'],
  '2': ['.####.', '##..##', '....##', '....##', '...##.', '..##..', '.##...', '##....', '######'],
  '5': ['######', '##....', '##....', '#####.', '....##', '....##', '....##', '##..##', '.####.'],
  '/': ['....#', '....#', '...##', '...#.', '..##.', '.##..', '.#...', '##...', '#....'],
  '〜': ['.........', '.........', '.........', '.###....#', '######..#', '#..######', '#....###.', '.........', '.........'],
};
async function pixelText(text: string, dot: number, color: string): Promise<Buffer> {
  let x = 0;
  let rects = '';
  for (const c of text) {
    const g = GLYPHS[c];
    g.forEach((row, y) => [...row].forEach((d, k) => d === '#' && (rects += `<rect x="${x + k}" y="${y}" width="1" height="1"/>`)));
    x += g[0].length + 2;
  }
  return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${x * dot}" height="${9 * dot}" viewBox="0 0 ${x} 9" shape-rendering="crispEdges" fill="${color}">${rects}</svg>`)).png().toBuffer();
}

const jobs: [string, () => Promise<unknown>][] = [];
const add = (name: string, f: () => Promise<unknown>) => jobs.push([name, f]);
/** 番号つきのシート（1枚目が 0〜3、2枚目が 4〜7…） */
const numbered = (name: string, dir: string, sheets: number, fit: Fit) => {
  for (let n = 0; n < sheets; n++) add(`${name}-${n + 1}`, () => sheet(`${name}-${n + 1}`, [0, 1, 2, 3].map((k) => `${dir}/${n * 4 + k}`), fit));
};
for (const n of [0, 1]) add(`fix-ema-${n + 1}`, () => ema(`fix-ema-${n + 1}`, n * 4));
numbered('kakizome', 'kakizome', 2, { exact: [96, 232] });
numbered('who', 'who', 5, { size: 320, square: true });
numbered('what', 'what', 5, { size: 280, square: true });
numbered('item', 'items', 10, { size: 200, square: true });
for (let n = 0; n < 5; n++) add(`where-${n + 1}`, () => quarters(`where-${n + 1}`, n * 4));
add('props-1', () => sheet('props-1', ['yatai', 'shishimai', 'nanakusa', 'mochitsuki'].map((x) => `props/${x}`), { size: 320 }));
add('props-2', () => sheet('props-2', ['oshiruko', 'yukidaruma', 'yagura', 'amazake'].map((x) => `props/${x}`), { size: 320 }));
add('sheep', async () => {
  await sheet('sheep', ['pray', 'write', 'draw', 'sleep'].map((x) => `sheep/${x}`), { size: 256, square: true });
  await sharp(`${OUT}/sheep/pray.png`).resize(180, 180).png({ palette: true }).toFile(out(`${PUB}/icon.png`));
});
add('mikuji', () => sheet('mikuji', ['mikuji-box', 'mikuji-shake', 'mikuji-folded', 'fire'], { size: 400, square: true }));
add('shrine', () => scene('shrine'));
add('shrine-fire', () => scene('shrine-fire'));
add('yume-card', () => single('yume-card', 720, 'webp'));
add('mikuji-paper', () => single('mikuji-paper', 560, 'png'));
add('logo', () => single('logo', 960, 'webp'));
add('ogp', ogp);
add('badge', async () => {
  const i = await load('badge');
  for (const [size, name] of [[768, 'badge'], [256, 'badge-256']] as const) await img(i).resize(size, size, { fit: 'contain', background: CLEAR }).png({ palette: true, colours: 256, compressionLevel: 9 }).toFile(out(`${PUB}/${name}.png`));
});

const missing: string[] = [];
const failed: string[] = [];
const run = async () => {
  for (let j = jobs.shift(); j; j = jobs.shift()) {
    const [name, f] = j;
    if (!existsSync(`${RAW}/${name}.png`)) missing.push(name);
    else await f().then(() => console.log(`OK  ${name}`), (e) => failed.push(`${name}：${e instanceof Error ? e.message : e}`));
  }
};
await Promise.all([run(), run(), run(), run()]);
// 1枚だけ描き直した絵（5円玉と七福神）。シートの分を上書きする
for (const [name, id, size] of [['fix-goen', 'items/10', 200], ['fix-shichifukujin', 'who/2', 320]] as const) {
  if (!existsSync(`${RAW}/${name}.png`)) continue;
  const i = await load(name);
  const s = img(i).extract(trim(i, { left: 0, top: 0, width: i.w, height: i.h })).resize(size, size, { fit: 'contain', background: CLEAR });
  await s.png({ palette: true, colours: 128, compressionLevel: 9 }).toFile(out(`${OUT}/${id}.png`));
  console.log(`OK  ${name}`);
}
if (missing.length) console.log(`まだ届いていない絵（${missing.length}）：${missing.join('、')}`);
for (const f of failed) console.log(`NG  ${f}`);
if (failed.length) process.exitCode = 1;
