/**
 * ゆるゆる初詣を、手元の仮のリレーだけを使って通しで確かめる（本物のリレーには何も送らない）。
 *   npx tsx scripts/dev/hatsumode-e2e.ts <スクリーンショットの保存先>
 */
import { generateSecretKey, getPublicKey } from 'nostr-tools/pure';
import { npubEncode, nsecEncode } from 'nostr-tools/nip19';
import { chromium, type Page } from 'playwright';
import { createServer } from 'vite';
import { WebSocketServer } from 'ws';

const out = process.argv[2] ?? '.';
type Ev = { id: string; kind: number; pubkey: string; tags: string[][]; content: string };
const saved: Ev[] = [];
const wss = new WebSocketServer({ port: 7448 });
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

// 「企画用アカウント」を使い捨ての鍵に差し替える（まとめて隠すスイッチを試すため）
const orgSk = generateSecretKey();
const asOrganizer = {
  name: 'test-organizer',
  transform: (code: string, id: string) => (id.replace(/\\/g, '/').endsWith('src/hatsumode/config.ts') ? code.replace(/npub1[0-9a-z]+/, npubEncode(getPublicKey(orgSk))) : undefined),
};
const server = await createServer({ plugins: [asOrganizer], server: { port: 5198, strictPort: true }, logLevel: 'error' });
await server.listen();
const base = 'http://localhost:5198/nostr-advent-tree/hatsumode/';
const browser = await chromium.launch();
const errors: string[] = [];
const nsec = nsecEncode(generateSecretKey());

