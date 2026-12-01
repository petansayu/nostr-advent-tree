/**
 * 記事用の、日ごとの数字を CSV に出す（読むだけ。何も送らない）。何度でも実行できる。
 *
 *   npm run stats                      … 開始日から今日（日本時間）まで
 *   npm run stats -- --until=2026-12-23 … この日まで
 *   npm run stats -- --test            … テスト用のタグの飾りで数える
 *
 * 飾りの数え方は、サイトと同じ「有効な飾りの条件」（src/core/validate.ts）。企画用アカウントのミュートも同じく除く。
 * 出力：stats/2026-daily.csv（日ごと）、stats/2026-summary.csv（期間全体）、
 *       stats/2026-attendance.csv（参加したすべての人の枠・参加日数・最長の連続日数）。Excel でそのまま開ける。
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { decode, npubEncode } from 'nostr-tools/nip19';
import { attendanceCsv, attendanceSummaryRows, byTier, computeAttendance } from '../src/core/attendance';
import config from '../src/config/2026';
import { makeCtx } from '../src/core/context';
import { isDateString, jstDateOf, nowSec } from '../src/core/date';
import { computeStats, statsCsv, summaryCsv } from '../src/core/stats';
import { collectDecorations, optsFor } from '../src/core/validate';
import { useNodeWebSocket } from './lib/node-ws';

// daily-post.ts と同じく、ws に差し替えてからリレーのプールを読み込む
useNodeWebSocket();
const { fetchAllEvents, fetchMuted, pool } = await import('../src/nostr/relays');

function arg(name: string): string | true | undefined {
  const a = process.argv.find((x) => x === `--${name}` || x.startsWith(`--${name}=`));
  if (!a) return undefined;
  return a.includes('=') ? a.slice(a.indexOf('=') + 1) : true;
}

const test = !!arg('test');
const now = nowSec();
const untilArg = arg('until');
const until = typeof untilArg === 'string' && untilArg ? untilArg : jstDateOf(now);
if (!isDateString(until)) throw new Error('--until は YYYY-MM-DD で指定してください');

/** 名前（kind 0 の display_name か name） */
async function fetchNames(pubkeys: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const at = new Map<string, number>();
  for (let i = 0; i < pubkeys.length; i += 100) {
    const evs = await pool.querySync(config.relays, { kinds: [0], authors: pubkeys.slice(i, i + 100) }, { maxWait: 6000 });
    for (const e of evs) {
      if ((at.get(e.pubkey) ?? -1) >= e.created_at) continue;
      try {
        const j = JSON.parse(e.content);
        const n = (typeof j.display_name === 'string' && j.display_name) || (typeof j.name === 'string' && j.name) || '';
        if (n) {
          out.set(e.pubkey, String(n).slice(0, 50));
          at.set(e.pubkey, e.created_at);
        }
      } catch {
        /* 名前なし */
      }
    }
  }
  return out;
}

try {
  const ctx = makeCtx(config, test ? '?test=1' : '');
  const org = decode(config.organizerNpub!);
  const muted = await fetchMuted(ctx, org.type === 'npub' ? org.data : null).catch(() => new Set<string>());
  const events = await fetchAllEvents(ctx);
  const byDate = collectDecorations(ctx, events, optsFor(ctx, now, muted));
  const s = computeStats(config, byDate, until);
  if (s.days.length === 0) {
    console.log(`${until} はまだ開始前なので、数えるものがありません`);
  } else {
    const at = new Date((now + 9 * 3600) * 1000).toISOString().replace('T', ' ').slice(0, 16) + '（日本時間）';
    const to = s.days[s.days.length - 1].date;
    const dir = 'stats';
    mkdirSync(dir, { recursive: true });
    const name = `${config.year}${test ? '-test' : ''}`;
    const BOM = '﻿';
    writeFileSync(`${dir}/${name}-daily.csv`, BOM + statsCsv(s));
    const att = computeAttendance(config, byDate, until);
    writeFileSync(`${dir}/${name}-summary.csv`, BOM + summaryCsv(s, { from: config.startDate, to, at }, attendanceSummaryRows(att)));
    const names = await fetchNames(att.attendees.map((x) => x.pubkey));
    writeFileSync(`${dir}/${name}-attendance.csv`, BOM + attendanceCsv(att, names, npubEncode));
    console.log(`数えた期間 ${config.startDate}〜${to}（${at}）/ 読んだイベント ${events.length}件 / ミュート ${muted.size}件`);
    console.log('');
    console.log('日付        飾り  累計  人数  レア  限定');
    for (const d of s.days)
      console.log(`${d.date}  ${String(d.decorations).padStart(4)}  ${String(d.cumulative).padStart(4)}  ${String(d.people).padStart(4)}  ${String(d.rare).padStart(4)}  ${String(d.limited).padStart(4)}`);
    console.log('');
    console.log(`飾りの合計 ${s.total}個 / 期間全体の参加人数 ${s.totalPeople}人 / 毎日参加した人（${s.days.length}日すべて）${s.everyDay}人`);
    console.log(byTier(att).map(({ tier, people }) => `${tier.label} ${people.length}人`).join(' / '));
    console.log(`保存しました: ${dir}/${name}-daily.csv、${dir}/${name}-summary.csv、${dir}/${name}-attendance.csv`);
  }
} finally {
  pool.destroy();
}
