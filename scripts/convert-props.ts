/**
 * 大広間と初詣の小物（ChatGPT 製、33枚）を切り分けて、サイト用の大きさにする。
 *   npx tsx scripts/convert-props.ts [元の絵のフォルダ]
 *
 * もとの絵は1ドット＝8×8ピクセルにぴったりそろっている。いったん1ドット＝1ピクセルに戻して切り分け、
 * 整数倍で書き出す（画面で縮めても崩れないように、少し大きめにしておく）。
 * 部屋、境内、ロゴ、シェア用の画像は convert-oshogatsu.ts / convert-hatsumode.ts のほう。
 */
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import sharp from 'sharp';

const ROOT = resolve(import.meta.dirname, '..');
const RAW = process.argv[2] ?? 'C:/dev/web/nostr-advent-tree/assets/raw/props33';
const DOT = 8;
const HALL = 'src/oshogatsu/assets';
const SHRINE = 'src/hatsumode/assets';
const CLEAR = { r: 0, g: 0, b: 0, alpha: 0 };

interface Img {
  w: number;
  h: number;
  d: Buffer;
}
const raw = (i: Img) => sharp(i.d, { raw: { width: i.w, height: i.h, channels: 4 } });
const out = (p: string) => (mkdirSync(dirname(`${ROOT}/${p}`), { recursive: true }), `${ROOT}/${p}`);

/** 1ドット＝1ピクセルにして読む */
async function load(name: string): Promise<Img> {
  const { data, info } = await sharp(`${RAW}/${name}.png`).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const [w, h] = [info.width / DOT, info.height / DOT];
  const d = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.copy(d, (y * w + x) * 4, ((y * info.width + x) * DOT + (DOT >> 1) * (info.width + 1)) * 4, ((y * info.width + x) * DOT + (DOT >> 1) * (info.width + 1)) * 4 + 4);
  return { w, h, d };
}
function crop(i: Img, x0: number, y0: number, w: number, h: number): Img {
  const d = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) i.d.copy(d, y * w * 4, ((y0 + y) * i.w + x0) * 4, ((y0 + y) * i.w + x0 + w) * 4);
  return { w, h, d };
}
/** となりの絵の切れはし（マスのはし近くに離れて残った、細い点）を消して、余白を落とす */
function clean(i: Img, name: string): Img {
  const seen = new Uint8Array(i.w * i.h);
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < i.w && y < i.h && i.d[(y * i.w + x) * 4 + 3] > 0;
  let [x0, y0, x1, y1] = [i.w, i.h, -1, -1];
  for (let y = 0; y < i.h; y++)
    for (let x = 0; x < i.w; x++) {
      if (seen[y * i.w + x] || !solid(x, y)) continue;
      const part = [[x, y]];
      seen[y * i.w + x] = 1;
      for (let k = 0; k < part.length; k++)
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const [u, v] = [part[k][0] + dx, part[k][1] + dy];
            if (!solid(u, v) || seen[v * i.w + u]) continue;
            seen[v * i.w + u] = 1;
            part.push([u, v]);
          }
      const xs = part.map((p) => p[0]);
      const ys = part.map((p) => p[1]);
      const [l, r] = [Math.min(...xs), Math.max(...xs)];
      if (part.length <= 24 && r - l <= 3 && (r < 8 || l >= i.w - 8)) {
        console.log(`${name}：切れはし ${part.length}ドットを消去`);
        for (const [u, v] of part) i.d[(v * i.w + u) * 4 + 3] = 0;
        continue;
      }
      [x0, x1, y0, y1] = [Math.min(x0, l), Math.max(x1, r), Math.min(y0, ...ys), Math.max(y1, ...ys)];
    }
  if (x1 < 0) throw new Error(`${name}：マスが空です`);
  return crop(i, x0, y0, x1 - x0 + 1, y1 - y0 + 1);
}
/** 正方形のまんなかに置く */
async function squared(i: Img): Promise<Img> {
  const n = Math.max(i.w, i.h);
  const left = (n - i.w) >> 1;
  const top = (n - i.h) >> 1;
  const d = await raw(i).extend({ left, right: n - i.w - left, top, bottom: n - i.h - top, background: CLEAR }).raw().toBuffer();
  return { w: n, h: n, d };
}
const save = (i: Img, scale: number, ...to: string[]) =>
  Promise.all(to.map((p) => raw(i).resize(i.w * scale, i.h * scale, { kernel: 'nearest' }).png({ palette: true, compressionLevel: 9 }).toFile(out(`${p}.png`))));

