/**
 * おやすみ大広間を、手元の仮のリレーだけを使って通しで確かめる（本物のリレーには何も送らない）。
 *   npx tsx scripts/dev/oshogatsu-e2e.ts <スクリーンショットの保存先>
 */
import { generateSecretKey } from 'nostr-tools/pure';
import { nsecEncode } from 'nostr-tools/nip19';
import { chromium, type Page } from 'playwright';
import { createServer } from 'vite';
import { WebSocketServer } from 'ws';

const out = process.argv[2] ?? '.';
type Ev = { id: string; kind: number; pubkey: string; tags: string[][]; content: string };
const saved: Ev[] = [];
const wss = new WebSocketServer({ port: 7447 });
wss.on('connection', (ws) =>
  ws.on('message', (m) => {
    const [type, a, ...rest] = JSON.parse(String(m));
    if (type === 'EVENT') {
      if (!saved.some((e) => e.id === a.id)) saved.push(a);
      ws.send(JSON.stringify(['OK', a.id, true, '']));
    } else if (type === 'REQ') {
      const seen = new Set<string>();
      for (const f of rest)
        for (const e of saved)
          if (!seen.has(e.id) && f.kinds?.includes(e.kind) && (!f.authors || f.authors.includes(e.pubkey)) && (!f['#t'] || e.tags.some((t) => t[0] === 't' && f['#t'].includes(t[1])))) {
            seen.add(e.id);
            ws.send(JSON.stringify(['EVENT', a, e]));
          }
      ws.send(JSON.stringify(['EOSE', a]));
    }
  }),
);

const server = await createServer({ server: { port: 5199, strictPort: true }, logLevel: 'error' });
await server.listen();
const base = 'http://localhost:5199/nostr-advent-tree/oshogatsu/';
const browser = await chromium.launch();
const errors: string[] = [];
const nsec = nsecEncode(generateSecretKey());

async function open(q: string, width = 390): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 1 });
  await ctx.addInitScript(() => {
    const W = window.WebSocket;
    window.WebSocket = class extends W {
      constructor(url: string | URL, p?: string | string[]) {
        super(String(url).startsWith('wss:') ? 'ws://localhost:7447' : url, p);
      }
    } as typeof WebSocket;
  });
  ctx.setDefaultTimeout(5000);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${q}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`${q}: ${m.text()}`));
  await page.goto(`${base}?${q}`);
  await page.waitForFunction(() => !document.body.innerText.includes('読み込んでいます'));
  await page.waitForTimeout(400);
  return page;
}
const check = (name: string, ok: boolean) => {
  console.log(`${ok ? 'OK ' : 'NG '} ${name}`);
  if (!ok) process.exitCode = 1;
};
const text = (p: Page) => p.evaluate(() => document.body.innerText);
const shot = (p: Page, name: string, fullPage = true) => p.screenshot({ path: `${out}/${name}.png`, fullPage });
async function login(p: Page) {
  await p.getByRole('button', { name: 'Nostrでログイン' }).click();
  await p.getByRole('button', { name: /秘密鍵/ }).first().click();
  await p.locator('input.secret').first().fill(nsec);
  await p.locator('.login').getByRole('button', { name: '次へ' }).click();
  await p.locator('.login .btn.primary').filter({ hasText: /ログイン|はい|参加/ }).click();
  await p.locator('.userbar .link').first().waitFor();
}

/** 寝る → お正月（同じ人で続ける） */
async function mainFlow() {
  let p: Page;
  p = await open('test=1&now=2026-12-28T23:30&fake=30');
  check('12/28：あと4回', (await text(p)).replace(/\s/g, '').includes('あと4回寝るとお正月'));
  await login(p);
  await p.getByRole('button', { name: 'おやすみ（布団に入る）' }).click();
  await p.locator('textarea').fill('あしたも<b>おもち</b>');
  await shot(p, '2-sleep-form', false);
  await p.locator('.gacha').getByRole('button', { name: 'おやすみ', exact: true }).click();
  await p.getByRole('button', { name: '大広間を見る' }).waitFor();
  await shot(p, '3-dream', false);
  await p.getByRole('button', { name: '大広間を見る' }).click();
  await p.waitForTimeout(900);
  check('寝たら：あと3回', (await text(p)).replace(/\s/g, '').includes('あと3回寝るとお正月'));
  check('自分の布団が1つある', (await p.locator('.futon.me').count()) === 1);
  check('寝るボタンが消える', (await p.getByRole('button', { name: 'おやすみ（布団に入る）' }).count()) === 0);
  check('記録は1件だけで、タイムラインには流れていない', saved.length === 1 && saved[0].kind === 31225);
  await p.locator('.futon.me').click();
  check('寝言は文字のまま出る', (await text(p)).includes('「あしたも<b>おもち</b>」'));
  await p.keyboard.press('Escape');
  await shot(p, '4-hall');
  await p.getByRole('button', { name: '12/26', exact: true }).click();
  await p.waitForTimeout(200);
  check('前の夜に切り替えられる', (await text(p)).includes('12月26日の夜・'));

  p = await open('test=1&now=2027-01-01T00:30&fake=30');
  await p.getByRole('button', { name: '起きる' }).waitFor();
  await p.waitForTimeout(3500);
  await shot(p, '5-sunrise', false);
  await p.getByRole('button', { name: '起きる' }).click();
  await login(p);
  check('1/1 0:30：12/31 の分もまだ寝られる', (await text(p)).includes('まだ寝ていない人はこちら'));
  await p.getByRole('button', { name: 'おみくじを引く' }).click();
  await p.locator('.gacha').getByRole('button', { name: 'おみくじを引く' }).click();
  await p.locator('.paper').waitFor();
  check('見た夢の一覧に、前に寝た分が出る', (await p.locator('.dream-list li').count()) === 1);
  await shot(p, '6-omikuji', false);
  await p.getByRole('button', { name: 'あけおめを投稿する' }).click();
  check('あけおめの文が入っている', (await p.locator('textarea').inputValue()).startsWith('あけましておめでとう！'));
  await p.keyboard.press('Escape');
  await p.keyboard.press('Escape');
  await p.waitForTimeout(300);
  await shot(p, '7-newyear');
  check('おみくじの記録が送られた', saved.length === 2);

}

