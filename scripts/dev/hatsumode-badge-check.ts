/**
 * ゆるゆる初詣の参加記念バッジを、このPCの仮のリレーと使い捨ての鍵で最初から最後まで試す（本物のリレーには何も送らない）。
 *   npx tsx scripts/dev/hatsumode-badge-check.ts
 */
import { spawn } from 'node:child_process';
import { finalizeEvent, generateSecretKey, getPublicKey } from 'nostr-tools/pure';
import { nsecEncode } from 'nostr-tools/nip19';
import { WebSocketServer } from 'ws';
import { shrineBadgeAddr } from '../../src/hatsumode/badge';
import config from '../../src/hatsumode/config';
import { BADGE_KEY, drawMikuji, drawYume, kakiKey, mikujiKey, YUME_KEY } from '../../src/hatsumode/core';

const PORT = 7450;
type Ev = ReturnType<typeof finalizeEvent>;
type Filter = { kinds: number[]; authors?: string[]; since?: number };
const saved: Ev[] = [];
const jst = (s: string) => Date.parse(`${s}:00+09:00`) / 1000;
const record = (sk: Uint8Array, key: string, at: string, tag: string[], content = '') =>
  saved.push(finalizeEvent({ kind: config.kind, created_at: jst(at), content, tags: [['d', `${config.dPrefix}:${key}`], ['t', config.tTag], tag] }, sk));
const yume = (sk: Uint8Array) => record(sk, YUME_KEY, '2027-01-02T10:00', ['yume', drawYume(config, getPublicKey(sk)).id]);
const want = (sk: Uint8Array, at = '2027-01-02T12:00') => record(sk, BADGE_KEY, at, ['badge', 'want']);
const org = generateSecretKey();
const [a, b, c, only, quiet, late, mutedOne] = Array.from({ length: 7 }, () => generateSecretKey());
yume(a);
want(a);
record(b, mikujiKey('2027-01-02'), '2027-01-02T11:00', ['omikuji', drawMikuji(config, getPublicKey(b), '2027-01-02').id]);
want(b);
want(only); // 申し込んだだけで、お参りしていない → 贈らない
yume(quiet); // お参りしたけれど、申し込んでいない → 贈らない
yume(late);
want(late, '2027-01-16T05:01'); // 締め切りのあと → 贈らない
yume(mutedOne);
want(mutedOne); // ミュート → 贈らない
saved.push(finalizeEvent({ kind: 10000, created_at: jst('2027-01-02T00:00'), content: '', tags: [['p', getPublicKey(mutedOne)]] }, org));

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
    const p = spawn(process.execPath, ['--import', 'tsx', 'scripts/hatsumode-badge.ts', ...args], { env: { ...process.env, NOSTR_NSEC: nsec } });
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
const keys = (...l: Uint8Array[]) => JSON.stringify(l.map(getPublicKey).sort());
const [early, dry, real] = await Promise.all([run([L, '--now=2027-01-02T04:59']), run([L, '--now=2027-01-02T21:00', '--dry-run']), run(['--now=2027-01-02T21:00'])]);
check('始まる前は何もしない', early.code === 0 && early.out.includes('何もしません') && sent() === 0, early.out);
check('中身の確認では送らない', dry.code === 0 && dry.out.includes('今回贈る人 2人') && sent() === 0, dry.out);
check('本物のリレーあてに、時刻を変えて送れない', real.code === 1, real.out);
let r = await run([L, '--now=2027-01-02T21:00']);
check('申し込んで、お参りもした2人だけに贈る', r.code === 0 && JSON.stringify(awarded()) === keys(a, b), r.out);
check('バッジの定義と授与がつながっている', of(30009).length === 1 && of(8)[0].tags[0][1] === shrineBadgeAddr(config, getPublicKey(org)));
const before = sent();
r = await run([L, '--now=2027-01-02T21:30']);
check('予備の回では、何も送らない', r.code === 0 && sent() === before, r.out);
record(c, kakiKey('2027-01-03'), '2027-01-03T10:00', ['style', 'ema'], '家内安全');
want(c, '2027-01-03T10:01');
r = await run([L, '--now=2027-01-03T21:00']);
check('次の日に申し込んだ人にだけ、追加で贈る', r.code === 0 && JSON.stringify(awarded()) === keys(a, b, c), r.out);
r = await run([L, '--now=2027-01-16T09:00']);
check('最後の回：締め切り後の申し込みには贈らない', r.code === 0 && awarded().length === 3, r.out);
check('お知らせは投稿しない', of(1).length === 0);
check('秘密鍵がログに出ない', !logs.some((x) => x.includes(nsec)));
wss.close();
process.exit(process.exitCode ?? 0);
