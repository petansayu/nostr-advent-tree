/** 公開用に作ったもので、3つのサイトの「このサイトについて」を確かめる。先に vite build --outDir <フォルダ> をしておく。
 *   npx tsx scripts/dev/about-check.ts <フォルダ> <スクリーンショットの保存先> */
import { chromium } from 'playwright';
import { preview } from 'vite';

const s = await preview({ build: { outDir: process.argv[2] }, preview: { port: 5196, strictPort: true }, logLevel: 'error' });
const b = await chromium.launch();
const base = 'http://localhost:5196/nostr-advent-tree/';
const check = (name: string, ok: boolean) => {
  console.log(`${ok ? 'OK ' : 'NG '} ${name}`);
  if (!ok) process.exitCode = 1;
};
const sites = [
  ['2026', 'test=1&date=2026-12-24'],
  ['oshogatsu', 'test=1&now=2026-12-28T21:00&fake=12'],
  ['hatsumode', 'test=1&now=2027-01-05T12:00&fake=30'],
];
const run = async ([id, q]: string[]) => {
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  p.setDefaultTimeout(8000);
  const errors: string[] = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  // 本物のリレーにはつながない
  await p.routeWebSocket(/^wss:/, (ws) =>
    ws.onMessage((m) => {
      const [type, a] = JSON.parse(String(m));
      if (type === 'REQ') ws.send(JSON.stringify(['EOSE', a]));
    }),
  );
  await p.goto(`${base}${id}/?${q}`);
  await p.waitForTimeout(3000);
  // 開いたときに出るお知らせ（ツリーの演出など）を閉じる
  for (let i = 0; i < 8 && (await p.locator('.overlay').count()); i++) {
    await p.keyboard.press('Escape');
    await p.waitForTimeout(300);
  }
  await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${process.argv[3]}/${id}-bottom.png` });
  await p.getByRole('button', { name: 'このサイトについて' }).click();
  await p.setViewportSize({ width: 390, height: 1000 });
  await p.screenshot({ path: `${process.argv[3]}/${id}-about.png` });
  const text = await p.locator('.about').innerText();
  check(`${id}：ゲストの説明は初詣だけ`, text.includes('ゲスト') === (id === 'hatsumode'));
  check(`${id}：横にはみ出さない`, await p.evaluate(() => { const e = document.querySelector('.panel')!; return e.scrollWidth <= e.clientWidth; }));
  const hrefs = await p.locator('.about a').evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).href));
  check(`${id}：企画用アカウントへのリンクがある`, hrefs.some((u) => u.startsWith('https://pyon-nostr.vercel.app/npub1')));
  for (const u of hrefs.filter((x) => x.startsWith(base))) {
    const r = await p.request.get(u);
    check(`${id}：${u.split('/').pop()} が開ける`, r.ok() && /licen[sc]e/i.test(await r.text()) && !(r.headers()['content-type'] ?? '').includes('html'));
  }
  await p.keyboard.press('Escape');
  check(`${id}：閉じられる・エラーなし ${errors.join(' / ')}`, (await p.locator('.about').count()) === 0 && errors.length === 0);
  if (id === '2026') {
    await p.goto(`${base}${id}/?snapshot=2026-12-10`);
    await p.waitForTimeout(1500);
    check('2026：毎日のスクリーンショットには出ない', (await p.locator('.about-link').count()) === 0);
  }
  await p.close();
};
await Promise.all(sites.map(run));
await b.close();
await new Promise((r) => s.httpServer.close(r));
process.exit();
