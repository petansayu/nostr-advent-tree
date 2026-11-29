import { npubEncode } from 'nostr-tools/nip19';
import { getPublicKey } from 'nostr-tools/pure';
import {
  decryptNcryptsec,
  lastMethod,
  parseKeyInput,
  saveEncrypted,
  savedNcryptsec,
  setLastMethod,
} from '../nostr/keystore';
import { cachedProfile, fetchProfiles } from '../nostr/profiles';
import { hasNip07, nip07Signer, secretKeySigner } from '../nostr/signer';
import type { Store } from '../store';
import { clear, h, overlay, shortNpub } from './dom';

const KEY_NOTE = `秘密鍵（nsec）は、この画面の中で署名に使うだけで、どこにも送信しません。
・「この端末に保存する」を選ばなければ、ページを閉じると消えます
・保存する場合は、決めたパスワードで暗号化してから保存します
・このサイトが署名するのは、飾りの記録とタイムラインへの投稿だけです
心配な方は、Nostr Connect（NIP-46）でのログインや、サブアカウントでの参加がおすすめです。`;
const PW_NOTE = 'パスワードを忘れたときは、もう一度秘密鍵を入力してログインしなおしてください。';

/** 自動入力・保存の対象にしない、伏せ字の入力欄 */
function secretInput(placeholder: string): HTMLInputElement {
  const name = `f${Math.random().toString(36).slice(2)}`;
  return h('input', {
    type: 'text',
    class: 'secret',
    name,
    placeholder,
    autocomplete: 'off',
    autocorrect: 'off',
    autocapitalize: 'off',
    spellcheck: 'false',
    'data-lpignore': 'true',
    'data-1p-ignore': 'true',
    'data-form-type': 'other',
  });
}

/** 画面を描いてから重い処理（scrypt）をする */
const nextPaint = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 30)));

