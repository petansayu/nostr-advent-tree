import { decode } from 'nostr-tools/nip19';
import { decrypt, encrypt } from 'nostr-tools/nip49';
import type { LoginMethod } from './signer';

/**
 * 端末に保存するログイン情報。
 * 暗号化していない秘密鍵は絶対に保存しない（保存するのは NIP-49 の ncryptsec だけ）。
 */
const K_LAST = 'nostr-advent-tree:last-method';
const K_NCRYPTSEC = 'nostr-advent-tree:ncryptsec';
const K_NIP46 = 'nostr-advent-tree:nip46';

function get(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}
function set(k: string, v: string) {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* 保存できない環境では何もしない */
  }
}
function del(k: string) {
  try {
    localStorage.removeItem(k);
  } catch {
    /* noop */
  }
}

export const lastMethod = () => get(K_LAST) as LoginMethod | null;
export const setLastMethod = (m: LoginMethod) => set(K_LAST, m);
export const savedNcryptsec = () => get(K_NCRYPTSEC);

/** NIP-46 の接続情報（このサイト用の接続鍵と接続先。ユーザーの秘密鍵ではない） */
export const loadNip46 = () => get(K_NIP46);
export const saveNip46 = (v: string) => set(K_NIP46, v);
export const clearNip46 = () => del(K_NIP46);

export function saveEncrypted(sk: Uint8Array, password: string) {
  set(K_NCRYPTSEC, encrypt(sk, password, 16, 0x02));
}

/** ログアウト：端末に保存したログイン情報をすべて消す */
export function clearLogin() {
  del(K_LAST);
  del(K_NCRYPTSEC);
  del(K_NIP46);
}

export type ParsedKey = { type: 'nsec'; sk: Uint8Array } | { type: 'ncryptsec'; value: string };

/** 入力された文字列を読む。エラーの文言に入力値を含めない */
export function parseKeyInput(raw: string): ParsedKey {
  const s = raw.trim();
  if (s.startsWith('nsec1')) {
    try {
      const d = decode(s);
      if (d.type === 'nsec') return { type: 'nsec', sk: d.data };
    } catch {
      /* 下で共通のエラー */
    }
    throw new Error('nsec の形式が正しくありません');
  }
  if (s.startsWith('ncryptsec1')) return { type: 'ncryptsec', value: s };
  throw new Error('nsec1… または ncryptsec1… で始まる鍵を入力してください');
}

export function decryptNcryptsec(value: string, password: string): Uint8Array {
  try {
    return decrypt(value, password);
  } catch {
    throw new Error('パスワードが違うか、鍵の形式が正しくありません');
  }
}
