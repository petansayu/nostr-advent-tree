/**
 * 皆勤賞のメダルとバッジの絵（ChatGPT 製）を、サイトで使う形にする。
 *
 *   npx tsx scripts/convert-awards.ts
 *
 * 入力（assets/raw/awards/）:
 *   medal.webp  … メダルの印（透明な背景のドット絵風。1マスが約52ピクセル）
 *   badge.webp  … バッジ（1024×1024）
 * 出力:
 *   public/2026/assets/medal.png      … マスを1ドットに戻したドット絵（17×22 ほど）
 *   public/2026/badge-perfect.png     … 1024×1024
 *   public/2026/badge-perfect-256.png … 256×256
 */
import sharp from 'sharp';

const RAW = 'assets/raw/awards';

async function medal() {
  const { data, info } = await sharp(`${RAW}/medal.webp`).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width;
  const A = (x: number, y: number) => data[(y * W + x) * 4 + 3];
  let x0 = W, y0 = info.height, x1 = 0, y1 = 0;
  for (let y = 0; y < info.height; y++)
    for (let x = 0; x < W; x++)
      if (A(x, y) > 128) {
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
  // 1マスの大きさ（横幅を約52ピクセルのマスで割り切れる数に）
  const cell = 52.4;
  const cols = Math.round((x1 - x0 + 1) / cell);
  const rows = Math.round((y1 - y0 + 1) / cell);
  const cw = (x1 - x0 + 1) / cols, ch = (y1 - y0 + 1) / rows;
  const out = Buffer.alloc(cols * rows * 4);
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      // マスの真ん中の色
      const x = Math.floor(x0 + (c + 0.5) * cw), y = Math.floor(y0 + (r + 0.5) * ch);
      const i = (y * W + x) * 4, o = (r * cols + c) * 4;
      const opaque = data[i + 3] > 128;
      out[o] = data[i]; out[o + 1] = data[i + 1]; out[o + 2] = data[i + 2]; out[o + 3] = opaque ? 255 : 0;
    }
  await sharp(out, { raw: { width: cols, height: rows, channels: 4 } }).png({ compressionLevel: 9 }).toFile('public/2026/assets/medal.png');
  console.log(`作りました: public/2026/assets/medal.png（${cols}×${rows}）`);
}

async function badge() {
  await sharp(`${RAW}/badge.webp`).resize(1024, 1024, { fit: 'cover' }).png({ compressionLevel: 9 }).toFile('public/2026/badge-perfect.png');
  await sharp(`${RAW}/badge.webp`).resize(256, 256, { fit: 'cover', kernel: 'lanczos3' }).png({ compressionLevel: 9 }).toFile('public/2026/badge-perfect-256.png');
  console.log('作りました: public/2026/badge-perfect.png（1024×1024）、badge-perfect-256.png（256×256）');
}

await medal();
await badge();
