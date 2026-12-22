/**
 * 参加記念バッジを、このPCの仮のリレーと使い捨ての鍵で最初から最後まで試す（本物のリレーには何も送らない）。
 *   npx tsx scripts/dev/oshogatsu-badge-check.ts
 */
import { spawn } from 'node:child_process';
import { finalizeEvent, generateSecretKey, getPublicKey } from 'nostr-tools/pure';
import { nsecEncode } from 'nostr-tools/nip19';
import { WebSocketServer } from 'ws';
import { hallBadgeAddr, hallBadgePost } from '../../src/oshogatsu/badge';
import config, { NEW_YEAR } from '../../src/oshogatsu/config';
import { drawDream, drawFortune } from '../../src/oshogatsu/core';

const PORT = 7449;
type Ev = ReturnType<typeof finalizeEvent>;
type Filter = { kinds: number[]; authors?: string[]; since?: number };
const saved: Ev[] = [];
const jst = (s: string) => Date.parse(`${s}:00+09:00`) / 1000;
const record = (sk: Uint8Array, d: string, at: string, tag: string[]) =>
  saved.push(finalizeEvent({ kind: config.kind, created_at: jst(at), content: '', tags: [['d', `${config.dPrefix}:${d}`], ['t', config.tTag], tag] }, sk));
const sleep = (sk: Uint8Array, d: string) => record(sk, d, `${d}T21:00`, ['dream', drawDream(config, getPublicKey(sk), d).id]);
const omikuji = (sk: Uint8Array, at: string) => record(sk, NEW_YEAR, at, ['omikuji', drawFortune(config, getPublicKey(sk)).id]);
const org = generateSecretKey();
const [both, sleeper, drawer, late, mutedOne, extra] = Array.from({ length: 6 }, () => generateSecretKey());
sleep(both, '2026-12-26');
sleep(both, '2026-12-27');
omikuji(both, '2027-01-01T08:00');
sleep(sleeper, '2026-12-31');
omikuji(drawer, '2027-01-02T04:59');
omikuji(late, '2027-01-02T05:01'); // 締め切りのあと → 入らない
sleep(mutedOne, '2026-12-26'); // ミュート → 入らない
saved.push(finalizeEvent({ kind: 10000, created_at: jst('2026-12-27T00:00'), content: '', tags: [['p', getPublicKey(mutedOne)]] }, org));

const wss = new WebSocketServer({ port: PORT });
wss.on('connection', (ws) =>
  ws.on('message', (m) => {
    const [type, a, ...rest] = JSON.parse(String(m));
    if (type === 'EVENT') {
      saved.push(a);
      ws.send(JSON.stringify(['OK', a.id, true, '']));
    } else if (type === 'REQ') {
      const hit = saved.filter((e) => (rest as Filter[]).some((f) => f.kinds.includes(e.kind) && (!f.authors || f.authors.includes(e.pubkey)) && (!f.since || e.created_at >= f.since)));
      for (const e of hit) ws.send(JSON.stringify(['EVENT', a, e]));
      ws.send(JSON.stringify(['EOSE', a]));
    }
  }),
);
const nsec = nsecEncode(org);
const logs: string[] = [];
const run = (args: string[]) =>
  new Promise<{ code: number | null; out: string }>((done) => {
    const p = spawn(process.execPath, ['--import', 'tsx', 'scripts/oshogatsu-badge.ts', ...args], { env: { ...process.env, NOSTR_NSEC: nsec } });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    p.on('close', (code) => (logs.push(out), done({ code, out })));
  });
const of = (kind: number) => saved.filter((e) => e.kind === kind);
const awarded = () => of(8).flatMap((e) => e.tags.filter((t) => t[0] === 'p').map((t) => t[1])).sort();
const check = (name: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'OK ' : 'NG '} ${name}${ok ? '' : `\n${detail}`}`);
  if (!ok) process.exitCode = 1;
};
const L = `--local=${PORT}`;
const sent = () => of(8).length + of(30009).length + of(1).length;
const [early, dry, real] = await Promise.all([run([L, '--now=2027-01-02T04:59']), run([L, '--now=2027-01-02T09:00', '--dry-run']), run(['--now=2027-01-02T09:00'])]);
check('締め切りの前は何もしない', early.code === 0 && early.out.includes('何もしません') && sent() === 0, early.out);
check('中身の確認では送らない', dry.code === 0 && dry.out.includes('参加した人 3人') && sent() === 0, dry.out);
check('本物のリレーあてに、時刻を変えて送れない', real.code === 1, real.out);
let r = await run([L, '--now=2027-01-02T09:00']);
const three = [both, sleeper, drawer].map(getPublicKey).sort();
check('寝た人とおみくじだけの人の3人に贈る（締め切り後・ミュートは除く）', r.code === 0 && JSON.stringify(awarded()) === JSON.stringify(three), r.out);
check('バッジの定義と授与がつながっている', of(30009).length === 1 && of(8)[0].tags[0][1] === hallBadgeAddr(config, getPublicKey(org)));
check('お知らせを1回投稿する', of(1).length === 1 && of(1)[0].content === hallBadgePost(config, 3).content, r.out);
const before = sent();
r = await run([L, '--now=2027-01-02T09:30']);
check('予備の回では、贈らず投稿もしない', r.code === 0 && sent() === before, r.out);
sleep(extra, '2026-12-28'); // あとから見つかった人
r = await run([L, '--now=2027-01-02T09:31']);
check('あとから見つかった人にだけ、追加で贈る（投稿は増えない）', awarded().length === 4 && new Set(awarded()).size === 4 && of(1).length === 1, r.out);
check('秘密鍵がログに出ない', !logs.some((x) => x.includes(nsec)));
wss.close();
process.exit(process.exitCode ?? 0);
