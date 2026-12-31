/**
 * 企画用アカウントのプロフィールを、企画に合わせて書き換える（GitHub Actions の、お知らせの投稿の直前に動く）。
 *
 *   npx tsx scripts/account-profile.ts [--dry-run] [--now=2026-12-26T20:00] [--local=7447]
 *
 * オプションの意味は oshogatsu-post.ts と同じ。秘密鍵は環境変数 NOSTR_NSEC から読み、値はログに出さない。
 * 今のプロフィールを読めなかったときは、何も送らない（ほかの項目を消してしまわないため）。
 */
import { decode } from 'nostr-tools/nip19';
import { finalizeEvent, getPublicKey } from 'nostr-tools/pure';
import { postRelays } from '../src/bot/posts';
import { nextProfile, type Profile } from '../src/bot/profile';
import config from '../src/config/2026';
import { useNodeWebSocket } from './lib/node-ws';
import { printSigned } from './lib/signed';

useNodeWebSocket();
const { pool, publish } = await import('../src/nostr/relays');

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
  throw new Error('NOSTR_NSEC の形式が正しくありません');
}

async function main() {
  const dryRun = arg('dry-run') === 'true';
  const nowArg = arg('now');
  const local = arg('local');
  if (local && !/^\d+$/.test(local)) throw new Error('--local はポート番号で指定してください');
  if (nowArg && !dryRun && !local) throw new Error('--now は --dry-run か --local と一緒のときだけ使えます');
  if (nowArg && !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(nowArg)) throw new Error('--now は 2026-12-26T20:00 の形で指定してください');
  const now = nowArg ? Date.parse(`${nowArg}:00+09:00`) / 1000 : Math.floor(Date.now() / 1000);

  // プロフィール専用のリレー（purplepag.es）も使う
  const relays = local ? [`ws://localhost:${local}`] : [...postRelays(config), 'wss://purplepag.es'];
  const sk = readKey();
  if (!sk && !dryRun) throw new Error('NOSTR_NSEC が登録されていません');
  const keyHex = sk && getPublicKey(sk);
  const organizer = local && keyHex ? keyHex : (decode(config.organizerNpub).data as string);
  if (keyHex && keyHex !== organizer) throw new Error('NOSTR_NSEC の鍵が、設定の organizerNpub と一致しません');

  const found = await pool.querySync(relays, { kinds: [0], authors: [organizer] }, { maxWait: 8000 });
  const latest = found.filter((e) => e.pubkey === organizer && e.kind === 0).sort((a, b) => b.created_at - a.created_at)[0];
  if (!latest) throw new Error('今のプロフィールを読めなかったので、何も送りません（あとの回で、もう一度試します）');
  const next = nextProfile(JSON.parse(latest.content) as Profile, now);
  if (!next) {
    console.log('プロフィールは変えなくてよいので、何もしません');
    return;
  }
  console.log(`---- 新しいプロフィール ----\n${JSON.stringify(next, null, 2)}\n--------------`);
  if (dryRun) return;

  const ev = finalizeEvent({ kind: 0, created_at: Math.max(now, latest.created_at + 1), content: JSON.stringify(next), tags: latest.tags }, sk!);
  if (!local) printSigned(ev); // PC の relay-run.ts が、日本のリレーに届ける
  const res = await publish(relays, ev);
  console.log(`送信できたリレー: ${res.ok.join(', ') || 'なし'}`);
  for (const f of res.failed) console.log(`送信できなかったリレー: ${f}`);
  if (res.ok.length === 0) throw new Error('どのリレーにも送信できませんでした（あとの回で、もう一度試します）');
  console.log('プロフィールを変えました');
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
