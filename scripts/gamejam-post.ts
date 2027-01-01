/**
 * 「七草粥ゲームジャム」のお知らせを、企画用アカウントで投稿する（GitHub Actions から動かす）。
 *
 *   npx tsx scripts/gamejam-post.ts [--what=auto|open|result] [--dry-run] [--now=2027-01-07T09:00] [--local=7447 --works=ファイル]
 *
 *   auto    その時刻の日程のお知らせと、会場に増えた作品のお知らせ（1回に3作品まで。残りは次の回）
 *   open    最初の告知    result  結果発表（works.js に award を入れてから）
 *
 * 秘密鍵は環境変数 NOSTR_NSEC から読む（GitHub の Secrets）。値は、ログにもエラーにも出さない。
 */
import { readFileSync } from 'node:fs';
import { decode } from 'nostr-tools/nip19';
import { finalizeEvent, getPublicKey } from 'nostr-tools/pure';
import { postRelays } from '../src/bot/posts';
import { jstMidnight } from '../src/core/date';
import { type Draft, inWorkPeriod, JAM_POST_TAG, JAM_SITE, jamDue, openPost, parseWorks, resultPost, schedulePost, workPost } from '../src/gamejam/core';
import config from '../src/hatsumode/config';
import { useNodeWebSocket } from './lib/node-ws';
import { printSigned } from './lib/signed';

useNodeWebSocket();
const { pool, publish } = await import('../src/nostr/relays');

const arg = (name: string): string | undefined => {
  const a = process.argv.find((x) => x === `--${name}` || x.startsWith(`--${name}=`));
  return a && (a.includes('=') ? a.slice(a.indexOf('=') + 1) : 'true');
};
const MAX_WORKS = 3;

function readKey(): Uint8Array | null {
  const raw = (process.env.NOSTR_NSEC ?? '').trim();
  if (!raw) return null;
  try {
    const d = decode(raw);
    if (d.type === 'nsec') return d.data;
  } catch {
    /* 下で共通のエラー（値は出さない） */
  }
  throw new Error('NOSTR_NSEC の形式が正しくありません（nsec1… を登録してください）');
}

async function main() {
  const dryRun = arg('dry-run') === 'true';
  const what = arg('what') ?? 'auto';
  const nowArg = arg('now');
  const local = arg('local');
  const file = arg('works');
  if (!['auto', 'open', 'result'].includes(what)) throw new Error('--what は auto・open・result のどれかです');
  if (local && !/^\d+$/.test(local)) throw new Error('--local はポート番号で指定してください');
  if (nowArg && !dryRun && !local) throw new Error('--now は --dry-run か --local と一緒のときだけ使えます');
  if (file && !dryRun && !local) throw new Error('--works は --dry-run か --local と一緒のときだけ使えます');
  if (nowArg && !/^2027-\d\d-\d\dT\d\d:\d\d$/.test(nowArg)) throw new Error('--now は 2027-01-07T09:00 の形で指定してください');
  const now = nowArg ? Date.parse(`${nowArg}:00+09:00`) / 1000 : Math.floor(Date.now() / 1000);
  const relays = local ? [`ws://localhost:${local}`] : postRelays(config);
  console.log(`いま ${new Date((now + 9 * 3600) * 1000).toISOString().slice(0, 16)}（日本時間）${dryRun ? ' / 文面の確認だけ' : ''}`);

  let js: string;
  if (file) js = readFileSync(file, 'utf8');
  else {
    const res = await fetch(`${JAM_SITE}works.js?${now}`);
    if (!res.ok) throw new Error(`会場の作品一覧を読めませんでした（${res.status}）`);
    js = await res.text();
  }
  const works = parseWorks(js);

  const drafts: Draft[] = [];
  if (what === 'open') drafts.push(openPost(works.length));
  else if (what === 'result') drafts.push(resultPost(works));
  else {
    const date = jamDue(now);
    if (date) drafts.push(schedulePost(date, works.length));
    if (inWorkPeriod(now)) works.forEach((w, i) => !w.sample && drafts.push(workPost(w, i + 1)));
  }
  if (!drafts.length) {
    console.log('いま出すお知らせはないので、何もしません');
    return;
  }

  const sk = readKey();
  if (!sk && !dryRun) throw new Error('NOSTR_NSEC が登録されていません');
  const keyHex = sk && getPublicKey(sk);
  const organizer = local && keyHex ? keyHex : (decode(config.organizerNpub).data as string);
  if (keyHex && keyHex !== organizer) throw new Error('NOSTR_NSEC の鍵が、設定の organizerNpub と一致しません');

  // 同じものを2回投稿しない。前の投稿を確かめられないときは、投稿せずに次の回を待つ
  const open = await Promise.allSettled(relays.map((u) => pool.ensureRelay(u, { connectionTimeout: 6000 })));
  const readable = open.filter((r) => r.status === 'fulfilled').length;
  if (readable < (local ? 1 : 2) && !dryRun) throw new Error('前の投稿を確かめられるリレーが足りないので、投稿しません');
  const mine = await pool.querySync(relays, { kinds: [1], authors: [organizer], since: jstMidnight('2027-01-01') }, { maxWait: 8000 });
  const done = new Set(mine.flatMap((e) => e.tags.filter((t) => t[0] === JAM_POST_TAG).map((t) => t[1])));
  const fresh = drafts.filter((d) => !done.has(d.key));
  const list = [...fresh.filter((d) => !d.key.startsWith('work:')), ...fresh.filter((d) => d.key.startsWith('work:')).slice(0, MAX_WORKS)];
  console.log(`出せるお知らせ ${drafts.length}件 / 投稿済み ${drafts.length - fresh.length}件 / 今回 ${list.length}件`);

  let failed = 0;
  for (const d of list) {
    // 作品の文は、行の先頭を | にして出す（GitHub への命令として読まれないように）
    console.log(`---- ${JSON.stringify(d.key)} ----\n${d.content.replace(/^/gm, '| ')}`);
    if (dryRun) continue;
    const ev = finalizeEvent({ kind: 1, created_at: now, content: d.content, tags: d.tags }, sk!);
    if (!local) printSigned(ev); // PC の relay-run.ts が、日本のリレーに届ける
    const res = await publish(relays, ev);
    console.log(`送信できたリレー: ${res.ok.join(', ') || 'なし'}`);
    for (const f of res.failed) console.log(`送信できなかったリレー: ${f}`);
    if (res.ok.length) console.log(`投稿しました: ${ev.id}`);
    else failed++;
  }
  if (failed) throw new Error(`${failed}件を、どのリレーにも送信できませんでした`);
}

main()
  .catch((e) => {
    console.error(`エラー: ${e instanceof Error ? e.message : '不明なエラー'}`);
    process.exitCode = 1;
  })
  .finally(() => {
    pool.destroy();
    process.exit(process.exitCode ?? 0);
  });
