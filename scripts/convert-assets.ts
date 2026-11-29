/**
 * assets/raw/ の ChatGPT 製のドット絵風画像を、ゲームで使うドット絵に変換する。
 *
 *   npx tsx scripts/convert-assets.ts [--method=nearest|area]
 *
 *   nearest（初期値）: 「イラスト一覧とプロンプト集」の指定どおり、ニアレストネイバーで縮小
 *   area           : マスの色を平均してから縮小（くっきりした線が残りやすい）
 *
 * 出力:
 *   public/2026/assets/ornaments/<ID>.png   オーナメント（24×24、共通パレット）
 *   public/2026/assets/*.png                背景・装飾・UI
 *   public/2026/assets/tree/day-XX.png      ツリー本体（assets/raw/growth/ からコピー）
 *   assets/preview/index.html               確認用ページ（nearest / area / 既存の24×24 を並べる）
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import sharp from 'sharp';
import config from '../src/config/2026';

const ROOT = resolve(import.meta.dirname, '..');
const RAW = `${ROOT}/assets/raw`;
const OUT = `${ROOT}/public/2026/assets`;
const PREVIEW = `${ROOT}/assets/preview`;

type Method = 'nearest' | 'area';
const methodArg = process.argv.find((a) => a.startsWith('--method='))?.split('=')[1];
const METHOD: Method = methodArg === 'area' ? 'area' : 'nearest';

// ------------------------------------------------------------ 画像の基本操作

interface Img {
  w: number;
  h: number;
  d: Uint8ClampedArray; // RGBA
}

async function load(path: string): Promise<Img> {
  const { data, info } = await sharp(path).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { w: info.width, h: info.height, d: new Uint8ClampedArray(data) };
}

async function save(img: Img, path: string) {
  await sharp(Buffer.from(img.d), { raw: { width: img.w, height: img.h, channels: 4 } })
    .png({ compressionLevel: 9 })
    .toFile(path);
}

const A = (img: Img, x: number, y: number) => img.d[(y * img.w + x) * 4 + 3];

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 不透明な部分を囲む箱 */
function bbox(img: Img, box: Box = { x: 0, y: 0, w: img.w, h: img.h }, thr = 128): Box {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -1,
    y1 = -1;
  for (let y = box.y; y < box.y + box.h; y++)
    for (let x = box.x; x < box.x + box.w; x++)
      if (A(img, x, y) >= thr) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) throw new Error('空の画像');
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

function crop(img: Img, b: Box): Img {
  const d = new Uint8ClampedArray(b.w * b.h * 4);
  for (let y = 0; y < b.h; y++) d.set(img.d.subarray(((b.y + y) * img.w + b.x) * 4, ((b.y + y) * img.w + b.x + b.w) * 4), y * b.w * 4);
  return { w: b.w, h: b.h, d };
}

/**
 * 透明なすき間で n 個に切り分ける（axis='x' は横に並んだもの）。
 * 一番広いすき間から順に n-1 個を選ぶので、キラキラなどの小さな点があっても大丈夫。
 */
function splitByGaps(img: Img, box: Box, axis: 'x' | 'y', n: number): Box[] {
  if (n === 1) return [box];
  const len = axis === 'x' ? box.w : box.h;
  const across = axis === 'x' ? box.h : box.w;
  const occ = new Array(len).fill(0);
  for (let i = 0; i < len; i++)
    for (let j = 0; j < across; j++) {
      const x = axis === 'x' ? box.x + i : box.x + j;
      const y = axis === 'x' ? box.y + j : box.y + i;
      if (A(img, x, y) >= 128) occ[i]++;
    }
  const limit = Math.max(1, across * 0.004); // ほぼ空の列
  const gaps: { start: number; len: number }[] = [];
  for (let i = 0; i < len; ) {
    if (occ[i] <= limit) {
      let j = i;
      while (j < len && occ[j] <= limit) j++;
      if (i > 0 && j < len) gaps.push({ start: i, len: j - i });
      i = j;
    } else i++;
  }
  const chosen = gaps
    .sort((a, b) => b.len - a.len)
    .slice(0, n - 1)
    .sort((a, b) => a.start - b.start);
  if (chosen.length < n - 1) throw new Error(`${n}個に切り分けられません（すき間が足りない）`);
  const cuts = [0, ...chosen.map((g) => g.start + Math.floor(g.len / 2)), len];
  return cuts.slice(0, -1).map((c, k) =>
    axis === 'x' ? { x: box.x + c, y: box.y, w: cuts[k + 1] - c, h: box.h } : { x: box.x, y: box.y + c, w: box.w, h: cuts[k + 1] - c },
  );
}