export function openLogin(store: Store) {
  const box = h('div', { class: 'login' });
  const { close } = overlay(box);
  const err = h('p', { class: 'error', role: 'alert' });
  const showErr = (e: unknown) => (err.textContent = e instanceof Error ? e.message : 'うまくいきませんでした');

  const done = (signer: ReturnType<typeof secretKeySigner>) => {
    store.setSigner(signer);
    setLastMethod(signer.method);
    close();
  };

  // ---- 最初の画面 ----
  const home = () => {
    clear(box);
    err.textContent = '';
    const saved = savedNcryptsec();
    const parts: HTMLElement[] = [];

    const nip07Btn = h(
      'button',
      {
        class: 'btn',
        onclick: async () => {
          err.textContent = '';
          try {
            done(await nip07Signer());
          } catch (e) {
            showErr(e);
          }
        },
      },
      'ブラウザ拡張（NIP-07）でログイン',
    );
    const nip07 = h('div', { class: 'login-opt' }, nip07Btn, !hasNip07() && h('p', { class: 'muted small' }, '拡張機能（nos2x、Alby、Nostoreなど）が入っているブラウザで使えます'));
    const nsec = h('div', { class: 'login-opt' }, h('button', { class: 'btn', onclick: keyForm }, '秘密鍵（nsec）でログイン'));

    if (saved) {
      const pw = h('input', { type: 'password', class: 'text', placeholder: 'パスワード', autocomplete: 'off' });
      const go = async () => {
        err.textContent = '鍵を開いています…';
        await nextPaint();
        try {
          const sk = decryptNcryptsec(saved, pw.value);
          pw.value = '';
          const s = secretKeySigner(sk);
          sk.fill(0);
          done(s);
        } catch (e) {
          showErr(e);
        }
      };
      pw.addEventListener('keydown', (e) => e.key === 'Enter' && go());
      parts.push(h('div', { class: 'login-opt saved' }, h('h3', {}, 'この端末に保存した鍵でログイン'), pw, h('button', { class: 'btn primary', onclick: go }, 'ログイン'), h('p', { class: 'muted small' }, PW_NOTE)));
    }
    if (lastMethod() === 'nsec') parts.push(nsec, nip07);
    else parts.push(nip07, nsec);
    parts.push(h('div', { class: 'login-opt' }, h('p', { class: 'muted small' }, 'Nostr Connect（NIP-46）でのログインは12/3までに追加予定です')));

    box.append(h('h2', {}, 'Nostrでログイン'), ...parts, err);
  };

  // ---- 秘密鍵の入力 ----
  const keyForm = () => {
    clear(box);
    err.textContent = '';
    const key = secretInput('nsec1… または ncryptsec1…');
    const pw = h('input', { type: 'password', class: 'text', placeholder: 'ncryptsec のパスワード', autocomplete: 'off', hidden: true });
    key.addEventListener('input', () => (pw.hidden = !key.value.trim().startsWith('ncryptsec1')));
    const next = async () => {
      err.textContent = '';
      try {
        const parsed = parseKeyInput(key.value);
        let sk: Uint8Array;
        if (parsed.type === 'nsec') sk = parsed.sk;
        else {
          err.textContent = '鍵を開いています…';
          await nextPaint();
          sk = decryptNcryptsec(parsed.value, pw.value);
        }
        key.value = '';
        pw.value = '';
        confirmAccount(sk);
      } catch (e) {
        showErr(e);
      }
    };
    box.append(
      h('h2', {}, '秘密鍵でログイン'),
      key,
      pw,
      h('p', { class: 'note' }, KEY_NOTE),
      err,
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: home }, '戻る'), h('button', { class: 'btn primary', onclick: next }, '次へ')),
    );
    key.focus();
  };

  // ---- このアカウントで合っていますか？ ----
  const confirmAccount = (sk: Uint8Array) => {
    clear(box);
    err.textContent = '';
    const pubkey = getPublicKey(sk);
    const npub = npubEncode(pubkey);
    const icon = h('img', { class: 'avatar', alt: '', referrerpolicy: 'no-referrer', width: 48, height: 48, hidden: true });
    icon.addEventListener('error', () => (icon.hidden = true));
    const name = h('div', { class: 'author-name' }, '読み込み中…');
    const fill = () => {
      const p = cachedProfile(pubkey);
      name.textContent = p?.name || '（名前が見つかりません）';
      if (p?.picture) {
        icon.src = p.picture;
        icon.hidden = false;
      }
    };
    fetchProfiles(store.ctx.config.relays, [pubkey]).then(fill, fill);

    const save = h('input', { type: 'checkbox', id: 'save-key' });
    const pw1 = h('input', { type: 'password', class: 'text', placeholder: 'パスワード（8文字以上）', autocomplete: 'new-password' });
    const pw2 = h('input', { type: 'password', class: 'text', placeholder: 'もう一度', autocomplete: 'new-password' });
    const pwBox = h('div', { class: 'pw-box', hidden: true }, pw1, pw2, h('p', { class: 'muted small' }, PW_NOTE));
    save.addEventListener('change', () => (pwBox.hidden = !save.checked));

    const ok = async () => {
      err.textContent = '';
      if (save.checked) {
        if (pw1.value.length < 8) return showErr(new Error('パスワードは8文字以上にしてください'));
        if (pw1.value !== pw2.value) return showErr(new Error('パスワードが一致しません'));
        err.textContent = '暗号化して保存しています…';
        await nextPaint();
        try {
          saveEncrypted(sk, pw1.value);
        } catch {
          return showErr(new Error('保存できませんでした'));
        }
        pw1.value = pw2.value = '';
      }
      const s = secretKeySigner(sk);
      sk.fill(0);
      done(s);
    };
    const back = () => {
      sk.fill(0);
      keyForm();
    };
    box.append(
      h('h2', {}, 'このアカウントで合っていますか？'),
      h('div', { class: 'author' }, icon, h('div', {}, name, h('div', { class: 'npub' }, shortNpub(npub)))),
      h('label', { class: 'check' }, save, 'この端末に保存する'),
      pwBox,
      err,
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: back }, '戻る'), h('button', { class: 'btn primary', onclick: ok }, 'このアカウントでログイン')),
    );
  };

  home();
}