async function open(q: string, width = 390): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 1 });
  await ctx.addInitScript(() => {
    const W = window.WebSocket;
    window.WebSocket = class extends W {
      constructor(url: string | URL, p?: string | string[]) {
        super(String(url).startsWith('wss:') ? 'ws://localhost:7448' : url, p);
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
async function login(p: Page, key = nsec) {
  await p.getByRole('button', { name: 'Nostrでログイン' }).click();
  await p.getByRole('button', { name: /秘密鍵/ }).first().click();
  await p.locator('input.secret').first().fill(key);
  await p.locator('.login').getByRole('button', { name: '次へ' }).click();
  await p.locator('.login .btn.primary').filter({ hasText: /ログイン|はい|参加/ }).click();
  await p.locator('.userbar .link').first().waitFor();
}

/** 初夢 → おみくじ → 絵馬（同じ人で続ける） */
async function mainFlow() {
  let p = await open('test=1&now=2027-01-05T12:00&fake=30');
  await p.waitForTimeout(1500);
  check('筆の書体が読み込まれている', await p.evaluate(() => [...document.fonts].some((f) => f.family.includes('Yuji Boku') && f.status === 'loaded')));
  check('仮の30人が出る', (await text(p)).replace(/\s/g, '').includes('お参りした人30人'));
  await login(p);
  await p.waitForTimeout(500);
  await shot(p, '2-shrine');
  await p.locator('.do').nth(0).click();
  await p.getByRole('button', { name: '初夢を見る' }).click();
  await p.locator('.reveal-lines').waitFor();
  await p.waitForTimeout(3600);
  await shot(p, '3-yume', false);
  await p.getByRole('button', { name: 'タイムラインに投稿する' }).click();
  check('初夢の投稿文', (await p.locator('textarea').inputValue()).startsWith('今年の初夢は…'));
  await p.keyboard.press('Escape');
  await p.keyboard.press('Escape');
  await p.locator('.do').nth(1).click();
  await p.locator('.gacha').getByRole('button', { name: 'おみくじを引く' }).click();
  await p.locator('.paper').waitFor();
  await shot(p, '4-mikuji', false);
  await p.keyboard.press('Escape');
  await p.locator('.do').nth(2).click();
  const submit = p.getByRole('button', { name: '飾る', exact: true });
  check('何も書かないと飾れない', await submit.isDisabled());
  await p.getByRole('button', { name: /^書き初め（/ }).click();
  await p.locator('.gacha input.text').fill('あいうえおかきくけ');
  check('書き初めは9文字だと飾れない', await submit.isDisabled());
  await p.getByRole('button', { name: /^絵馬（/ }).click();
  await p.locator('.gacha input.text').fill('<b>おもち</b>が食べたい');
  await p.waitForTimeout(600);
  await shot(p, '5-write', false);
  await submit.click();
  await p.locator('.kaki.me').waitFor();
  await p.waitForTimeout(900);
  check('自分の絵馬が1枚ある', (await p.locator('.kaki.me').count()) === 1);
  check('3つとも「できた！」', (await p.locator('.do.done').count()) === 3);
  check('記録は3件だけで、タイムラインには流れていない', saved.length === 3 && saved.every((e) => e.kind === 31225));
  const people = await p.locator('.visitors').innerText();
  await p.locator('.badge-btn').click();
  await p.waitForTimeout(300);
  check('バッジの絵が出る', await p.locator('.badge-img').evaluate((i) => (i as HTMLImageElement).naturalWidth === 256));
  await shot(p, '16-badge', false);
  await p.getByRole('button', { name: 'バッジをもらう' }).click();
  await p.getByText('申し込みました！').waitFor();
  check('バッジ：申し込みの記録が1件だけ増える', saved.length === 4 && saved[3].kind === 31225 && saved[3].tags.some((t) => t[0] === 'badge' && t[1] === 'want'));
  await shot(p, '17-badge-done', false);
  await p.keyboard.press('Escape');
  check('バッジ：窓口が「申し込みずみ」になり、お参りした人の数は変わらない', (await p.locator('.badge-btn').innerText()).includes('申し込みずみ') && (await p.locator('.visitors').innerText()) === people);
  await p.locator('.kaki.me').click();
  check('文字のまま出る', (await text(p)).includes('「<b>おもち</b>が食べたい」'));
  await p.waitForTimeout(400);
  await shot(p, '6-detail', false);
  await p.keyboard.press('Escape');
  await p.getByRole('button', { name: '自分の分だけ見る' }).click();
  await p.waitForTimeout(200);
  check('自分の分だけ見られる', (await p.locator('.kaki').count()) === 1);

  p = await open('test=1&now=2027-01-06T05:00');
  await login(p);
  await p.waitForTimeout(300);
  await p.locator('.badge-btn').click();
  check('次の日もバッジは申し込みずみのまま', (await text(p)).includes('申し込みました！'));
  await p.keyboard.press('Escape');
  check('次の日：初夢だけ「できた！」のまま', (await p.locator('.do.done').count()) === 1);
}

/** ゲスト：名前だけで参加 → まとめて隠す・戻す */
async function guestFlow() {
  const before = saved.length;
  const p = await open('test=1&now=2027-01-05T12:00');
  await shot(p, '11-join', false);
  await p.getByRole('button', { name: '名前だけで参加' }).click();
  const go = p.getByRole('button', { name: 'はじめる', exact: true });
  check('ゲスト：名前なしでは始められない', await go.isDisabled());
  await p.locator('.gacha input').fill('おもち');
  await shot(p, '12-guest-name', false);
  await go.click();
  check('ゲスト：名前が出る', (await p.locator('.user-name').innerText()) === 'おもち（ゲスト）');
  await p.locator('.badge-btn').click();
  check('ゲスト：バッジは申し込めない', (await p.getByRole('button', { name: 'バッジをもらう' }).count()) === 0 && (await text(p)).includes('アカウントでログインした人'));
  await p.keyboard.press('Escape');
  await p.locator('.do').nth(0).click();
  await p.getByRole('button', { name: '初夢を見る' }).click();
  await p.locator('.reveal-lines').waitFor();
  await p.waitForTimeout(3300);
  await shot(p, '13-guest-yume', false);
  const words = await p.locator('.yume-card p').innerText();
  const save = async (name: string) => {
    const [d] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: '画像で送る・保存する' }).click()]);
    await d.saveAs(`${out}/${name}.png`);
  };
  await save('share-yume');
  check('ゲスト：タイムライン投稿のボタンは出ない', (await p.getByRole('button', { name: 'タイムラインに投稿する' }).count()) === 0);
  await p.keyboard.press('Escape');
  await p.locator('.do').nth(1).click();
  await p.locator('.gacha').getByRole('button', { name: 'おみくじを引く' }).click();
  await p.locator('.paper').waitFor();
  await save('share-mikuji');
  await p.keyboard.press('Escape');
  check('ゲスト：初夢とおみくじは、どこにも送らない', !saved.slice(before).some((e) => e.tags.some((t) => t[0] === 'yume' || (t[0] === 'omikuji' && e.tags.some((x) => x[0] === 'guest')))) && (await p.locator('.do.done').count()) === 2);
  await p.locator('.do').nth(2).click();
  await p.locator('.gacha input.text').fill('ゲストの願い');
  await shot(p, '14-guest-write', false);
  await p.getByRole('button', { name: '飾る', exact: true }).click();
  await p.locator('.kaki.me').waitFor();
  check('ゲスト：作品に名前が付く', (await p.locator('.kaki.me .by-name').innerText()) === 'おもち（ゲスト）');
  await p.locator('.kaki.me').click();
  await save('share-ema');
  await p.keyboard.press('Escape');
  await p.reload();
  await p.locator('.do.done').nth(2).waitFor();
  await p.locator('.do').nth(0).click();
  check('ゲスト：開きなおしても、同じ人・同じ初夢', (await p.locator('.yume-card p').innerText()) === words);
  await p.keyboard.press('Escape');
  await p.getByRole('button', { name: '人をかえる' }).click();
  await p.getByRole('button', { name: '名前だけで参加' }).click();
  check('ゲスト：前の人でつづけるか、べつの人を選べる', (await text(p)).includes('「おもち」でつづける') && (await text(p)).includes('べつの人がはじめる'));
  await p.getByRole('button', { name: '「おもち」でつづける' }).click();
  await p.locator('.do.done').nth(2).waitFor();

  const o = await open('test=1&now=2027-01-05T12:00');
  await login(o, nsecEncode(orgSk));
  await o.locator('.kaki', { hasText: 'ゲスト' }).waitFor();
  const others = (await o.locator('.kaki').count()) - 1;
  await o.getByRole('button', { name: 'ゲストを隠す' }).click();
  await shot(o, '15-hide', false);
  await o.getByRole('button', { name: 'すべて隠す' }).click();
  await o.getByRole('button', { name: 'ゲストを戻す' }).waitFor();
  check('まとめて隠す：ゲストだけ消えて、ほかは残る', (await o.locator('.kaki').count()) === others && !(await o.locator('.wall').innerText()).includes('（ゲスト）'));
  await p.reload();
  await p.locator('.do').nth(2).waitFor();
  await p.locator('.do').nth(2).click();
  check('隠している間、ゲストは飾れない', (await text(p)).includes('お休みしています'));
  await o.waitForTimeout(1100);
  await o.getByRole('button', { name: 'ゲストを戻す' }).click();
  await o.getByRole('button', { name: '戻す', exact: true }).click();
  await o.locator('.kaki', { hasText: 'ゲスト' }).waitFor();
  check('戻すと、また出る', true);
}

