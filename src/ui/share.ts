import type { Ornament } from '../config/types';
import { formatJa, nowSec } from '../core/date';
import { rarityLabel } from '../core/gacha';
import { publish } from '../nostr/relays';
import { signGuarded, type Signer } from '../nostr/signer';
import type { Store } from '../store';
import { h, overlay, toast } from './dom';
import type { FinalStats } from './effects';

/** 飾ったことをタイムラインに流すときの、いつもの文 */
export function decoratedNoteText(store: Store, orn: Ornament, date: string, message: string): string {
  const { config } = store.ctx;
  const lines = [`${config.title} に「${orn.name}」を飾ったよ！（${formatJa(date)}・${rarityLabel[orn.rarity]}）`];
  if (message) lines.push(`「${message}」`);
  lines.push(store.ctx.test ? `${config.siteUrl}?test=1` : config.siteUrl, `#${store.ctx.tTag}`);
  return lines.join('\n');
}

/** タイムライン（kind 1）に投稿する。どのリレーにも届かなければ例外 */
export async function postNote(store: Store, signer: Signer, content: string): Promise<void> {
  const note = await signGuarded(signer, { kind: 1, created_at: nowSec(), content, tags: [['t', store.ctx.tTag]] });
  const r = await publish(store.ctx.config.relays, note);
  if (r.ok.length === 0) throw new Error('リレーに送信できませんでした。もう一度お試しください');
}

/** 文面を直してからタイムライン（kind 1）に投稿する画面 */
export function openNoteComposer(store: Store, title: string, initial: string) {
  const ta = h('textarea', { class: 'text', rows: 6 }) as HTMLTextAreaElement;
  ta.value = initial;
  const err = h('p', { class: 'error', role: 'alert' });
  const submit = h('button', { class: 'btn primary' }, '投稿する') as HTMLButtonElement;

  submit.addEventListener('click', async () => {
    const signer = store.signer;
    if (!signer) return;
    const content = ta.value.trim();
    if (!content) return;
    err.textContent = '';
    submit.disabled = true;
    submit.textContent = signer.method === 'nsec' ? '送信しています…' : '署名を待っています…';
    try {
      await postNote(store, signer, content);
      close();
      toast('タイムラインに投稿しました！');
    } catch (e) {
      err.textContent =
        signer.method !== 'nsec' && e instanceof Error && /timed out|timeout/i.test(e.message)
          ? '署名が届きませんでした。署名アプリを確かめて、もう一度押してください'
          : e instanceof Error
            ? e.message
            : '送信できませんでした';
      submit.disabled = false;
      submit.textContent = '投稿する';
    }
  });

  const { close } = overlay(h('div', { class: 'share' }, h('h2', {}, title), h('p', { class: 'muted small' }, '文面は直してから投稿できます'), ta, err, submit));
  ta.focus();
}

/** 完成のお祝い画面から、タイムライン（kind 1）にシェアする。文面は投稿前に直せる */
export function openShare(store: Store, st: FinalStats) {
  const { config } = store.ctx;
  const lines = [`${config.title} のツリーが完成しました！`, `${st.total}個の飾りが集まりました（${st.people}人が参加）`];
  if (st.myDays) lines.push(`わたしは${st.myDays}日参加しました`);
  lines.push(store.ctx.test ? `${config.siteUrl}?test=1` : config.siteUrl, `#${store.ctx.tTag}`);
  openNoteComposer(store, 'Nostrでシェア', lines.join('\n'));
}
