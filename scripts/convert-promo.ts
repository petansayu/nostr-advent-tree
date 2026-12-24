/** お知らせに付ける画像（ChatGPT 製）を、サイトに置く。
 *   npx tsx scripts/convert-promo.ts [元の絵のフォルダ] */
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import sharp from 'sharp';

const RAW = process.argv[2] ?? 'C:/dev/web/nostr-advent-tree/assets/raw/promo';
const PUB = resolve(import.meta.dirname, '../public');
await Promise.all(
  [['ohiroma/03-now-open', 'oshogatsu/now-open'], ['ohiroma/02-guide-v2', 'oshogatsu/guide'], ['hatsumode/03-now-open', 'hatsumode/now-open'], ['hatsumode/02-guide', 'hatsumode/guide']].map(async ([from, to]) => {
    mkdirSync(resolve(PUB, to, '..'), { recursive: true });
    const i = await sharp(`${RAW}/${from}.png`).flatten({ background: '#ffffff' }).jpeg({ quality: 92, chromaSubsampling: '4:4:4' }).toFile(`${PUB}/${to}.jpg`);
    console.log(to, `${i.width}x${i.height}`, `${Math.round(i.size / 1024)}KB`);
  }),
);