/** 日付の境目など。書き込みはしない */
const readOnly: (() => Promise<void>)[] = [
  async () => {
    const p = await open('test=1&now=2027-01-02T04:59');
    check('1/2 4:59：まだ始まらない', (await text(p)).includes('スタート！') && (await p.getByRole('button', { name: 'Nostrでログイン' }).count()) === 0);
    await shot(p, '1-before');
  },
  async () => {
    const p = await open('test=1&now=2027-01-02T05:00');
    check('1/2 5:00：始まる', (await p.getByRole('button', { name: 'Nostrでログイン' }).count()) === 1);
    await p.locator('.badge-btn').click();
    check('バッジ：ログイン前は、ログインの案内', (await text(p)).includes('もらうには、Nostrでログイン'));
    await p.keyboard.press('Escape');
    await login(p, nsecEncode(generateSecretKey()));
    await p.locator('.badge-btn').click();
    check('バッジ：まだ何もしていない人は、先にお参り', (await text(p)).includes('どれか1つをしてから') && (await p.getByRole('button', { name: 'バッジをもらう' }).count()) === 0);
  },
  async () => {
    const p = await open('test=1&now=2027-01-07T12:00');
    check('1/7：七草がゆだけに入れ替わる', (await p.locator('.prop').count()) === 2 && (await p.locator('.prop[aria-label=七草がゆの大鍋]').count()) === 1);
    await shot(p, '10-0107', false);
  },
  async () => {
    const p = await open('test=1&now=2027-01-15T18:00&fake=20');
    check('1/15 18:00：どんど焼き', (await text(p)).includes('どんど焼き') && (await p.locator('.burning').count()) === 10);
    await p.waitForTimeout(5000);
    await shot(p, '7-fire', false);
  },
  async () => {
    const p = await open('test=1&now=2027-01-16T05:00&fake=5');
    check('終わったあと：バッジの窓口は閉まる', (await p.locator('.badge-btn').count()) === 0);
    check('終わったあと：見るだけ', (await text(p)).includes('お参りありがとう') && (await p.getByRole('button', { name: 'Nostrでログイン' }).count()) === 0);
  },
  async () => {
    const p = await open('test=1&now=2027-01-08T22:00&fake=60', 320);
    check('幅320でも横にはみ出さない', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await p.getByRole('button', { name: 'もっと見る' }).click();
    check('もっと見る', (await p.locator('.kaki').count()) === 30 || (await p.waitForTimeout(300), (await p.locator('.kaki').count()) === 30));
    await p.getByRole('button', { name: '書き初め', exact: true }).click();
    await p.waitForTimeout(800);
    await shot(p, '8-kakizome-320');
    await p.getByRole('button', { name: '初夢', exact: true }).click();
    await p.waitForTimeout(300);
    await shot(p, '9-yume-320', false);
  },
];

try {
  await Promise.all([mainFlow(), ...readOnly.map((f) => f())]);
  await guestFlow();
  check(`画面のエラーなし ${errors.join(' / ')}`, errors.length === 0);
} finally {
  await browser.close();
  await server.close();
  wss.clients.forEach((c) => c.terminate());
  wss.close();
}
