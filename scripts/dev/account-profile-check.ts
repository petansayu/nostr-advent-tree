/**
 * プロフィールの書き換えを、このPCの仮のリレーと使い捨ての鍵で試す（本物のリレーには何も送らない）。
 *   npx tsx scripts/dev/account-profile-check.ts
 */
import { spawn } from 'node:child_process';
import { finalizeEvent, generateSecretKey } from 'nostr-tools/pure';
import { nsecEncode } from 'nostr-tools/nip19';
import { WebSocketServer } from 'ws';
import { ABOUTS, ACCOUNT_NAME, TREE_NAME } from '../../src/bot/profile';

const PORT = 7449;
const sk = generateSecretKey();
const nsec = nsecEncode(sk);
type Ev = ReturnType<typeof finalizeEvent>;
let saved: Ev | null = null;
let sent = 0;
const wss = new WebSocketServer({ port: PORT });
wss.on('connection', (ws) =>
  ws.on('message', (m) => {
    const [type, a] = JSON.parse(String(m));
    if (type === 'EVENT') {
      sent++;
      if (!saved || a.created_at > saved.created_at) saved = a;
      ws.send(JSON.stringify(['OK', a.id, true, '']));
    } else if (type === 'REQ') {
      if (saved) ws.send(JSON.stringify(['EVENT', a, saved]));
      ws.send(JSON.stringify(['EOSE', a]));
    }
  }),
);
let logs = '';
const run = (...args: string[]) =>
  new Promise<number | null>((done) => {
    const p = spawn(process.execPath, ['--import', 'tsx', 'scripts/account-profile.ts', ...args], { env: { ...process.env, NOSTR_NSEC: nsec } });
    p.stdout.on('data', (d) => (logs += d));
    p.stderr.on('data', (d) => (logs += d));
    p.on('close', done);
  });
const check = (name: string, ok: boolean) => {
  console.log(`${ok ? 'OK ' : 'NG '} ${name}`);
  if (!ok) process.exitCode = 1;
};
const L = `--local=${PORT}`;
const now = () => JSON.parse(saved!.content);
check('今のプロフィールを読めなければ送らない', (await run(L, '--now=2026-12-26T20:00')) === 1 && sent === 0);
saved = finalizeEvent({ kind: 0, created_at: 1796000000, tags: [], content: JSON.stringify({ name: TREE_NAME, about: 'ツリー', lud16: 'a@b.c' }) }, sk);
check('20:00 より前は送らない', (await run(L, '--now=2026-12-26T19:59')) === 0 && sent === 0);
check('確認だけのときは送らない', (await run(L, '--dry-run', '--now=2026-12-26T20:00')) === 0 && sent === 0);
await run(L, '--now=2026-12-26T20:00');
check('20:00 に変わり、ほかの項目は残る', sent === 1 && now().name === ACCOUNT_NAME && now().about === ABOUTS[0].about && now().lud16 === 'a@b.c');
await run(L, '--now=2026-12-26T20:30');
check('20:30 の予備の回では送らない', sent === 1);
await run(L, '--now=2027-01-02T12:00');
check('1/2 12:00 に自己紹介が初詣に変わる', sent === 2 && now().about === ABOUTS[1].about);
check('本物のリレーあてに、時刻を変えて送れない', (await run('--now=2026-12-26T20:00')) === 1);
check('秘密鍵がログに出ない', !logs.includes(nsec));
wss.close();
process.exit(process.exitCode ?? 0);
