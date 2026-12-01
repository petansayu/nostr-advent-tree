/**
 * 記事用の画像：お祝い画面（参加の記録つき）を撮る。
 * 公開中のサイトを ?results=1 で開き（12/26 以降に、名前を全部広げたお祝い画面が出る）、その画面だけを撮る。
 *
 *   npx tsx scripts/results-image.ts
 *   npx tsx scripts/results-image.ts --test --base=http://localhost:5173/nostr-advent-tree/2026/ --extra="date=2026-12-26&regulars=12"
 *     --test   … テスト用のデータで撮る
 *     --base   … 開くサイトのURL（ふだんは公開URL）
 *     --extra  … URL に足す設定（テストのとき用）
 *
 * 出力：stats/2026-results.png（テストなら stats/2026-test-results.png）
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import config from '../src/config/2026';

function arg(name: string): string | true | undefined {
  const a = process.argv.find((x) => x === `--${name}` || x.startsWith(`--${name}=`));
  if (!a) return undefined;
  return a.includes('=') ? a.slice(a.indexOf('=') + 1) : true;
}

const test = !!arg('test');
const base = typeof arg('base') === 'string' ? (arg('base') as string) : config.siteUrl;
const url = new URL(base);
url.searchParams.set('results', '1');
if (test) url.searchParams.set('test', '1');
const extra = arg('extra');
if (typeof extra === 'string') for (const [k, v] of new URLSearchParams(extra)) url.searchParams.set(k, v);

mkdirSync('stats', { recursive: true });
const file = `stats/${config.year}${test ? '-test' : ''}-results.png`;

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 420, height: 900 }, deviceScaleFactor: 2 });
  console.log(`開きます: ${url}`);
  await page.goto(url.toString(), { waitUntil: 'load', timeout: 60_000 });
  const ready = page.locator('.attendance[data-ready="1"]');
  try {
    await ready.waitFor({ timeout: 120_000 });
  } catch {
    throw new Error('お祝い画面が出ませんでした（12/26 より前は、テスト用の設定でしか出ません）');
  }
  // 記事用なので、ボタンと閉じる印は写さない
  await page.addStyleTag({ content: '.celebrate-panel .celebrate-buttons, .celebrate-panel .close { display: none !important; }' });
  // 画面の高さを、お祝い画面がすべて入る高さに広げてから撮る
  const h = await page.locator('.panel.celebrate-panel').evaluate((el) => el.scrollHeight);
  await page.setViewportSize({ width: 420, height: Math.ceil(h + 60) });
  await page.waitForTimeout(1500); // 花火が少し広がるまで
  await page.locator('.panel.celebrate-panel').screenshot({ path: file });
  console.log(`保存しました: ${file}`);
} finally {
  await browser.close();
}