/** cols×rows のシート。左上から右へ、上の段から下の段へ */
async function sheet(name: string, cols: number, ids: (string | string[])[], opt: { square?: boolean; scale?: number } = {}) {
  const i = patch(await load(name), 3, isClear); // 3ドットまでの穴はふさぐ
  const [w, h] = [i.w / cols, i.h / (ids.length / cols)];
  await Promise.all(
    ids.map(async (id, k) => {
      const c = clean(crop(i, (k % cols) * w, Math.floor(k / cols) * h, w, h), `${name} ${k + 1}`);
      await save(opt.square ? await squared(c) : c, opt.scale ?? 6, ...[id].flat());
    }),
  );
}
const at = (dir: string, ids: string[]) => ids.map((x) => `${dir}/${x}`);
const range = (dir: string, from: number, n: number) => Array.from({ length: n }, (_, k) => `${dir}/${from + k}`);
const square = { square: true };

/** 初夢の景色：ぴったり4等分 */
async function where(n: number) {
  const i = await load(`hatsu-where-${n + 1}`);
  const [w, h] = [i.w / 2, i.h / 2];
  await Promise.all([0, 1, 2, 3].map((k) => raw(crop(i, (k % 2) * w, (k >> 1) * h, w, h)).resize(w * 6, h * 6, { kernel: 'nearest' }).webp({ lossless: true }).toFile(out(`${SHRINE}/where/${n * 4 + k}.webp`))));
}
async function badge(name: string, dir: string, large: number) {
  const src = `${RAW}/${name}.png`;
  await sharp(src).resize(large, large, { kernel: 'nearest' }).png({ palette: true, compressionLevel: 9 }).toFile(out(`${dir}/badge.png`));
  await sharp(src).resize(256, 256, { kernel: 'nearest' }).png({ palette: true, compressionLevel: 9 }).toFile(out(`${dir}/badge-256.png`));
}
/** 同じ条件のドットがつながったかたまりを、max ドットまでの小さいものだけ、まわりでいちばん多い色で塗る */
function patch(i: Img, max: number, hit: (rgba: number) => boolean): Img {
  const at = (x: number, y: number) => i.d.readUInt32BE((y * i.w + x) * 4);
  const seen = new Uint8Array(i.w * i.h);
  for (let y = 0; y < i.h; y++)
    for (let x = 0; x < i.w; x++) {
      if (seen[y * i.w + x] || !hit(at(x, y))) continue;
      const part = [[x, y]];
      const near = new Map<number, number>();
      let edge = false;
      seen[y * i.w + x] = 1;
      for (let k = 0; k < part.length; k++)
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const [u, v] = [part[k][0] + dx, part[k][1] + dy];
          if (u < 0 || v < 0 || u >= i.w || v >= i.h) edge = true;
          else if (!hit(at(u, v))) near.set(at(u, v), (near.get(at(u, v)) ?? 0) + 1);
          else if (!seen[v * i.w + u]) {
            seen[v * i.w + u] = 1;
            part.push([u, v]);
          }
        }
      if (edge || part.length > max || !near.size) continue;
      const color = [...near].sort((a, b) => b[1] - a[1])[0][0];
      for (const [u, v] of part) i.d.writeUInt32BE(color, (v * i.w + u) * 4);
    }
  return i;
}
const isClear = (c: number) => (c & 255) === 0;
/** 初夢カード。わくの線の所にあいた、透明の穴をふさぐ */
async function card() {
  const i = patch(clean(await load('hatsu-yume-card'), 'hatsu-yume-card'), 200, isClear);
  await raw(i).resize(i.w * 6, i.h * 6, { kernel: 'nearest' }).webp({ lossless: true }).toFile(out(`${SHRINE}/yume-card.webp`));
}
/** おみくじの紙。左が大広間、右が初詣。紙の上に残った小さな灰色の点を消す */
async function papers() {
  const i = await load('omikuji-papers');
  const cut = (x: number) => clean(crop(i, x, 0, i.w / 2, i.h), 'omikuji-papers');
  for (const [p, to] of [[cut(0), `${HALL}/omikuji/paper`], [cut(i.w / 2), `${SHRINE}/mikuji-paper`]] as const) {
    const base = p.d.readUInt32BE((((p.h >> 1) * p.w) + (p.w >> 1)) * 4);
    await save(patch(p, 8, (c) => c !== base), 6, to);
  }
}
async function whole(name: string, to: string, scale: number) {
  await save(await load(name), scale, to);
}