/** ぺぇうさ探し。7つの夜を順に見て、全部見つける */
async function hunt(width: number) {
  const p = await open('test=1&now=2027-01-01T10:00', width);
  await p.getByRole('button', { name: '起きる' }).click();
  const tabs = ['12/26', '12/27', '12/28', '12/29', '12/30', '12/31', 'お正月'];
  let ok = true;
  for (const [i, t] of tabs.entries()) {
    await p.locator('.tab', { hasText: t }).click();
    await p.waitForTimeout(150);
    ok &&= (await p.locator('.peeusa').count()) === 1;
    await p.locator('.wall').screenshot({ path: `${out}/p${width}-${i + 1}.png` });
    await p.locator('.peeusa').click();
    const msg = await p.locator('.toast').innerText();
    ok &&= msg === `ぺぇうさを見つけた！（${i + 1}/7）${i === 6 ? ' ぜんぶ見つけた！' : ''}`;
  }
  check(`幅${width}：7匹とも見つけられる`, ok);
  await p.locator('.peeusa').click();
  check(`幅${width}：もう一度押しても数は増えない`, (await p.locator('.toast').innerText()).includes('（7/7）'));
  await p.reload();
  await p.locator('.peeusa').click();
  check(`幅${width}：開き直しても覚えている`, (await p.locator('.toast').innerText()).includes('（7/7）'));
}

/** 日付の境目など。書き込みはしない */
const readOnly: (() => Promise<void>)[] = [
  () => hunt(390),
  () => hunt(320),
  async () => {
    const p = await open('test=1&now=2026-12-26T19:59');
    check('開始前は、ぺぇうさはまだいない', (await p.locator('.peeusa').count()) === 0);
    const q = await open('test=1&now=2026-12-26T20:00');
    check('開始したら、ぺぇうさがいる', (await q.locator('.peeusa').count()) === 1);
  },
  async () => {
    const p = await open('');
    const live = Date.now() < Date.parse('2026-12-26T20:00:00+09:00');
    if (live) check('開始前：カウントダウンが出て、寝るボタンは出ない', (await text(p)).includes('スタート！') && !(await text(p)).includes('おやすみ（'));
    await shot(p, '1-before');
  },
  async () => {
    const p = await open('test=1&now=2026-12-29T04:59&fake=3');
    check('朝4:59 はまだ 12/28 の夜', (await text(p)).includes('12月28日の夜'));
  },
  async () => {
    const p = await open('test=1&now=2026-12-29T05:00&fake=3');
    check('朝5:00 から 12/29 の夜', (await text(p)).includes('12月29日の夜'));
  },
  async () => {
    const p = await open('test=1&now=2027-01-01T10:00');
    await p.getByRole('button', { name: '起きる' }).click();
    check('朝5時をすぎたら、12/31 の分は寝られない', !(await text(p)).includes('まだ寝ていない人'));
  },
  async () => {
    const p = await open('test=1&now=2027-01-02T05:00&fake=5');
    check('終わったあと：見るだけ', (await text(p)).includes('ご参加ありがとう') && (await p.getByRole('button', { name: 'Nostrでログイン' }).count()) === 0);
  },
  async () => {
    const p = await open('test=1&now=2026-12-31T22:00&fake=30', 320);
    check('幅320でも横にはみ出さない', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await shot(p, '8-1231-320');
  },
];

try {
  await Promise.all([mainFlow(), ...readOnly.map((f) => f())]);
  check(`画面のエラーなし ${errors.join(' / ')}`, errors.length === 0);
} finally {
  await browser.close();
  await server.close();
  wss.clients.forEach((c) => c.terminate());
  wss.close();
}