/** 2×2 に並んだものを、左上→右上→左下→右下の順に */
function split2x2(img: Img): Box[] {
  const all = bbox(img);
  const rows = splitByGaps(img, all, 'y', 2);
  return rows.flatMap((r) => splitByGaps(img, bbox(img, r), 'x', 2));
}

function splitRow(img: Img, n: number): Box[] {
  return splitByGaps(img, bbox(img), 'x', n);
}

/**
 * 縮小。半透明のドットは「完全に透明」か「完全に不透明」にそろえる。
 * opaque=true の画像（夜空など）は透明を扱わない。
 */
function shrink(img: Img, ow: number, oh: number, method: Method, opaque = false): Img {
  const d = new Uint8ClampedArray(ow * oh * 4);
  const sx = img.w / ow,
    sy = img.h / oh;
  for (let y = 0; y < oh; y++)
    for (let x = 0; x < ow; x++) {
      const o = (y * ow + x) * 4;
      if (method === 'nearest') {
        const ix = Math.min(img.w - 1, Math.floor((x + 0.5) * sx));
        const iy = Math.min(img.h - 1, Math.floor((y + 0.5) * sy));
        const i = (iy * img.w + ix) * 4;
        d[o] = img.d[i];
        d[o + 1] = img.d[i + 1];
        d[o + 2] = img.d[i + 2];
        d[o + 3] = img.d[i + 3];
      } else {
        // マスの中の不透明なドットの色を平均（不透明度で重み付け）
        const x0 = Math.floor(x * sx),
          x1 = Math.max(x0 + 1, Math.floor((x + 1) * sx));
        const y0 = Math.floor(y * sy),
          y1 = Math.max(y0 + 1, Math.floor((y + 1) * sy));
        let r = 0,
          g = 0,
          b = 0,
          a = 0,
          n = 0;
        for (let yy = y0; yy < y1; yy++)
          for (let xx = x0; xx < x1; xx++) {
            const i = (yy * img.w + xx) * 4;
            const al = img.d[i + 3] / 255;
            r += img.d[i] * al;
            g += img.d[i + 1] * al;
            b += img.d[i + 2] * al;
            a += al;
            n++;
          }
        d[o] = a ? r / a : 0;
        d[o + 1] = a ? g / a : 0;
        d[o + 2] = a ? b / a : 0;
        d[o + 3] = (a / n) * 255;
      }
      d[o + 3] = opaque ? 255 : d[o + 3] >= 128 ? 255 : 0;
    }
  return { w: ow, h: oh, d };
}

/** 箱の中身を切り抜き、縦横比を保って tw×th に収める（align: 上寄せ / 真ん中） */
function fit(img: Img, b: Box, tw: number, th: number, method: Method, align: 'top' | 'center' | 'bottom' = 'center'): Img {
  const src = crop(img, bbox(img, b));
  const s = Math.min(tw / src.w, th / src.h);
  const ow = Math.max(1, Math.round(src.w * s)),
    oh = Math.max(1, Math.round(src.h * s));
  const small = shrink(src, ow, oh, method);
  const out: Img = { w: tw, h: th, d: new Uint8ClampedArray(tw * th * 4) };
  const ox = Math.floor((tw - ow) / 2);
  const oy = align === 'top' ? 0 : align === 'bottom' ? th - oh : Math.floor((th - oh) / 2);
  for (let y = 0; y < oh; y++) out.d.set(small.d.subarray(y * ow * 4, (y + 1) * ow * 4), ((oy + y) * tw + ox) * 4);
  return out;
}

