/**
 * 皆勤賞のメダルの「仮の絵」を作る（ぺぇさんの絵ができたら、同じ名前で置き換える）。
 *
 *   npx tsx scripts/make-medal.ts
 *
 * 出力:
 *   public/2026/assets/medal.png   16×16（お祝い画面で、皆勤賞の人の名前の横に出す）
 *   public/2026/badge-perfect.png  1024×1024（Nostr のバッジの画像）
 *   public/2026/badge-perfect-256.png 256×256（バッジの小さい画像）
 */
import sharp from 'sharp';

// . 透明  r 赤  R 濃い赤  w 白  y 金  Y 濃い金  l 明るい金  k 縁
const MAP = [
  '....rrw..wrr....',
  '....rRw..wRr....',
  '.....rRwwRr.....',
  '.....rRwwRr.....',
  '......rRRr......',
  '.....kkkkkk.....',
  '....kyyyyyyk....',
  '...kyllyyyyYk...',
  '...kylyyYyyYk...',
  '...kyyyYYYyYk...',
  '...kyyyyYyyYk...',
  '...kyyyYyYyYk...',
  '...kyyyyyyyYk...',
  '....kYyyyyYk....',
  '.....kkkkkk.....',
  '................',
];
const COLORS: Record<string, [number, number, number]> = {
  r: [217, 83, 79],
  R: [150, 40, 45],
  w: [255, 246, 230],
  y: [232, 184, 74],
  Y: [176, 122, 30],
  l: [255, 236, 160],
  k: [92, 58, 20],
};

function pixels(scale: number): Buffer {
  const n = MAP.length * scale;
  const buf = Buffer.alloc(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const c = MAP[Math.floor(y / scale)][Math.floor(x / scale)];
      const rgb = COLORS[c];
      if (!rgb) continue;
      const i = (y * n + x) * 4;
      buf[i] = rgb[0];
      buf[i + 1] = rgb[1];
      buf[i + 2] = rgb[2];
      buf[i + 3] = 255;
    }
  return buf;
}

async function save(scale: number, path: string) {
  const n = MAP.length * scale;
  await sharp(pixels(scale), { raw: { width: n, height: n, channels: 4 } }).png({ compressionLevel: 9 }).toFile(path);
  console.log(`作りました: ${path}（${n}×${n}）`);
}

await save(1, 'public/2026/assets/medal.png');
await save(64, 'public/2026/badge-perfect.png');
await save(16, 'public/2026/badge-perfect-256.png');
