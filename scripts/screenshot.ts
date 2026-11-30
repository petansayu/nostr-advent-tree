/**
 * 毎日のツリーのスクリーンショット。
 * 公開中のサイトを ?snapshot=日付 で開き（その日の終わりの状態・見るだけの表示）、
 * スマホの画面幅でページ全体を撮って screenshots/2026/YYYY-MM-DD.png に保存する。
 *
 * 使い方：
 *   npx tsx scripts/screenshot.ts                 … 日本時間の「きのう」を撮る（期間外なら何もしない）
 *   npx tsx scripts/screenshot.ts --date=2026-12-01
 *   npx tsx scripts/screenshot.ts --date=2026-12-26 --test --force --base=http://localhost:5173/nostr-advent-tree/2026/
 *     --test  … テスト用のデータ（本番とは別）で撮る
 *     --force … 期間外の日付でも撮る
 *     --base  … 開くサイトのURL（ふだんは公開URL）
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import config from '../src/config/2026';
import { addDays, isDateString, jstDateOf, nowSec } from '../src/core/date';

function arg(name: string): string | true | undefined {
  const a = process.argv.find((x) => x === `--${name}` || x.startsWith(`--${name}=`));
  if (!a) return undefined;
  return a.includes('=') ? a.slice(a.indexOf('=') + 1) : true;
}

const rawDate = arg('date');
const date = typeof rawDate === 'string' && rawDate ? rawDate : addDays(jstDateOf(nowSec()), -1);
if (!isDateString(date)) throw new Error(`日付の形が正しくありません: ${date}`);
const test = !!arg('test');
const force = !!arg('force');
const base = typeof arg('base') === 'string' ? (arg('base') as string) : config.siteUrl;

if (!force && (date < config.startDate || date > config.endDate)) {
  console.log(`${date} は期間外なので撮りません`);
  process.exit(0);
}

const url = new URL(base);
url.searchParams.set('snapshot', date);
if (test) url.searchParams.set('test', '1');

const dir = `screenshots/${config.year}${test ? '-test' : ''}`;
mkdirSync(dir, { recursive: true });
const file = `${dir}/${date}.png`;

const browser = await chromium.launch();
try {
  // スマホの画面幅。ドット絵がつぶれないよう2倍の細かさで撮る
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  console.log(`開きます: ${url}`);
  await page.goto(url.toString(), { waitUntil: 'load', timeout: 60_000 });
  await page.waitForSelector('html[data-snapshot-ready="1"]', { timeout: 120_000 });
  await page.waitForTimeout(1500); // 最後の画像が描かれるまで
  // ツリー（雪原）の下の端までで切る。その下の空いた夜空は写さない
  const box = await page.locator('.tree-wrap').boundingBox();
  const width = page.viewportSize()!.width;
  if (box) await page.screenshot({ path: file, fullPage: true, clip: { x: 0, y: 0, width, height: Math.ceil(box.y + box.height) } });
  else await page.screenshot({ path: file, fullPage: true });
  const count = await page.locator('.progress strong').first().textContent().catch(() => null);
  console.log(`保存しました: ${file}（飾り ${count ?? '?'} 個）`);
} finally {
  await browser.close();
}
