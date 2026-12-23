/** 公開用に作ったもの（CSP 入り）で、筆の書体が読めるかを確かめる。先に vite build --outDir <フォルダ> をしておく。
 *   npx tsx scripts/dev/hatsumode-dist-check.ts <フォルダ> <スクリーンショット.png> */
import { chromium } from 'playwright';
import { preview } from 'vite';
const s = await preview({ build: { outDir: process.argv[2] }, preview: { port: 5197, strictPort: true }, logLevel: 'error' });
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 390, height: 1100 } });
const errors: string[] = [];
let bytes = 0;
// 本物のリレーにはつながない
await p.routeWebSocket(/^wss:/, (ws) =>
  ws.onMessage((m) => {
    const [type, a] = JSON.parse(String(m));
    if (type === 'REQ') ws.send(JSON.stringify(['EOSE', a]));
    if (type === 'EVENT') ws.send(JSON.stringify(['OK', a.id, true, '']));
  }),
);
p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
p.on('response', async (r) => /woff2?$/.test(r.url()) && (bytes += (await r.body().catch(() => Buffer.alloc(0))).length));
await p.goto('http://localhost:5197/nostr-advent-tree/hatsumode/?test=1&now=2027-01-05T12:00&fake=30');
await p.locator('.kaki').first().waitFor({ timeout: 40000 });
await p.waitForTimeout(2500);
const loaded = await p.evaluate(() => [...document.fonts].filter((f) => f.family.includes('Yuji Boku') && f.status === 'loaded').length);
await p.screenshot({ path: process.argv[3] });
// ゲストで絵馬を飾って、画像を保存できるか（安全設定に止められないか）
await p.getByRole('button', { name: '名前だけで参加' }).click();
await p.locator('.gacha input').fill('テスト');
await p.getByRole('button', { name: 'はじめる', exact: true }).click();
await p.locator('.do').nth(2).click();
await p.locator('.gacha input.text').fill('家内安全');
await p.getByRole('button', { name: '飾る', exact: true }).click();
await p.locator('.kaki.me').click();
await p.keyboard.press('Escape');
await p.locator('.do').nth(0).click();
await p.getByRole('button', { name: '初夢を見る' }).click();
await p.locator('.yume-card').last().waitFor();
await p.getByRole('button', { name: '画像で送る・保存する' }).and(p.locator(':enabled')).waitFor();
const kaisei = await p.evaluate(() => [...document.fonts].some((f) => f.family.includes('Kaisei Decol') && f.status === 'loaded'));
console.log(`${kaisei ? 'OK ' : 'NG '} カードの字体が読み込まれている`);
if (!kaisei) process.exitCode = 1;
const [d] = await Promise.all([p.waitForEvent('download', { timeout: 15000 }), p.getByRole('button', { name: '画像で送る・保存する' }).click()]);
console.log(`OK  画像を保存できる（${d.suggestedFilename()}）`);
console.log(`${loaded > 0 && !errors.length ? 'OK ' : 'NG '} 書体の部品 ${loaded}個・${Math.round(bytes / 1024)}KB / エラー：${errors.join(' | ') || 'なし'}`);
if (!loaded || errors.length) process.exitCode = 1;
await b.close();
await s.close();
