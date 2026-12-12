import type { Event, EventTemplate } from 'nostr-tools/core';
import { NosskeyIframeClient, NosskeyIframeError } from 'nosskey-iframe';
import type { Signer } from './signer';

/**
 * Nosskey（パスキーで Nostr の鍵を使う仕組み）でのログイン。2026-12-12 ぺぇさん決定。
 * nosskey.app の署名用の画面（iframe）をこのサイトに埋め込み、そこにお願いして署名してもらう。
 * 鍵はこのサイトには来ない。署名してよい kind は、ほかのログインと同じく signGuarded が絞る。
 *
 * Nosskey の決まり（docs/llms/nosskey-iframe-login.md）に合わせている：
 *  - iframe は、Nosskey を使う操作をしたときに初めて作り、ページの中で1つだけ。ログアウトでも消さない
 *  - 公開鍵は、ログインのボタンを押したときだけ聞く。あとは端末に覚えた公開鍵を使う（毎回は聞かない）
 *  - window.nostr は書き換えない
 *
 * 2026-12-12 追加：nosskey.app の画面は、読み込んだあと鍵が見つからないと、タブに戻るたびに
 *   「鍵が見つかりません」を自分で出す。そこで、Nosskey でログインしていない人のページからは消す
 *   （ログインに失敗したとき・ほかの方法でログインしたとき・ログアウトしたとき・頼んでいないのに開いたとき）。
 */

const IFRAME_URL = 'https://nosskey.app/#/iframe';
const READY_TIMEOUT_MS = 15_000;
const K_PUBKEY = 'nostr-advent-tree:nosskey-pubkey';
const HEX = /^[0-9a-f]{64}$/;

let clientPromise: Promise<NosskeyIframeClient> | null = null;
/** 読み込んだ画面を片づける関数（読み込んでいなければ null） */
let teardown: (() => void) | null = null;
/** Nosskey でログインしている（または前回のログインを続けている）か */
let active = false;
/** いまお願いしている最中の数（公開鍵・署名） */
let pending = 0;

/** nosskey.app の画面を消す。次に Nosskey を使うときに、また読み込む */
export function releaseNosskey() {
  teardown?.();
  teardown = null;
  clientPromise = null;
}

async function track<T>(p: Promise<T>): Promise<T> {
  pending++;
  try {
    return await p;
  } finally {
    pending--;
  }
}

function getClient(): Promise<NosskeyIframeClient> {
  clientPromise ??= createClient().catch((e) => {
    clientPromise = null; // 次のクリックでやり直せるように
    throw e;
  });
  return clientPromise;
}

async function createClient(): Promise<NosskeyIframeClient> {
  const overlay = document.createElement('div');
  overlay.className = 'nosskey-overlay';
  document.body.appendChild(overlay);
  const client = new NosskeyIframeClient({ iframeUrl: IFRAME_URL, container: overlay, theme: 'neutral-light', lang: 'ja' });
  // iframe が開いている間だけ、うしろを暗くしてタップを受ける。
  // お願いしていないのに開いたとき（鍵が見つからない案内）は、Nosskey でログインしていなければ画面ごと消す
  const observer = new MutationObserver(() => {
    const open = client.iframe.style.display !== 'none';
    if (open && pending === 0 && !active) return releaseNosskey();
    overlay.classList.toggle('visible', open);
  });
  observer.observe(client.iframe, { attributes: true, attributeFilter: ['style'] });
  teardown = () => {
    observer.disconnect();
    client.destroy();
    overlay.remove();
  };
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Nosskey の画面を読み込めませんでした。通信を確かめて、もう一度お試しください')), READY_TIMEOUT_MS);
      client.ready().then(
        () => (clearTimeout(timer), resolve()),
        (e) => (clearTimeout(timer), reject(e)),
      );
    });
    return client;
  } catch (e) {
    teardown?.();
    teardown = null;
    throw e;
  }
}

/** pubkey・id・sig を付けずに渡す（Nosskey の決まり） */
function unsigned(t: EventTemplate): EventTemplate {
  return { kind: t.kind, created_at: t.created_at, tags: t.tags, content: t.content };
}

function signerFor(pubkey: string): Signer {
  return {
    method: 'nosskey',
    pubkey,
    sign: async (t) => {
      const client = await getClient();
      try {
        const e = (await track(client.signEvent(unsigned(t)))) as Event;
        // nosskey.app でアカウントを切り替えていたら、ここで分かる（signGuarded が止める）
        if (e.pubkey !== pubkey) throw new Error('Nosskey で選んでいるアカウントが、ログインしたときと違います。ログアウトして、もう一度ログインしてください');
        return e;
      } catch (err) {
        throw new Error(nosskeyMessage(err));
      }
    },
  };
}

/** ログインのボタンから呼ぶ（ボタンを押したときだけ公開鍵を聞く） */
export async function nosskeySigner(): Promise<Signer> {
  let pubkey: string;
  try {
    // 読み込みの途中に開く案内も「お願いした」ものとして扱う（ログインの最中は消さない）
    pubkey = await track(getClient().then((client) => client.getPublicKey()));
    if (!HEX.test(pubkey)) throw new Error('公開鍵を取得できませんでした');
  } catch (err) {
    // ログインできなかったら画面を消す（残すと、タブに戻るたびに「鍵が見つかりません」が出る）
    if (!active) releaseNosskey();
    throw new Error(nosskeyMessage(err));
  }
  active = true;
  try {
    localStorage.setItem(K_PUBKEY, pubkey);
  } catch {
    /* 保存できなくても、このページの中ではログインできる */
  }
  return signerFor(pubkey);
}

/** 前回 Nosskey でログインしていたら、覚えた公開鍵で続ける（ここでは iframe を作らない） */
export function restoreNosskey(): Signer | null {
  try {
    const pk = localStorage.getItem(K_PUBKEY);
    if (!pk || !HEX.test(pk)) return null;
    active = true;
    return signerFor(pk);
  } catch {
    return null;
  }
}

/** Nosskey のログインをやめる（ログアウト・ほかの方法でログインしたとき） */
export function clearNosskey() {
  active = false;
  releaseNosskey();
  try {
    localStorage.removeItem(K_PUBKEY);
  } catch {
    /* なにもしない */
  }
}

/** パスキーがまだないときに、nosskey.app へ案内するかどうか */
export const isNoKey = (msg: string) => msg.startsWith(NO_KEY_MSG);
const NO_KEY_MSG = 'Nosskey のパスキーが見つかりませんでした。';

export function nosskeyMessage(err: unknown): string {
  if (err instanceof NosskeyIframeError) {
    switch (err.code) {
      case 'NO_KEY':
        return `${NO_KEY_MSG}nosskey.app でパスキーを作ってから、もう一度お試しください`;
      case 'USER_REJECTED':
        return 'Nosskey で「拒否」が選ばれました';
      case 'RATE_LIMITED':
        return 'うまくいかないことが続いたので、1分ほど待ってからお試しください';
    }
    return `Nosskey でうまくいきませんでした（${err.code}）`;
  }
  if (err instanceof Error && err.message.startsWith('Nosskey iframe request timed out')) return '時間切れになりました。もう一度お試しください';
  return err instanceof Error ? err.message : 'うまくいきませんでした';
}