const dreams = `${HALL}/dreams`;
await Promise.all([
  sheet('oshi-props-1', 4, at(`${HALL}/props`, ['kadomatsu', 'kagamimochi', 'kotatsu', 'box', 'cleaning', 'jubako', 'soba', 'bell'])),
  sheet('oshi-props-2', 4, at(HALL, ['props/byobu', 'props/shishimai', 'props/shimekazari', 'props/bonsai'].concat(['stand', 'jump', 'sleep', 'newyear'].map((x) => `sheep/${x}`)))),
  sheet('oshi-futon', 4, range(`${HALL}/futon`, 0, 8)),
  sheet('oshi-dream-1', 4, at(dreams, ['omochi', 'mikan', 'daruma', 'koma', 'hagoita', 'temari', 'tako', 'otoshidama']), square),
  sheet('oshi-dream-2', 4, at(dreams, ['dango', 'yutanpo', 'pillow', 'shooting-star', 'fuji', 'hawk', 'eggplant', 'takarabune']), square),
  sheet('oshi-dream-3', 4, at(dreams, ['maneki-neko', 'purple-ostrich', 'golden-sheep', 'moon-rabbit', 'santa-lost', 'broom-rabbit', 'giant-mochi', 'mikan-mountain']), square),
  // おみくじの筒と結んだ紙は、大広間と初詣で同じ絵を使う
  sheet('oshi-dream-4', 3, [`${dreams}/datemaki-futon`, `${dreams}/golden-bell`, ...['box', 'shake', 'folded'].map((x) => [`${HALL}/omikuji/${x}`, `${SHRINE}/mikuji-${x}`]), `${SHRINE}/fire`], square),
  whole('oshi-tatami', `${HALL}/tatami`, 4),
  sheet('oshi-peeusa', 3, at(`${HALL}/peeusa`, ['futon', 'shoji', 'kadomatsu', 'mikan', 'kotatsu', 'omikuji'])),
  papers(),
  sheet('hatsu-props', 4, at(`${SHRINE}/props`, ['yatai', 'shishimai', 'nanakusa', 'mochitsuki', 'oshiruko', 'yukidaruma', 'yagura', 'amazake'])),
  sheet('hatsu-sheep', 2, at(`${SHRINE}/sheep`, ['pray', 'write', 'draw', 'sleep']), square),
  sheet('hatsu-ema-1', 2, range(`${SHRINE}/ema`, 0, 4), { scale: 8 }),
  sheet('hatsu-ema-2', 2, range(`${SHRINE}/ema`, 4, 4), { scale: 8 }),
  sheet('hatsu-kakizome', 4, range(`${SHRINE}/kakizome`, 0, 8)),
  sheet('hatsu-who-1', 4, range(`${SHRINE}/who`, 0, 8), square),
  sheet('hatsu-who-2', 4, range(`${SHRINE}/who`, 8, 8), square),
  sheet('hatsu-who-3-what-1', 4, [...range(`${SHRINE}/who`, 16, 4), ...range(`${SHRINE}/what`, 0, 4)], square),
  sheet('hatsu-what-2', 4, range(`${SHRINE}/what`, 4, 8), square),
  sheet('hatsu-what-3', 4, range(`${SHRINE}/what`, 12, 8), square),
  ...[0, 1, 2, 3, 4].map((n) => sheet(`hatsu-item-${n + 1}`, 4, range(`${SHRINE}/items`, n * 8, 8), square)),
  ...[0, 1, 2, 3, 4].map(where),
  card(),
  badge('oshi-badge', 'public/oshogatsu', 1024),
  badge('hatsu-badge', 'public/hatsumode', 768),
]);
// ページのアイコン
for (const [from, to] of [[`${HALL}/sheep/sleep`, 'public/oshogatsu'], [`${SHRINE}/sheep/pray`, 'public/hatsumode']])
  await sharp(`${ROOT}/${from}.png`).resize(180, 180, { fit: 'contain', background: CLEAR }).png({ palette: true }).toFile(out(`${to}/icon.png`));
