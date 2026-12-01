/**
 * 皆勤賞のお祝いの投稿と、Nostr のバッジ（NIP-58）を出す（GitHub の「Awards」から手動で動かす）。
 *
 *   npx tsx scripts/awards.ts --what=post|badge|all [--dry-run] [--test] [--until=YYYY-MM-DD]
 *
 *   --what     post（お祝いの投稿）/ badge（バッジ）/ all（両方）
 *   --dry-run  送らずに、中身だけ表示する
 *   --test     テスト用のタグの飾りで数える（--dry-run のときだけ）
 *   --until    この日までで数える（--dry-run のときだけ。ふだんは最終日まで）
 *
 * 本当に送れるのは、期間が終わった 12/26（日本時間）以降だけ。
 * 同じものを2回出さない（お祝いの投稿は印のタグで、バッジはもう贈った人を除いて）。
 * 秘密鍵は環境変数 NOSTR_NSEC から読む（GitHub の Secrets）。値はどこにも出さない。
 * GitHub からはやぶみに書き込めないので、日本のリレーへは PC の scripts/relay-posts.ts が送り直す。
 */
import { decode } from 'nostr-tools/nip19';
import { finalizeEvent, getPublicKey } from 'nostr-tools/pure';
import { awardsPost, awardsPostKey, badgeAddr, badgeAwardTagSets, badgeDefinitionTags, perfectPeople } from '../src/bot/awards';
import { POST_TAG, postRelays } from '../src/bot/posts';
import config from '../src/config/2026';
import { computeAttendance } from '../src/core/attendance';
import { makeCtx } from '../src/core/context';
import { isDateString, jstDateOf, nowSec } from '../src/core/date';
import { collectDecorations, optsFor } from '../src/core/validate';
import { useNodeWebSocket } from './lib/node-ws';

useNodeWebSocket();
const { fetchAllEvents, fetchMuted, pool, publish } = await import('../src/nostr/relays');
const RELAYS = postRelays(config);

function arg(name: string): string | undefined {
  const a = process.argv.find((x) => x === `--${name}` || x.startsWith(`--${name}=`));
  if (!a) return undefined;
  return a.includes('=') ? a.slice(a.indexOf('=') + 1) : 'true';
}

function fail(msg: string): never {
  console.error(`エラー: ${msg}`);
  pool.destroy();
  process.exit(1);
}

async function send(kind: number, content: string, tags: string[][], sk: Uint8Array | null, dryRun: boolean, label: string) {
  console.log(`---- ${label}（kind ${kind}）----`);
  if (content) console.log(content);
  for (const t of tags) console.log(`  タグ: ${JSON.stringify(t)}`);
  if (dryRun) return;
  const ev = finalizeEvent({ kind, created_at: nowSec(), content, tags }, sk!);
  const res = await publish(RELAYS, ev);
  console.log(`送信できたリレー: ${res.ok.join(', ') || 'なし'}`);
  for (const f of res.failed) console.log(`送信できなかったリレー: ${f}`);
  if (res.ok.length === 0) fail(`${label}をどのリレーにも送信できませんでした`);
  console.log(`送りました: ${ev.id}`);
}

async function main() {
  const what = arg('what') ?? 'all';
  if (!['post', 'badge', 'all'].includes(what)) fail('--what は post / badge / all のどれか');
  const dryRun = arg('dry-run') === 'true';
  const test = arg('test') === 'true';
  const untilArg = arg('until');
  if ((test || untilArg) && !dryRun) fail('--test・--until は --dry-run と一緒のときだけ使えます');
  if (untilArg && !isDateString(untilArg)) fail('--until は YYYY-MM-DD で指定してください');

  const now = nowSec();
  const today = jstDateOf(now);
  if (!dryRun && today <= config.endDate) fail(`皆勤賞が決まるのは ${config.endDate} の 23:59 です。本当に送れるのは、その翌日からです`);

  const raw = (process.env.NOSTR_NSEC ?? '').trim();
  let sk: Uint8Array | null = null;
  if (raw) {
    try {
      const d = decode(raw);
      if (d.type === 'nsec') sk = d.data;
    } catch {
      /* 下で共通のエラー（値は出さない） */
    }
    if (!sk) fail('NOSTR_NSEC の形式が正しくありません');
  }
  if (!sk && !dryRun) fail('NOSTR_NSEC が登録されていません');
  const org = decode(config.organizerNpub).data as string;
  if (sk && getPublicKey(sk) !== org) fail('NOSTR_NSEC の鍵が、設定の organizerNpub と一致しません');

  const ctx = makeCtx(config, test ? '?test=1' : '');
  const muted = await fetchMuted(ctx, org).catch(() => new Set<string>());
  const events = await fetchAllEvents(ctx);
  const byDate = collectDecorations(ctx, events, optsFor(ctx, now, muted));
  const a = computeAttendance(config, byDate, untilArg ?? config.endDate);
  const people = perfectPeople(a);
  console.log(`${dryRun ? '送らずに中身だけ表示します / ' : ''}数えた日 ${config.startDate}〜${a.until} / 皆勤賞 ${people.length}人`);
  if (people.length === 0) {
    console.log('皆勤賞の人がいないので、何も送りません');
    return;
  }

  const mine = await pool.querySync(RELAYS, { authors: [org], kinds: [1, 8], since: now - 60 * 86400 }, { maxWait: 8000 });

  if (what === 'post' || what === 'all') {
    const key = awardsPostKey(config);
    if (mine.some((e) => e.kind === 1 && e.tags.some((t) => t[0] === POST_TAG && t[1] === key))) console.log('お祝いの投稿は、もう送ってあります');
    else {
      const p = awardsPost(config, a);
      await send(1, p.content, p.tags, sk, dryRun, 'お祝いの投稿');
    }
  }

  if (what === 'badge' || what === 'all') {
    const addr = badgeAddr(config, org);
    const already = new Set(
      mine.filter((e) => e.kind === 8 && e.tags.some((t) => t[0] === 'a' && t[1] === addr)).flatMap((e) => e.tags.filter((t) => t[0] === 'p').map((t) => t[1])),
    );
    await send(30009, '', badgeDefinitionTags(config), sk, dryRun, 'バッジの定義');
    const rest = people.filter((pk) => !already.has(pk));
    if (rest.length === 0) console.log('皆勤賞の人には、もうバッジを贈ってあります');
    for (const tags of badgeAwardTagSets(config, org, rest)) await send(8, '', tags, sk, dryRun, `バッジの授与（${tags.length - 1}人）`);
  }
}

main()
  .catch((e) => fail(e instanceof Error ? e.message : '不明なエラー'))
  .finally(() => {
    pool.destroy();
    process.exit(process.exitCode ?? 0);
  });