// ------------------------------------------------------------ 共通パレット（メディアンカット）

type RGB = [number, number, number];

function medianCut(colors: RGB[], k: number): RGB[] {
  let boxes: RGB[][] = [colors];
  while (boxes.length < k) {
    let bi = -1,
      bestRange = -1,
      bestCh = 0;
    boxes.forEach((bx, i) => {
      if (bx.length < 2) return;
      for (let c = 0; c < 3; c++) {
        let lo = 255,
          hi = 0;
        for (const p of bx) {
          if (p[c] < lo) lo = p[c];
          if (p[c] > hi) hi = p[c];
        }
        if (hi - lo > bestRange) {
          bestRange = hi - lo;
          bi = i;
          bestCh = c;
        }
      }
    });
    if (bi < 0 || bestRange <= 0) break;
    const bx = boxes[bi].sort((a, b) => a[bestCh] - b[bestCh]);
    const mid = bx.length >> 1;
    boxes.splice(bi, 1, bx.slice(0, mid), bx.slice(mid));
  }
  return boxes.map((bx) => {
    const s = bx.reduce((a, p) => [a[0] + p[0], a[1] + p[1], a[2] + p[2]], [0, 0, 0]);
    return [Math.round(s[0] / bx.length), Math.round(s[1] / bx.length), Math.round(s[2] / bx.length)] as RGB;
  });
}

function buildPalette(imgs: Img[], k: number): RGB[] {
  const colors: RGB[] = [];
  for (const img of imgs) for (let i = 0; i < img.d.length; i += 4) if (img.d[i + 3]) colors.push([img.d[i], img.d[i + 1], img.d[i + 2]]);
  return medianCut(colors, k);
}

function applyPalette(img: Img, pal: RGB[]) {
  for (let i = 0; i < img.d.length; i += 4) {
    if (!img.d[i + 3]) {
      img.d[i] = img.d[i + 1] = img.d[i + 2] = 0;
      continue;
    }
    let best = 0,
      bd = Infinity;
    for (let k = 0; k < pal.length; k++) {
      const dr = img.d[i] - pal[k][0],
        dg = img.d[i + 1] - pal[k][1],
        db = img.d[i + 2] - pal[k][2];
      const dd = 2 * dr * dr + 4 * dg * dg + 3 * db * db; // 見た目の差に近づける重み
      if (dd < bd) {
        bd = dd;
        best = k;
      }
    }
    [img.d[i], img.d[i + 1], img.d[i + 2]] = pal[best];
  }
}

// ------------------------------------------------------------ 変換の内容

const ORN = 24;
const PALETTE_SIZE = 32;

/** オーナメントのシートと ID の対応（左上→右上→左下→右下） */
function ornamentSheets(): { file: string; ids: string[] }[] {
  const L = config.limiteds.map((o) => o.id);
  return [
    { file: 'normal-1.png', ids: config.normals.slice(0, 4).map((o) => o.id) },
    { file: 'normal-2.png', ids: config.normals.slice(4, 8).map((o) => o.id) },
    { file: 'rare.png', ids: config.rares.map((o) => o.id) },
    ...['A', 'B', 'C', 'D', 'E', 'F'].map((s, i) => ({ file: `limited-${s}.png`, ids: L.slice(i * 4, i * 4 + 4) })),
    { file: 'limited-G.png', ids: [L[24]] },
  ];
}

