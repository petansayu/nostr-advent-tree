/**
 * 「ゆるゆる初詣」の参加記念バッジを、サイトの窓口で申し込んだ人に贈る（GitHub Actions から動かす）。
 *
 *   npx tsx scripts/hatsumode-badge.ts [--dry-run] [--now=2027-01-02T21:00] [--local=7450]
 *
 *   --dry-run  送らずに中身だけ表示する
 *   --now      「今」を指定（日本時間。--dry-run か --local のときだけ）
 *   --local    このPCの仮のリレー（ws://localhost:番号）だけを使う。送信の確認用。鍵は使い捨てのものでよい
 *
 * 何回動かしても、同じ人に2回贈らない。お知らせの投稿はしない。
 * 秘密鍵は環境変数 NOSTR_NSEC から読む（GitHub の Secrets）。値は、ログにもエラーにも出さない。
 */
import { decode } from 'nostr-tools/nip19';
import { finalizeEvent, getPublicKey } from 'nostr-tools/pure';
import { postRelays } from '../src/bot/posts';
import { makeCtx } from '../src/core/context';
import { badgeTargets, shrineBadgeAddr, shrineBadgeAwardTagSets, shrineBadgeDefinitionTags } from '../src/hatsumode/badge';
import baseConfig from '../src/hatsumode/config';
import { collect, openAt } from '../src/hatsumode/core';
import { makeClock } from '../src/oshogatsu/core';
import { useNodeWebSocket } from './lib/node-ws';
import { printSigned } from './lib/signed';

useNodeWebSocket(); // リレーのプールを読み込む前に差し替える（daily-post.ts と同じ理由）
const { fetchAllEvents, fetchMuted, pool, publish } = await import('../src/nostr/relays');

const arg = (name: string): string | undefined => {
  const a = process.argv.find((x) => x === `--${name}` || x.startsWith(`--${name}=`));
  return a && (a.includes('=') ? a.slice(a.indexOf('=') + 1) : 'true');
};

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
  const nowArg = arg('now');
  const local = arg('local');
  if (local && !/^\d+$/.test(local)) throw new Error('--local はポート番号で指定してください');
  if (nowArg && !dryRun && !local) throw new Error('--now は --dry-run か --local と一緒のときだけ使えます');
  const clock = makeClock(nowArg ? `?now=${nowArg}` : '', true);
  if (nowArg && !clock.faked) throw new Error('--now は 2027-01-02T21:00 の形で指定してください');

  const config = local ? { ...baseConfig, relays: [`ws://localhost:${local}`] } : baseConfig;
  const relays = local ? config.relays : postRelays(config);
  const now = clock.now();
  console.log(`いま ${new Date((now + 9 * 3600) * 1000).toISOString().slice(0, 16)}（日本時間）${dryRun ? ' / 中身の確認だけ' : ''}`);
  if (now < openAt(config)) {
    console.log('まだ始まっていないので、何もしません');
    return;
  }

  const sk = readKey();
  if (!sk && !dryRun) throw new Error('NOSTR_NSEC が登録されていません');
  const keyHex = sk && getPublicKey(sk);
  const organizer = local && keyHex ? keyHex : (decode(config.organizerNpub).data as string);
  if (keyHex && keyHex !== organizer) throw new Error('NOSTR_NSEC の鍵が、設定の organizerNpub と一致しません');

  const ctx = makeCtx(config, '');
  const muted = await fetchMuted(ctx, organizer);
  const events = await fetchAllEvents(ctx);
  const all = collect(ctx, events, now, muted);
  const want = badgeTargets(all);
  console.log(`申し込んだ人 ${all.badge.length}人（うち、お参りずみ ${want.length}人） / 取得した記録 ${events.length}件 / ミュート ${muted.size}件`);
  // 1つも読めないのは、リレーにつながらなかったとき。失敗にして、次の回でもう一度試す
  if (events.length === 0 && !dryRun) throw new Error('記録を1つも読めませんでした');

  // どのリレーにも送れなくても、PC が実行の記録から届けられるよう、最後まで続けてから失敗にする
  const unsent: string[] = [];
  const send = async (kind: number, content: string, tags: string[][], label: string) => {
    console.log(`---- ${label}（kind ${kind}）----`);
    if (content) console.log(content);
    else for (const t of tags) console.log(`  タグ: ${JSON.stringify(t)}`);
    if (dryRun) return;
    const ev = finalizeEvent({ kind, created_at: now, content, tags }, sk!);
    if (!local) printSigned(ev); // PC の relay-run.ts が、日本のリレーに届ける
    const res = await publish(relays, ev);
    console.log(`送信できたリレー: ${res.ok.join(', ') || 'なし'}`);
    for (const f of res.failed) console.log(`送信できなかったリレー: ${f}`);
    if (res.ok.length === 0) unsent.push(label);
  };

  // もう贈った人を調べる。読めないリレーが多いと2回贈ってしまうので、日本のリレー（PC が届ける先）か、2つ以上につながったときだけ進める
  const up = (await Promise.allSettled(relays.map((u) => pool.ensureRelay(u)))).filter((r) => r.status === 'fulfilled').length;
  const need = Math.min(2, relays.length);
  const home = (await Promise.allSettled(config.relays.map((u) => pool.ensureRelay(u)))).some((r) => r.status === 'fulfilled');
  if (!home && up < need) throw new Error(`つながったリレーが ${up} 個だけなので、やめます`);
  const mine = await pool.querySync(relays, { authors: [organizer], kinds: [8], since: openAt(config) }, { maxWait: 8000 });
  const addr = shrineBadgeAddr(config, organizer);
  const already = new Set(mine.filter((e) => e.tags.some((t) => t[0] === 'a' && t[1] === addr)).flatMap((e) => e.tags.filter((t) => t[0] === 'p').map((t) => t[1])));
  const rest = want.filter((pk) => !already.has(pk));
  console.log(`もう贈った人 ${already.size}人 / 今回贈る人 ${rest.length}人`);
  if (rest.length === 0) return;
  await send(30009, '', shrineBadgeDefinitionTags(config), 'バッジの定義');
  for (const tags of shrineBadgeAwardTagSets(config, organizer, rest)) await send(8, '', tags, `バッジの授与（${tags.length - 1}人）`);
  if (unsent.length) throw new Error(`${unsent.join('、')}をどのリレーにも送信できませんでした`);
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
