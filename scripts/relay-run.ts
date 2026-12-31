/**
 * GitHub の実行の記録に出ている署名済みのお知らせやバッジを、日本のリレーに届ける（このPCから動かす）。
 *
 *   npx tsx scripts/relay-run.ts --run=実行の番号
 *   npx tsx scripts/relay-run.ts --file=記録.txt --local=7450   （確認用。このPCの仮のリレーにだけ送る）
 *
 * 署名と作者を確かめ、自動で出したものだけを、そのままの形で送る。鍵は使わない。
 * もう載っているリレーに送っても、投稿が増えることはない。
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { type Event, verifyEvent } from 'nostr-tools/pure';
import config from '../src/config/2026';
import { useNodeWebSocket } from './lib/node-ws';
import { END_MARK, isOurs, labelOf, MARK } from './lib/signed';

useNodeWebSocket();
const { pool, publish } = await import('../src/nostr/relays');
const arg = (n: string) => process.argv.find((x) => x.startsWith(`--${n}=`))?.slice(n.length + 3);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const run = arg('run');
const file = arg('file');
const local = arg('local');
if (file ? !local : !run || !/^\d+$/.test(run)) throw new Error('--run=番号 か、--file と --local を指定してください');
const relays = local ? [`ws://localhost:${local}`] : config.relays;

const read = () => (file ? readFileSync(file, 'utf8') : execFileSync('gh', ['run', 'view', run!, '-R', 'petansayu/nostr-advent-tree', '--log'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));
let log = '';
// 終わった直後は、記録がまだそろっていないことがある
for (let i = 0; i < 6 && !log.includes(END_MARK); i++) {
  if (i) await wait(5000);
  try {
    log = read();
  } catch {
    /* もう一度読む */
  }
}
if (!log.includes(END_MARK)) console.log('実行の記録を最後まで読めませんでした（読めた分だけ届けます）');

const events = new Map<string, Event>();
for (const line of log.split(/\r?\n/)) {
  const at = line.indexOf(MARK);
  if (at < 0) continue;
  try {
    const e = JSON.parse(line.slice(at + MARK.length)) as Event;
    if (isOurs(e) && verifyEvent(e)) events.set(e.id, e);
  } catch {
    /* 途中で切れた行など */
  }
}
if (!events.size) console.log('届けるものはありませんでした');
let bad = false;
for (const e of [...events.values()].sort((a, b) => a.created_at - b.created_at)) {
  let left = relays;
  let failed: string[] = [];
  for (let i = 0; i < 3 && left.length; i++) {
    if (i) await wait(3000);
    const res = await publish(left, e);
    left = left.filter((u) => !res.ok.includes(u));
    failed = res.failed;
    // 新しいプロフィールなどがもう載っているときは、届ける必要がない
    if (failed.length && failed.every((f) => /replaced|have newer/i.test(f))) break;
  }
  if (left.length === relays.length) bad = true;
  console.log(`${labelOf(e)}: 届けたリレー ${relays.length - left.length}/${relays.length}${left.length ? `（届かなかった: ${failed.join(', ')}）` : ''}`);
}
pool.destroy();
process.exit(bad ? 1 : 0);
