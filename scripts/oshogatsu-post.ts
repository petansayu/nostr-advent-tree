/**
 * 「おやすみ大広間」の1日1回のお知らせを、企画用アカウントで投稿する（GitHub Actions から動かす）。
 *
 *   npx tsx scripts/oshogatsu-post.ts [--dry-run] [--now=2026-12-28T21:00] [--local=7447]
 *
 *   --dry-run  投稿せずに文面だけ表示する
 *   --now      「今」を指定（日本時間。--dry-run か --local のときだけ）
 *   --local    このPCの仮のリレー（ws://localhost:番号）だけを使う。送信の確認用。鍵は使い捨てのものでよい
 *
 * 秘密鍵は環境変数 NOSTR_NSEC から読む（GitHub の Secrets）。値は、ログにもエラーにも出さない。
 */
import { decode } from 'nostr-tools/nip19';
import { finalizeEvent, getPublicKey } from 'nostr-tools/pure';
import { withImages } from '../src/bot/images';
import { postRelays } from '../src/bot/posts';
import { makeCtx } from '../src/core/context';
import { jstMidnight } from '../src/core/date';
import baseConfig from '../src/oshogatsu/config';
import { collect, makeClock } from '../src/oshogatsu/core';
import { buildHallPost, counts, dueDate, HALL_POST_TAG, POST_IMAGES } from '../src/oshogatsu/posts';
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
  if (nowArg && !clock.faked) throw new Error('--now は 2026-12-28T21:00 の形で指定してください');

  const config = local ? { ...baseConfig, relays: [`ws://localhost:${local}`] } : baseConfig;
  const relays = local ? config.relays : postRelays(config);
  const now = clock.now();
  const date = dueDate(config, now);
  console.log(`いま ${new Date((now + 9 * 3600) * 1000).toISOString().slice(0, 16)}（日本時間）${dryRun ? ' / 文面の確認だけ' : ''}`);
  if (!date) {
    console.log('お知らせを出す時間ではないので、何もしません');
    return;
  }

  const sk = readKey();
  if (!sk && !dryRun) throw new Error('NOSTR_NSEC が登録されていません');
  const keyHex = sk && getPublicKey(sk);
  const organizer = local && keyHex ? keyHex : (decode(config.organizerNpub).data as string);
  if (keyHex && keyHex !== organizer) throw new Error('NOSTR_NSEC の鍵が、設定の organizerNpub と一致しません');

  // 同じ日に2回投稿しない
  if (!dryRun) {
    const filter = { kinds: [1], authors: [organizer], since: jstMidnight(date) - 3600 };
    const mine = await pool.querySync(relays, filter, { maxWait: 8000 });
    if (mine.some((e) => e.tags.some((t) => t[0] === HALL_POST_TAG && t[1] === date))) {
      console.log(`${date} の分はもう投稿済みなので、何もしません`);
      return;
    }
  }

  const ctx = makeCtx(config, '');
  const muted = await fetchMuted(ctx, organizer).catch(() => new Set<string>());
  const events = await fetchAllEvents(ctx);
  const n = counts(collect(ctx, events, now, muted));
  console.log(`ひつじ ${n.sheep}匹 / ${n.people}人 / 取得した記録 ${events.length}件 / ミュート ${muted.size}件`);

  const { content, tags } = withImages(baseConfig.siteUrl, buildHallPost(config, date, n), POST_IMAGES[date] ?? []);
  console.log(`---- 文面 ----\n${content}\n--------------`);
  if (dryRun) return;

  const ev = finalizeEvent({ kind: 1, created_at: now, content, tags: [['t', config.tTag], [HALL_POST_TAG, date], ...tags] }, sk!);
  if (!local) printSigned(ev); // PC の relay-run.ts が、日本のリレーに届ける
  const res = await publish(relays, ev);
  console.log(`送信できたリレー: ${res.ok.join(', ') || 'なし'}`);
  for (const f of res.failed) console.log(`送信できなかったリレー: ${f}`);
  if (res.ok.length === 0) throw new Error('どのリレーにも送信できませんでした（あとの回で、もう一度試します）');
  console.log(`投稿しました: ${ev.id}`);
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
