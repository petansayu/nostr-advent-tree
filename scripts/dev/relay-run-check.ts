/**
 * GitHub の記録から受け取って届ける流れを、このPCの仮のリレーで試す（本物のリレーからは読むだけで、何も送らない）。
 *   npx tsx scripts/dev/relay-run-check.ts
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { finalizeEvent, generateSecretKey } from 'nostr-tools/pure';
import { WebSocketServer } from 'ws';
import config from '../../src/config/2026';
import { useNodeWebSocket } from '../lib/node-ws';
import { END_MARK, isOurs, MARK, organizer, OUR_KINDS } from '../lib/signed';

useNodeWebSocket();
const { pool } = await import('../../src/nostr/relays');
const real = (await pool.querySync(config.relays, { kinds: OUR_KINDS, authors: [organizer], since: 1796000000 }, { maxWait: 8000 })).filter(isOurs);
const PORT = 7450;
const got: { id: string }[] = [];
const wss = new WebSocketServer({ port: PORT });
let drops = 1; // 最初の1回だけ断る（やり直しの確認）
wss.on('connection', (ws) =>
  ws.on('message', (m) => {
    const [type, e] = JSON.parse(String(m));
    if (type !== 'EVENT') return;
    if (drops-- > 0) return ws.send(JSON.stringify(['OK', e.id, false, 'error: busy']));
    got.push(e);
    ws.send(JSON.stringify(['OK', e.id, true, '']));
  }),
);
const check = (name: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'OK ' : 'NG '} ${name}${ok ? '' : `\n${detail}`}`);
  if (!ok) process.exitCode = 1;
};
const kinds = new Set(real.map((e) => e.kind));
check(`本物の自動投稿を読めた（種類 ${[...kinds].join(',')}）`, real.length > 0);
const other = finalizeEvent({ kind: 1, created_at: 1, tags: [['oshogatsu-post', 'x']], content: 'ほかの人' }, generateSecretKey());
const forged = { ...real[0], content: '書きかえ' };
const line = (e: unknown) => `badge\tBadge\t2027-01-02T00:00:00.0000000Z ${MARK}${JSON.stringify(e)}`;
const dir = mkdtempSync(join(tmpdir(), 'relay-run-'));
const file = join(dir, 'log.txt');
writeFileSync(file, [...real.map(line), ...real.map(line), line(other), line({ ...forged, id: 'f'.repeat(64) }), `x ${MARK}{途中`, END_MARK].join('\r\n'));
const out = await new Promise<string>((done) => {
  const p = spawn(process.execPath, ['--import', 'tsx', 'scripts/relay-run.ts', `--file=${file}`, `--local=${PORT}`]);
  let s = '';
  p.stdout.on('data', (d) => (s += d));
  p.stderr.on('data', (d) => (s += d));
  p.on('close', () => done(s));
});
const want = real.map((e) => e.id).sort().join();
check('自動で出したものだけを、1回ずつ、全部届けた', got.map((e) => e.id).sort().join() === want, out);
check('断られたら、もう一度送る', drops < 0 && !out.includes('0/1'), out);
rmSync(dir, { recursive: true });
wss.close();
process.exit(process.exitCode ?? 0);
