/**
 * 企画用アカウントの毎日のお知らせを投稿する（GitHub Actions から定期実行）。
 *
 *   npx tsx scripts/daily-post.ts [--dry-run] [--slot=morning|noon|evening] [--date=YYYY-MM-DD] [--test]
 *
 *   --dry-run  投稿せずに文面だけ表示する
 *   --slot     時間帯を指定（なければ日本時間の時刻から決める）
 *   --date     「今日」を指定（--dry-run のときだけ）
 *   --test     テスト用のタグの飾りで数える（--dry-run のときだけ）
 *
 *   --article-url=URL  記事のURLを、この実行のときだけ指定（--dry-run のときだけ。文面の確認用）
 *   --resend   その時間帯がもう投稿済みでも、もう一度投稿する（文を直したとき用。--slot と一緒のときだけ）。
 *              前の投稿は消えずに残り、新しい投稿が1つ増える
 *
 * 秘密鍵は環境変数 NOSTR_NSEC から読む（GitHub の Secrets）。コードや設定には書かない。
 * 記事のURLは環境変数 ARTICLE_URL から読む（GitHub の Variables）。空なら今までどおりの文面。
 * 秘密鍵の値は、ログにもエラーにも出さない。
 */
import type { Event } from 'nostr-tools/core';
import { decode } from 'nostr-tools/nip19';
import { finalizeEvent, getPublicKey } from 'nostr-tools/pure';
import { buildPost, normalizeArticleUrl, postRelays, POST_TAG, postKey, slotForHour, type Slot } from '../src/bot/posts';
import config from '../src/config/2026';
import { makeCtx, phaseOf } from '../src/core/context';
import { addDays, isDateString, jstDateOf, jstMidnight, nowSec } from '../src/core/date';
import { collectDecorations, optsFor, totalCount } from '../src/core/validate';
import { useNodeWebSocket } from './lib/node-ws';

// Node 22 の組み込み WebSocket は、接続に失敗すると nostr-tools と組み合わせて無限ループになるため、ws を使う。
// リレーのプールは読み込んだ時点の WebSocket を使うので、先に差し替えてから読み込む。
useNodeWebSocket();
const { fetchAllEvents, fetchMuted, pool, publish } = await import('../src/nostr/relays');
const POST_RELAYS = postRelays(config);

/** 各リレーにつながるか（ログ用） */
async function checkRelays() {
  for (const url of POST_RELAYS) {
    try {
      await pool.ensureRelay(url, { connectionTimeout: 8000 });
      console.log(`リレー ${url}: 接続OK`);
    } catch {
      console.log(`リレー ${url}: 接続できません`);
    }
  }
}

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

function readKey(): Uint8Array | null {
  const raw = (process.env.NOSTR_NSEC ?? '').trim();
  if (!raw) return null;
  try {
    const d = decode(raw);
    if (d.type === 'nsec') return d.data;
  } catch {
    /* 下で共通のエラー（値は出さない） */
  }
  fail('NOSTR_NSEC の形式が正しくありません（nsec1… を登録してください）');
}

function npubToHex(npub: string): string | null {
  if (!npub) return null;
  try {
    const d = decode(npub);
    return d.type === 'npub' ? d.data : null;
  } catch {
    return null;
  }
}

