import type { Event, EventTemplate } from 'nostr-tools/core';
import { finalizeEvent, getPublicKey, verifyEvent } from 'nostr-tools/pure';

export type LoginMethod = 'nip07' | 'nsec' | 'nip46' | 'nosskey';

export interface Signer {
  method: LoginMethod;
  pubkey: string;
  /** 生の署名。直接呼ばず signGuarded を通すこと */
  sign(t: EventTemplate): Promise<Event>;
  /** 接続を閉じる（NIP-46） */
  close?: () => Promise<void> | void;
}

/** このサイトが署名してよい kind。これ以外は署名しない */
let allowedKinds: number[] = [1];
export function setAllowedKinds(kinds: number[]) {
  allowedKinds = [...kinds];
}

/**
 * 例外：企画用アカウントでログインしているときだけ、ミュートリスト（kind 10000）にも署名する
 * （サイト上で荒らしを消すため。ぺぇさん決定）。ほかの人のときは、いままでどおり署名しない。
 */
export const MUTE_LIST_KIND = 10000;
let organizerPubkey: string | null = null;
export function setOrganizer(hex: string | null) {
  organizerPubkey = hex;
}
export const isOrganizer = (signer: Signer | null) => !!signer && !!organizerPubkey && signer.pubkey === organizerPubkey;

/** 署名は必ずこの関数を通す */
export async function signGuarded(signer: Signer, t: EventTemplate): Promise<Event> {
  const ok = allowedKinds.includes(t.kind) || (t.kind === MUTE_LIST_KIND && isOrganizer(signer));
  if (!ok) throw new Error('この種類のイベントには署名しません');
  const e = await signer.sign(t);
  if (e.pubkey !== signer.pubkey || e.kind !== t.kind || !verifyEvent(e)) throw new Error('署名が正しくありません');
  return e;
}

// ---- NIP-07 ----

interface Nip07 {
  getPublicKey(): Promise<string>;
  signEvent(t: EventTemplate): Promise<Event>;
}
const nip07 = (): Nip07 | undefined => (window as unknown as { nostr?: Nip07 }).nostr;

export const hasNip07 = () => !!nip07();

export async function nip07Signer(): Promise<Signer> {
  const n = nip07();
  if (!n) throw new Error('ブラウザ拡張が見つかりません');
  const pubkey = await n.getPublicKey();
  if (!/^[0-9a-f]{64}$/.test(pubkey)) throw new Error('公開鍵を取得できませんでした');
  return { method: 'nip07', pubkey, sign: (t) => n.signEvent(t) };
}

// ---- 秘密鍵（メモリの中だけに置く） ----

export function secretKeySigner(sk: Uint8Array): Signer {
  const key = new Uint8Array(sk); // 呼び出し元の配列とは切り離す
  const pubkey = getPublicKey(key);
  return { method: 'nsec', pubkey, sign: async (t) => finalizeEvent(t, key) };
}
