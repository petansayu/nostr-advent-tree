/**
 * 企画用アカウントのミュートが、サイトに効いているかを確かめる（読むだけ。何も送らない）。
 *
 *   npx tsx scripts/check-mutes.ts [--npub=npub1...] [--test]
 *
 *   --npub  この人がサイトから消えているかを確かめる
 *   --test  テスト用のタグの飾りで数える
 *
 * サイトが読めるのは、ミュートリスト（kind 10000）の「公開」の部分だけ（人の p タグと、飾りの a タグ）。
 * 非公開（暗号化された部分）に入れたミュートは、サイトには効かない。
 */
import type { Event } from 'nostr-tools/core';
import { decode, npubEncode } from 'nostr-tools/nip19';
import config from '../src/config/2026';
import { makeCtx } from '../src/core/context';
import { nowSec } from '../src/core/date';
import { collectDecorations, optsFor } from '../src/core/validate';
import { isMutedPubkey, latestMuteList, mutesFromList, parseDecorationAddr } from '../src/core/mutes';
import WebSocket from 'ws';

// daily-post.ts と同じく、ws に差し替えてからリレーのプールを読み込む
(globalThis as unknown as { WebSocket: unknown }).WebSocket = WebSocket;
const { fetchAllEvents, pool } = await import('../src/nostr/relays');

function arg(name: string): string | true | undefined {
  const a = process.argv.find((x) => x === `--${name}` || x.startsWith(`--${name}=`));
  if (!a) return undefined;
  return a.includes('=') ? a.slice(a.indexOf('=') + 1) : true;
}

function hexOf(npub: string): string {
  const d = decode(npub.trim());
  if (d.type !== 'npub') throw new Error(`npub の形が正しくありません: ${npub}`);
  return d.data;
}

const jst = (sec: number) => new Date((sec + 9 * 3600) * 1000).toISOString().replace('T', ' ').slice(0, 16) + '（日本時間）';
const short = (hex: string) => {
  const n = npubEncode(hex);
  return `${n.slice(0, 12)}…${n.slice(-6)}`;
};

const ctx = makeCtx(config, arg('test') ? '?test=1' : '');
const organizer = hexOf(config.organizerNpub!);
const targetArg = arg('npub');
const target = typeof targetArg === 'string' && targetArg.trim() ? hexOf(targetArg) : null;

try {
  console.log(`企画用アカウント: ${short(organizer)}`);
  console.log(`リレー: ${config.relays.join(', ')}\n`);

  const list = latestMuteList(await pool.querySync(config.relays, { kinds: [10000], authors: [organizer] }, { maxWait: 8000 }), organizer);
  const siteMutes = mutesFromList(list, config.kind);
  const muted = new Set([...siteMutes].filter(isMutedPubkey));
  const mutedDecos = [...siteMutes]
    .map((v) => ({ v, a: parseDecorationAddr(v, config.kind) }))
    .filter((x) => x.a && x.a.d.startsWith(`${ctx.dPrefix}:`))
    .map((x) => ({ v: x.v, pubkey: x.a!.pubkey, date: x.a!.d.slice(ctx.dPrefix.length + 1) }));

  if (!list) {
    console.log('■ ミュートリストが見つかりません。');
    console.log('  企画用アカウントで、まだだれもミュートしていないか、ミュートリストがこのリレーに届いていません。');
  } else {
    console.log(`■ ミュートリスト（最終更新 ${jst(list.created_at)}）`);
    console.log(`  サイトに効く「公開」のミュート: 人 ${muted.size}人 / 飾り ${mutedDecos.length}個`);
    if (list.content.trim()) {
      console.log('  ※ 非公開（暗号化）のミュートも入っています。非公開の分はサイトには効きません。');
      console.log('    サイトから消したい人は、アプリで「公開」のミュートにしてください。');
    }
    const others = list.tags.filter((t) => !siteMutes.has(t[1] ?? '')).length;
    if (others > 0) console.log(`  ※ サイトでは使わないミュート（言葉・スレッドなど）が${others}件あります。`);
  }

  // 名前（kind 0）
  const names = new Map<string, string>();
  const want = [...muted, ...mutedDecos.map((x) => x.pubkey), ...(target ? [target] : [])];
  if (want.length > 0) {
    const profs = await pool.querySync(config.relays, { kinds: [0], authors: want }, { maxWait: 6000 });
    const latest = new Map<string, Event>();
    for (const e of profs) if (!latest.has(e.pubkey) || e.created_at > latest.get(e.pubkey)!.created_at) latest.set(e.pubkey, e);
    for (const [pk, e] of latest) {
      try {
        const j = JSON.parse(e.content);
        const n = (typeof j.display_name === 'string' && j.display_name) || (typeof j.name === 'string' && j.name) || '';
        if (n) names.set(pk, String(n).slice(0, 30));
      } catch {
        /* 名前なし */
      }
    }
  }

  // ミュートした人の飾り（ミュートしなければ数えられていたもの）
  const events = await fetchAllEvents(ctx);
  const all = collectDecorations(ctx, events, optsFor(ctx, nowSec(), new Set()));
  const countOf = (pk: string) => [...all.values()].reduce((n, l) => n + l.filter((d) => d.pubkey === pk).length, 0);

  if (muted.size > 0) {
    console.log('\n■ 公開のミュートに入っている人（サイトに表示されません）');
    for (const pk of muted) console.log(`  - ${names.get(pk) ?? '（名前なし）'}  ${short(pk)}  飾り ${countOf(pk)}個がサイトから消えています`);
  }

  if (mutedDecos.length > 0) {
    console.log('\n■ 公開のミュートに入っている飾り（サイトに表示されません）');
    for (const x of mutedDecos) console.log(`  - ${names.get(x.pubkey) ?? '（名前なし）'}  ${short(x.pubkey)}  ${x.date} の飾り`);
  }

  if (target) {
    console.log(`\n■ 確かめたい人: ${names.get(target) ?? '（名前なし）'}  ${short(target)}`);
    const tDecos = mutedDecos.filter((x) => x.pubkey === target);
    if (tDecos.length > 0) console.log(`  （${tDecos.map((x) => x.date).join('、')} の飾りは、飾りごとミュートされています）`);
    if (muted.has(target)) console.log(`  → 公開のミュートに入っています。サイトには表示されません（飾り ${countOf(target)}個）。`);
    else {
      console.log('  → 公開のミュートに入っていません。サイトに表示されます。');
      console.log(`    この人の飾り: ${countOf(target)}個`);
      if (list?.content.trim()) console.log('    非公開のミュートに入れている場合は、サイトには効きません。「公開」でミュートしなおしてください。');
    }
  }
} finally {
  pool.destroy();
}
