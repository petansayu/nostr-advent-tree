/**
 * ゆるゆる初詣の境内、ロゴ、シェア用の画像を、サイト用の大きさにする（小物は convert-props.ts）。
 *   npx tsx scripts/convert-hatsumode.ts [元の絵のフォルダ] [出力先]
 *
 * 届いていない絵は飛ばす（画面では仮の絵のまま）。
 * 出力：src/hatsumode/assets/（画面の絵）、public/hatsumode/（シェア用の画像）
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

/** 透明の背景つきの1枚。まわりの余白を落とす */
async function single(name: string, width: number, ext: 'png' | 'webp') {
  const i = await load(name);
  const s = img(i).extract(trim(i, { left: 0, top: 0, width: i.w, height: i.h })).resize({ width });
  await (ext === 'png' ? s.png({ palette: true, compressionLevel: 9 }) : s.webp({ quality: 90 })).toFile(out(`${OUT}/${name}.${ext}`));
}
/** 境内の絵（3:2 に切りそろえる） */
const scene = (name: string) => sharp(`${RAW}/${name}.png`).resize(1200, 800, { fit: 'cover' }).webp({ quality: 88 }).toFile(out(`${OUT}/${name}.webp`));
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
add('shrine', () => scene('shrine'));
add('shrine-fire', () => scene('shrine-fire'));
add('logo', () => single('logo', 960, 'webp'));
add('ogp', ogp);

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
if (missing.length) console.log(`まだ届いていない絵（${missing.length}）：${missing.join('、')}`);
for (const f of failed) console.log(`NG  ${f}`);
if (failed.length) process.exitCode = 1;
