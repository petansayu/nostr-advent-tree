import type { Event } from 'nostr-tools/core';

/**
 * 企画用アカウントのミュートリスト（kind 10000）のうち、サイトが使うもの（公開の部分だけ）。
 *   ["p", <公開鍵>]                         … その人の飾りをすべて消す
 *   ["a", "31225:<公開鍵>:<dタグ>"]         … その人の、その日の飾りだけ消す（メッセージを直しても消えたまま）
 * どちらも同じ Set に入れる（公開鍵は64文字の16進、飾りは「:」を含むので混ざらない）。
 */
export const decorationAddr = (kind: number, pubkey: string, d: string) => `${kind}:${pubkey}:${d}`;

const HEX64 = /^[0-9a-f]{64}$/;

export function isMutedPubkey(v: string) {
  return HEX64.test(v);
}

/** a タグの値が、この企画の飾りの住所か */
export function parseDecorationAddr(v: string, kind: number): { pubkey: string; d: string } | null {
  const m = /^(\d+):([0-9a-f]{64}):(.+)$/.exec(v);
  if (!m || Number(m[1]) !== kind) return null;
  return { pubkey: m[2], d: m[3] };
}

/** ミュートリストから、サイトで使うもの（p と、この企画の飾りの a）を取り出す */
export function mutesFromList(list: Event | undefined, kind: number): Set<string> {
  const out = new Set<string>();
  if (!list) return out;
  for (const t of list.tags) {
    if (t[0] === 'p' && isMutedPubkey(t[1] ?? '')) out.add(t[1]);
    if (t[0] === 'a' && parseDecorationAddr(t[1] ?? '', kind)) out.add(t[1]);
  }
  return out;
}

/** 企画用アカウントの最新のミュートリスト（作者と種類を確かめる） */
export function latestMuteList(events: Event[], organizerHex: string): Event | undefined {
  return events.filter((e) => e.pubkey === organizerHex && e.kind === 10000).sort((a, b) => b.created_at - a.created_at || (a.id < b.id ? -1 : 1))[0];
}
