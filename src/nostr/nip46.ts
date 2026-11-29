import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';
import { BunkerSigner, createNostrConnectURI, parseBunkerInput, type BunkerPointer } from 'nostr-tools/nip46';
import { generateSecretKey, getPublicKey } from 'nostr-tools/pure';
import type { YearConfig } from '../config/types';
import { clearNip46, loadNip46, saveNip46 } from './keystore';
import type { Signer } from './signer';

/**
 * NIP-46（Nostr Connect）。署名はAmberや鍵管理サービスなど、別のアプリで行う。
 * この端末に保存するのは「このサイト用の接続鍵」と接続先だけで、ユーザーの秘密鍵は持たない。
 */
const TIMEOUT = 30_000; // 署名に30秒かかったらあきらめて、やり直せるようにする
const PERMS = ['sign_event:31225', 'sign_event:1'];

interface Saved {
  client: string; // このサイト用の接続鍵（hex）
  bp: BunkerPointer;
  pubkey: string;
}

function wrap(bunker: BunkerSigner, pubkey: string): Signer {
  return {
    method: 'nip46',
    pubkey,
    sign: (t) => bunker.signEvent(t),
    close: () => bunker.close(),
  };
}

const params = { timeout: TIMEOUT, onauth: (url: string) => window.open(url, '_blank', 'noopener') };

async function finish(bunker: BunkerSigner, clientSk: Uint8Array): Promise<Signer> {
  const pubkey = await bunker.getPublicKey();
  if (!/^[0-9a-f]{64}$/.test(pubkey)) throw new Error('公開鍵を取得できませんでした');
  saveNip46(JSON.stringify({ client: bytesToHex(clientSk), bp: bunker.bp, pubkey } satisfies Saved));
  return wrap(bunker, pubkey);
}

/** bunker:// のURLで接続する */
export async function connectBunker(config: YearConfig, input: string): Promise<Signer> {
  const s = input.trim();
  if (!s.startsWith('bunker://')) throw new Error('bunker:// で始まるURLを貼り付けてください');
  const bp = await parseBunkerInput(s);
  if (!bp || bp.relays.length === 0) throw new Error('bunker:// のURLが正しくありません');
  const clientSk = generateSecretKey();
  const bunker = BunkerSigner.fromBunker(clientSk, bp, params);
  try {
    await bunker.connect({ name: config.title, url: config.siteUrl });
    return await finish(bunker, clientSk);
  } catch (e) {
    await bunker.close().catch(() => {});
    throw e instanceof Error && /timed out|timeout/i.test(e.message)
      ? new Error('署名アプリから返事がありませんでした。アプリを開いて、もう一度お試しください')
      : new Error('接続できませんでした。URLと署名アプリを確かめてください');
  }
}

/**
 * nostrconnect:// のURIを作り、署名アプリから接続されるのを待つ。
 * onUri で QRコードやリンクを表示する。abort で待つのをやめる。
 */
export async function waitNostrConnect(config: YearConfig, onUri: (uri: string) => void, abort: AbortSignal): Promise<Signer> {
  const clientSk = generateSecretKey();
  const secret = bytesToHex(generateSecretKey()).slice(0, 16);
  const uri = createNostrConnectURI({
    clientPubkey: getPublicKey(clientSk),
    relays: config.relays,
    secret,
    perms: PERMS,
    name: config.title,
    url: config.siteUrl,
  });
  onUri(uri);
  const bunker = await BunkerSigner.fromURI(clientSk, uri, params, abort);
  return finish(bunker, clientSk);
}

/** 前回の接続を使ってログインしたままにする（ネットワークには、署名するときに初めてつなぐ） */
export function restoreNip46(): Signer | null {
  const raw = loadNip46();
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as Saved;
    if (!/^[0-9a-f]{64}$/.test(s.pubkey) || !s.bp?.relays?.length) throw new Error();
    return wrap(BunkerSigner.fromBunker(hexToBytes(s.client), s.bp, { ...params, skipSwitchRelays: true }), s.pubkey);
  } catch {
    clearNip46();
    return null;
  }
}