async function convertOrnaments(method: Method): Promise<Map<string, Img>> {
  const out = new Map<string, Img>();
  for (const sheet of ornamentSheets()) {
    const path = `${RAW}/${sheet.file}`;
    if (!existsSync(path)) {
      console.log(`  （${sheet.file} がないので飛ばします）`);
      continue;
    }
    const img = await load(path);
    const boxes = sheet.ids.length === 1 ? [bbox(img)] : split2x2(img);
    sheet.ids.forEach((id, k) => out.set(id, fit(img, boxes[k], ORN, ORN, method, 'top')));
  }
  const pal = buildPalette([...out.values()], PALETTE_SIZE);
  for (const img of out.values()) applyPalette(img, pal);
  return out;
}

interface Single {
  file: string;
  /** 出力ファイル名（横に並んだものは複数） */
  names: string[];
  w: number;
  h: number;
  opaque?: boolean;
  align?: 'top' | 'center' | 'bottom';
}

/** 背景・装飾・UI。大きさはドットの数（画面では整数倍に拡大して表示） */
const SINGLES: Single[] = [
  { file: 'bg-1.png', names: ['sky.png'], w: 240, h: 360, opaque: true },
  { file: 'bg-2.png', names: ['ground.png'], w: 384, h: 256, align: 'bottom' },
  { file: 'bg-3.png', names: ['aurora.png'], w: 384, h: 256 },
  { file: 'tree-1.png', names: ['trunk-pot.png'], w: 72, h: 72, align: 'bottom' },
  { file: 'tree-2.png', names: ['star-off.png', 'star-on.png'], w: 32, h: 32 },
  { file: 'tree-3.png', names: ['bulb-red.png', 'bulb-yellow.png', 'bulb-blue.png', 'bulb-green.png'], w: 10, h: 10 },
  { file: 'tree-4.png', names: ['presents.png'], w: 48, h: 32, align: 'bottom' },
  { file: 'tree-5.png', names: ['snowman.png'], w: 32, h: 40, align: 'bottom' },
  { file: 'ui-1.png', names: ['logo.png'], w: 300, h: 100 },
  { file: 'ui-2.png', names: ['gacha.png'], w: 100, h: 100, align: 'bottom' },
  { file: 'ui-3.png', names: ['capsule-normal.png', 'capsule-rare.png', 'capsule-limited.png'], w: 16, h: 16 },
];

async function convertSingles(method: Method): Promise<string[]> {
  const written: string[] = [];
  for (const s of SINGLES) {
    const path = `${RAW}/${s.file}`;
    if (!existsSync(path)) {
      console.log(`  （${s.file} がないので飛ばします）`);
      continue;
    }
    const img = await load(path);
    if (s.opaque) {
      await save(shrink(img, s.w, s.h, method, true), `${OUT}/${s.names[0]}`);
      written.push(s.names[0]);
      continue;
    }
    const boxes = s.names.length === 1 ? [bbox(img)] : splitRow(img, s.names.length);
    for (let k = 0; k < s.names.length; k++) {
      await save(fit(img, boxes[k], s.w, s.h, method, s.align ?? 'center'), `${OUT}/${s.names[k]}`);
      written.push(s.names[k]);
    }
  }
  // シェア用の画像（OGP）はドット化せず、きれいに縮小するだけ
  if (existsSync(`${RAW}/ui-4.png`)) {
    await sharp(`${RAW}/ui-4.png`).resize(1200, 800, { fit: 'cover' }).png({ compressionLevel: 9, palette: true, quality: 90 }).toFile(`${OUT}/ogp.png`);
    written.push('ogp.png');
  }
  // ツリー本体（Growth の25枚。すでにドット絵なのでそのままコピー）
  const growth = `${RAW}/growth`;
  if (existsSync(growth)) {
    mkdirSync(`${OUT}/tree`, { recursive: true });
    for (const f of readdirSync(growth).filter((f) => /^day-\d{2}\.png$/.test(f))) {
      copyFileSync(`${growth}/${f}`, `${OUT}/tree/${f}`);
      written.push(`tree/${f}`);
    }
  }
  // ファビコン（光る星）
  if (existsSync(`${OUT}/star-on.png`)) {
    await sharp(`${OUT}/star-on.png`).resize(64, 64, { kernel: 'nearest' }).png().toFile(`${OUT}/favicon.png`);
    written.push('favicon.png');
  }
  return written;
}