async function main() {
  const dryRun = arg('dry-run') === 'true';
  const dateArg = arg('date');
  const test = arg('test') === 'true';
  const articleArg = arg('article-url');
  if ((dateArg || test || articleArg) && !dryRun) fail('--date・--test・--article-url は --dry-run と一緒のときだけ使えます');
  const resend = arg('resend') === 'true';
  if (dateArg && !isDateString(dateArg)) fail('--date は YYYY-MM-DD で指定してください');

  const now = nowSec();
  const ctx = makeCtx(config, test ? '?test=1' : '');
  const date = dateArg ?? jstDateOf(now);
  const jstHour = new Date((now + 9 * 3600) * 1000).getUTCHours();
  const slotArg = arg('slot');
  if (slotArg && !['morning', 'noon', 'evening'].includes(slotArg)) fail('--slot は morning / noon / evening のどれか');
  const slot = (slotArg as Slot | undefined) ?? slotForHour(jstHour);
  if (resend && !slotArg) fail('もう一度投稿するときは、時間帯（morning / noon / evening）を選んでください');

  console.log(`日付 ${date}（日本時間 ${jstHour}時台）/ 時間帯 ${slot}${dryRun ? ' / 文面の確認だけ' : ''}${test ? ' / テスト用のタグ' : ''}${resend ? ' / 投稿済みでも、もう一度投稿する' : ''}`);

  if (phaseOf(ctx, date) !== 'during') {
    console.log(`開催期間（${config.startDate}〜${config.endDate}）の外なので、何もしません`);
    return;
  }

  await checkRelays();
  const sk = readKey();
  if (!sk && !dryRun) fail('NOSTR_NSEC が登録されていません');
  const keyHex = sk ? getPublicKey(sk) : null;
  const configHex = npubToHex(config.organizerNpub);
  if (config.organizerNpub && !configHex) console.warn('注意: 設定の organizerNpub が読めません');
  if (keyHex && configHex && keyHex !== configHex) fail('NOSTR_NSEC の鍵が、設定の organizerNpub と一致しません');
  const organizer = configHex ?? keyHex;

  // 同じ時間帯に2回投稿しない
  const key = postKey(date, slot);
  if (organizer && !dryRun) {
    const mine = await pool.querySync(POST_RELAYS, { kinds: [1], authors: [organizer], since: jstMidnight(date) - 3600 }, { maxWait: 8000 });
    if (mine.some((e) => e.tags.some((t) => t[0] === POST_TAG && t[1] === key))) {
      if (!resend) {
        console.log(`${key} はもう投稿済みなので、何もしません`);
        return;
      }
      console.log(`${key} はもう投稿済みですが、「もう一度投稿する」が選ばれているので投稿します（前の投稿は残ります）`);
    }
  }

  // 飾りの数（サイトと同じ判定）
  const muted = await fetchMuted(ctx, organizer).catch(() => new Set<string>());
  const events = await fetchAllEvents(ctx);
  const total = totalCount(collectDecorations(ctx, events, optsFor(ctx, now, muted)));
  const dayAgo = now - 86400;
  const totalDayAgo = totalCount(
    collectDecorations(
      ctx,
      events.filter((e: Event) => e.created_at <= dayAgo),
      optsFor(ctx, dayAgo, muted),
    ),
  );
  console.log(`有効な飾り ${total}個（24時間前 ${totalDayAgo}個）/ 取得したイベント ${events.length}件 / ミュート ${muted.size}件`);

  // 記事のURL（12/24・12/25 だけ文面に入る）。形がおかしいときは入れずに、今までどおりの文面で投稿する
  const rawArticle = articleArg && articleArg !== 'true' ? articleArg : process.env.ARTICLE_URL;
  const articleUrl = normalizeArticleUrl(rawArticle);
  if ((rawArticle ?? '').trim() && !articleUrl) console.warn('注意: ARTICLE_URL の形が正しくないので、記事のリンクは入れません（https:// で始まるURLを1つだけ）');
  console.log(`記事のURL: ${articleUrl ?? '（なし）'}`);

  const content = buildPost({ config, date, slot, total, totalDayAgo, articleUrl }, addDays(date, -1));
  console.log('---- 文面 ----');
  console.log(content);
  console.log('--------------');
  if (dryRun) return;

  const ev = finalizeEvent(
    { kind: 1, created_at: nowSec(), content, tags: [['t', config.tTag], [POST_TAG, key]] },
    sk!,
  );
  const res = await publish(POST_RELAYS, ev);
  console.log(`送信できたリレー: ${res.ok.join(', ') || 'なし'}`);
  for (const f of res.failed) console.log(`送信できなかったリレー: ${f}`);
  if (res.ok.length === 0) fail('どのリレーにも送信できませんでした（同じ時間帯のあとの回で、もう一度試します）');
  console.log(`投稿しました: ${ev.id}`);
}

main()
  .catch((e) => fail(e instanceof Error ? e.message : '不明なエラー'))
  .finally(() => {
    pool.destroy();
    process.exit(process.exitCode ?? 0);
  });
