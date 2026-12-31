/**
 * 「おやすみ大広間」の参加記念バッジを贈り、贈ったことを投稿する（GitHub Actions から動かす）。
 *
 *   npx tsx scripts/oshogatsu-badge.ts [--dry-run] [--now=2027-01-02T09:00] [--local=7449]
 *
 *   --dry-run  送らずに中身だけ表示する
 *   --now      「今」を指定（日本時間。--dry-run か --local のときだけ）
 *   --local    このPCの仮のリレー（ws://localhost:番号）だけを使う。送信の確認用。鍵は使い捨てのものでよい
 *
 * 本当に送れるのは、おみくじを締め切った 1/2 の朝5時から。何回動かしても、同じ人に2回贈らず、投稿も1回だけ。
 * 秘密鍵は環境変数 NOSTR_NSEC から読む（GitHub の Secrets）。値は、ログにもエラーにも出さない。
 */
import { decode } from 'nostr-tools/nip19';
import { finalizeEvent, getPublicKey } from 'nostr-tools/pure';
import { postRelays } from '../src/bot/posts';
import { makeCtx } from '../src/core/context';
import { BADGE_FROM, BADGE_POST_KEY, hallBadgeAddr, hallBadgeAwardTagSets, hallBadgeDefinitionTags, hallBadgePost, participants } from '../src/oshogatsu/badge';
import baseConfig from '../src/oshogatsu/config';
import { collect, makeClock } from '../src/oshogatsu/core';
import { HALL_POST_TAG } from '../src/oshogatsu/posts';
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
  if (nowArg && !clock.faked) throw new Error('--now は 2027-01-02T09:00 の形で指定してください');

  const config = local ? { ...baseConfig, relays: [`ws://localhost:${local}`] } : baseConfig;
  const relays = local ? config.relays : postRelays(config);
  const now = clock.now();
  console.log(`いま ${new Date((now + 9 * 3600) * 1000).toISOString().slice(0, 16)}（日本時間）${dryRun ? ' / 中身の確認だけ' : ''}`);
  if (!dryRun && now < BADGE_FROM) {
    console.log('まだおみくじを引ける時間なので、何もしません（贈れるのは 1/2 の朝5時から）');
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
  const people = participants(collect(ctx, events, now, muted));
  console.log(`参加した人 ${people.length}人 / 取得した記録 ${events.length}件 / ミュート ${muted.size}件`);
  if (people.length === 0) {
    // 本当に0人のことはまずないので、読めなかったとみなして失敗にする（予備の回でもう一度試す）
    if (!dryRun) throw new Error('参加した人が見つかりませんでした');
  }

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

  const mine = await pool.querySync(relays, { authors: [organizer], kinds: [1, 8], since: BADGE_FROM - 86400 }, { maxWait: 8000 });
  const addr = hallBadgeAddr(config, organizer);
  const already = new Set(mine.filter((e) => e.kind === 8 && e.tags.some((t) => t[0] === 'a' && t[1] === addr)).flatMap((e) => e.tags.filter((t) => t[0] === 'p').map((t) => t[1])));
  const rest = people.filter((pk) => !already.has(pk));
  if (rest.length > 0 || dryRun) {
    await send(30009, '', hallBadgeDefinitionTags(config), 'バッジの定義');
    for (const tags of hallBadgeAwardTagSets(config, organizer, rest)) await send(8, '', tags, `バッジの授与（${tags.length - 1}人）`);
  } else console.log('参加した人には、もうバッジを贈ってあります');

  if (mine.some((e) => e.kind === 1 && e.tags.some((t) => t[0] === HALL_POST_TAG && t[1] === BADGE_POST_KEY))) console.log('お知らせは、もう投稿済みです');
  else {
    const p = hallBadgePost(config, people.length);
    await send(1, p.content, p.tags, 'お知らせ');
  }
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
