/**
 * 窓のカレンダーの扉の絵（ChatGPT 製）を、サイトで使うドット絵にする。
 *
 *   npx tsx scripts/convert-doors.ts
 *
 * 入力: assets/raw/windows/doors.png … 透明な背景に、扉が3つ横に並んだ絵（赤＝ふつう、緑＝今日、紫＝まだ）
 * 出力: public/2026/assets/door-normal.png / door-today.png / door-locked.png（192×192）
 * 扉ごとに透明でない範囲を切り出して縮める。元の絵はドットのマスがそろっていないので、
 * マスに戻す（メダルのやり方）と南京錠などが崩れる。窓は画面で 60px ほどなので、なめらかに縮めたほうがきれい。
 */
import sharp from 'sharp';

const N = 192;
const NAMES = ['door-normal', 'door-today', 'door-locked'];

const { data, info } = await sharp('assets/raw/windows/doors.png').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const W = info.width, H = info.height;
const A = (x: number, y: number) => data[(y * W + x) * 4 + 3];

// 透明でない列のまとまり＝扉
const colOn = (x: number) => { for (let y = 0; y < H; y++) if (A(x, y) > 128) return true; return false; };
const runs: [number, number][] = [];
let s = -1;
for (let x = 0; x <= W; x++) {
  const on = x < W && colOn(x);
  if (on && s < 0) s = x;
  if (!on && s >= 0) { if (x - s > 50) runs.push([s, x - 1]); s = -1; }
}
if (runs.length !== 3) throw new Error(`扉が3つ見つかりません（${runs.length}個）`);

for (const [k, [x0, x1]] of runs.entries()) {
  let y0 = H, y1 = 0;
  for (let y = 0; y < H; y++) for (let x = x0; x <= x1; x++) if (A(x, y) > 128) { y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const file = `public/2026/assets/${NAMES[k]}.png`;
  await sharp('assets/raw/windows/doors.png')
    .extract({ left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 })
    .resize(N, N, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 }, kernel: 'lanczos3' })
    .png({ compressionLevel: 9 })
    .toFile(file);
  console.log(`作りました: ${file}（${N}×${N}）`);
}
