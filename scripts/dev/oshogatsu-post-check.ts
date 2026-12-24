/**
 * お知らせの投稿を、このPCの仮のリレーと使い捨ての鍵で最初から最後まで試す（本物のリレーには何も送らない）。
 *   npx tsx scripts/dev/oshogatsu-post-check.ts
 */
import { spawn } from 'node:child_process';
import { finalizeEvent, generateSecretKey, getPublicKey } from 'nostr-tools/pure';
import { nsecEncode } from 'nostr-tools/nip19';
import { WebSocketServer } from 'ws';
import config, { NEW_YEAR } from '../../src/oshogatsu/config';
import { drawDream } from '../../src/oshogatsu/core';
import { buildHallPost, HALL_POST_TAG } from '../../src/oshogatsu/posts';

const PORT = 7448;
type Ev = ReturnType<typeof finalizeEvent>;
type Filter = { kinds: number[]; authors?: string[]; since?: number };
const saved: Ev[] = [];
const jst = (s: string) => Date.parse(`${s}:00+09:00`) / 1000;
// 3人が12/26に、そのうち1人が12/27にも寝た
const people = [1, 2, 3].map(() => generateSecretKey());
const sleep = (sk: Uint8Array, date: string) =>
  saved.push(
    finalizeEvent(
      { kind: config.kind, created_at: jst(`${date}T20:30`), content: '', tags: [['d', `${config.dPrefix}:${date}`], ['t', config.tTag], ['dream', drawDream(config, getPublicKey(sk), date).id]] },
      sk,
    ),
  );
people.forEach((sk) => sleep(sk, '2026-12-26'));
sleep(people[0], '2026-12-27');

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
const nsec = nsecEncode(generateSecretKey());
const run = (args: string[]) =>
  new Promise<{ code: number | null; out: string }>((done) => {
    const p = spawn(process.execPath, ['--import', 'tsx', 'scripts/oshogatsu-post.ts', ...args], { env: { ...process.env, NOSTR_NSEC: nsec } });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    p.on('close', (code) => done({ code, out }));
  });
const posts = () => saved.filter((e) => e.kind === 1);
const check = (name: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'OK ' : 'NG '} ${name}${ok ? '' : `\n${detail}`}`);
  if (!ok) process.exitCode = 1;
};
const L = `--local=${PORT}`;
let r = await run([L, '--now=2026-12-27T21:00']);
check('12/27 21:00 に投稿する（ひつじ4匹）', r.code === 0 && posts().length === 1 && posts()[0].content === buildHallPost(config, '2026-12-27', { sheep: 4, people: 3 }), r.out);
check('印のタグが付く', !!posts()[0]?.tags.some((t) => t[0] === HALL_POST_TAG && t[1] === '2026-12-27'));
r = await run([L, '--now=2026-12-27T21:30']);
check('21:30 の予備の回では、もう投稿しない', r.code === 0 && posts().length === 1 && r.out.includes('投稿済み'), r.out);
const [a, b, c] = await Promise.all([run([L, '--now=2026-12-28T20:59']), run([L, '--now=2027-01-01T00:00']), run(['--now=2026-12-28T21:00'])]);
check('時間の前は投稿しない', a.code === 0 && a.out.includes('何もしません'), a.out);
check('1/1 0:00 に投稿する（3人・4匹）', posts().length === 2 && posts()[1].content === buildHallPost(config, NEW_YEAR, { sheep: 4, people: 3 }), b.out);
check('本物のリレーあてに、時刻を変えた投稿はできない', c.code === 1, c.out);
const d = await run([L, '--now=2026-12-26T20:00']);
const first = posts().find((e) => e.tags.some((t) => t[0] === HALL_POST_TAG && t[1] === '2026-12-26'));
const urls = ['now-open.jpg', 'guide.jpg'].map((f) => config.siteUrl + f);
check('12/26 20:00 は、確認済みの文のあとに画像2枚が付く', first?.content.endsWith(`\n${urls.join('\n')}`) === true && first.content.startsWith(buildHallPost(config, '2026-12-26', { sheep: 0, people: 0 })) && urls.every((u) => first.tags.some((t) => t[0] === 'imeta' && t[1] === `url ${u}`)), d.out);
check('ほかの日には画像が付かない', posts().filter((e) => e.tags.some((t) => t[0] === 'imeta')).length === 1);
check('秘密鍵がログに出ない', ![r, a, b, c, d].some((x) => x.out.includes(nsec)));
wss.close();
process.exit(process.exitCode ?? 0);