// ------------------------------------------------------------ 確認用ページ

async function writePreview(byMethod: Record<Method, Map<string, Img>>, singles: string[]) {
  mkdirSync(`${PREVIEW}/nearest`, { recursive: true });
  mkdirSync(`${PREVIEW}/area`, { recursive: true });
  for (const m of ['nearest', 'area'] as Method[]) for (const [id, img] of byMethod[m]) await save(img, `${PREVIEW}/${m}/${id}.png`);
  const premade = existsSync(`${ROOT}/assets/premade`) ? new Set(readdirSync(`${ROOT}/assets/premade`)) : new Set<string>();
  const all = [...config.normals, ...config.rares, ...config.limiteds];
  const cell = (src: string) => `<td><img src="${src}" width="96" height="96"></td>`;
  const rows = all
    .map(
      (o) =>
        `<tr><th>${o.name}<br><small>${o.id}${o.date ? ` ${o.date.slice(5)}` : ''}</small></th>${cell(`nearest/${o.id}.png`)}${cell(`area/${o.id}.png`)}${
          premade.has(`${o.id}.png`) ? cell(`../premade/${o.id}.png`) : '<td>―</td>'
        }<td class="tree">${['nearest', 'area', 'premade']
          .map((m) => `<img src="${m === 'premade' ? '../premade' : m}/${o.id}.png" width="24" height="24">`)
          .join(' ')}</td></tr>`,
    )
    .join('\n');
  const singlesHtml = singles.map((n) => `<figure><img src="../../public/2026/assets/${n}"><figcaption>${n}</figcaption></figure>`).join('\n');
  writeFileSync(
    `${PREVIEW}/index.html`,
    `<!doctype html><html lang="ja"><meta charset="utf-8"><title>変換結果の確認</title>
<style>body{background:#151d34;color:#fff1d4;font:14px system-ui;padding:16px}img{image-rendering:pixelated}table{border-collapse:collapse}td,th{padding:6px 10px;border-bottom:1px solid #2a3a5a;text-align:center}th small{color:#9ab}
td.tree{background:#2f6b3a}figure{display:inline-block;margin:8px;padding:8px;background:#22324b;vertical-align:top;text-align:center}figure img{min-width:64px;zoom:2}</style>
<h1>変換結果の確認</h1><p>公開用（public/2026/assets）には <b>${METHOD}</b> の結果を入れました。右端はツリー上と同じ等倍（左から nearest / area / 既存）。</p>
<h2>オーナメント（4倍表示）</h2><table><tr><th></th><th>nearest<br><small>指定どおり</small></th><th>area<br><small>平均してから</small></th><th>既存の24×24<br><small>Downloads にあったもの</small></th><th>等倍</th></tr>
${rows}</table>
<h2>背景・装飾・UI（2倍表示、${METHOD}）</h2>${singlesHtml}</html>`,
  );
}

// ------------------------------------------------------------

async function main() {
  mkdirSync(`${OUT}/ornaments`, { recursive: true });
  console.log(`変換方法: ${METHOD}`);
  const byMethod = { nearest: await convertOrnaments('nearest'), area: await convertOrnaments('area') };
  for (const [id, img] of byMethod[METHOD]) await save(img, `${OUT}/ornaments/${id}.png`);
  console.log(`オーナメント ${byMethod[METHOD].size}個 → public/2026/assets/ornaments/`);
  const singles = await convertSingles(METHOD);
  console.log(`背景・装飾・UI ${singles.length}枚 → public/2026/assets/: ${singles.join(', ')}`);
  await writePreview(byMethod, singles);
  console.log('確認用ページ → assets/preview/index.html');
}

main().catch((e) => {
  console.error(`エラー: ${e instanceof Error ? e.message : e}`);
  process.exit(1);
});
