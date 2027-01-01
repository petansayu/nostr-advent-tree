/**
 * 七草粥ゲームジャムの「集める」と「お知らせ」を、このPCの仮のリレーと使い捨ての鍵で試す（本物のリレーには何も送らない）。
 *   npx tsx scripts/dev/gamejam-check.ts
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { npubEncode, nsecEncode } from 'nostr-tools/nip19';
import { finalizeEvent, generateSecretKey, getPublicKey } from 'nostr-tools/pure';
import { WebSocketServer } from 'ws';
import { JAM_POST_TAG, JAM_TAG } from '../../src/gamejam/core';

const PORT = 7451;
type Ev = ReturnType<typeof finalizeEvent>;
type Filter = { kinds: number[]; authors?: string[]; since?: number; '#t'?: string[] };
const saved: Ev[] = [];
const author = generateSecretKey();
const at = Date.parse('2027-01-07T10:00:00+09:00') / 1000;
saved.push(finalizeEvent({ kind: 0, created_at: at, content: '{"name":"てすと"}', tags: [] }, author));
saved.push(finalizeEvent({ kind: 1, created_at: at, content: '作品名：お粥番\nURL：https://example.com/a\n一言：煮ます\n::error::x\n#七草粥ゲームジャム', tags: [['t', JAM_TAG]] }, author));
saved.push(finalizeEvent({ kind: 1, created_at: at + 1, content: '楽しみ！ #七草粥ゲームジャム', tags: [['t', JAM_TAG]] }, author));

const wss = new WebSocketServer({ port: PORT });
wss.on('connection', (ws) =>
  ws.on('message', (m) => {
    const [type, a, ...rest] = JSON.parse(String(m));
    if (type === 'EVENT') {
      saved.push(a);
      ws.send(JSON.stringify(['OK', a.id, true, '']));
    } else if (type === 'REQ') {
      const hit = saved.filter((e) => (rest as Filter[]).some((f) => f.kinds.includes(e.kind) && (!f.authors || f.authors.includes(e.pubkey)) && (!f.since || e.created_at >= f.since) && (!f['#t'] || e.tags.some((t) => t[0] === 't' && f['#t']!.includes(t[1])))));
      for (const e of hit) ws.send(JSON.stringify(['EVENT', a, e]));
      ws.send(JSON.stringify(['EOSE', a]));
    }
  }),
);
const nsec = nsecEncode(generateSecretKey());
const dir = mkdtempSync(join(tmpdir(), 'gamejam-'));
const file = join(dir, 'works.js');
const works = (n: number, award = false) =>
  writeFileSync(file, `window.WORKS = ${JSON.stringify([{ title: '見本', url: './7byo/', sample: true }, ...Array.from({ length: n }, (_, i) => ({ title: `作品${i}`, url: `https://example.com/${i}`, npub: npubEncode(getPublicKey(author)), ...(award && i === 0 ? { award: 'なずな' } : {}) }))])};\n`);
let logs = '';
const run = (script: string, args: string[], key = nsec) =>
  new Promise<{ code: number | null; out: string }>((done) => {
    const p = spawn(process.execPath, ['--import', 'tsx', `scripts/${script}.ts`, ...args], { env: { ...process.env, NOSTR_NSEC: key } });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    p.on('close', (code) => {
      logs += out;
      done({ code, out });
    });
  });
const keys = () => saved.flatMap((e) => e.tags.filter((t) => t[0] === JAM_POST_TAG).map((t) => t[1]));
const check = (name: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'OK ' : 'NG '} ${name}${ok ? '' : `\n${detail}`}`);
  if (!ok) process.exitCode = 1;
};
const post = (now: string, ...more: string[]) => run('gamejam-post', [`--local=${PORT}`, `--works=${file}`, `--now=${now}`, ...more]);

const c = await run('gamejam-collect', [`--local=${PORT}`]);
check('集める：2件（形どおり1件）、名前も付く', c.code === 0 && c.out.includes('集めた投稿: 2件（形どおり 1件）') && c.out.includes('"by":"てすと"'), c.out);
check('集める：投稿の中の改行で、GitHub への命令が混ざらない', !/^::/m.test(c.out), c.out);
works(0);
let r = await post('2027-01-06T12:00');
check('始まる前は何も出さない', r.code === 0 && keys().length === 0 && r.out.includes('何もしません'), r.out);
r = await post('2027-01-07T09:00');
check('1/7 9:00 は日程のお知らせだけ（見本は知らせない）', r.code === 0 && keys().join() === '2027-01-07', r.out);
r = await post('2027-01-07T09:30');
check('予備の回では、もう出さない', r.code === 0 && keys().length === 1, r.out);
works(4);
r = await post('2027-01-08T15:00', '--dry-run');
check('文面の確認では投稿しない', r.code === 0 && keys().length === 1 && r.out.includes('作品0'), r.out);
r = await post('2027-01-08T15:00');
check('作品は1回に3つまで', r.code === 0 && keys().length === 4, r.out);
r = await post('2027-01-08T18:00');
r = await post('2027-01-08T18:30');
check('残りの1つは次の回。同じ作品は2回出さない', keys().length === 5 && new Set(keys()).size === 5, r.out);
r = await post('2027-01-15T21:00', '--what=result');
check('賞が入る前は、結果発表を出さない', r.code === 1 && keys().length === 5, r.out);
works(4, true);
r = await post('2027-01-15T21:00', '--what=result');
check('賞を入れると、結果発表を出す', r.code === 0 && keys().includes('result'), r.out);
const real = await Promise.all([run('gamejam-post', ['--now=2027-01-07T09:00']), run('gamejam-post', [`--works=${file}`])]);
check('本物のリレーあてに、時刻や作品一覧を差し替えた投稿はできない', real.every((x) => x.code === 1 && /一緒のときだけ/.test(x.out)), real.map((x) => x.out).join());
check('秘密鍵がログに出ない', !logs.includes(nsec));
rmSync(dir, { recursive: true });
wss.close();
process.exit(process.exitCode ?? 0);
