import { nowSec } from '../core/date';
import { publish } from '../nostr/relays';
import { signGuarded } from '../nostr/signer';
import type { Store } from '../store';
import { h, overlay, toast } from './dom';
import type { FinalStats } from './effects';

/** 完成のお祝い画面から、タイムライン（kind 1）にシェアする。文面は投稿前に直せる */
export function openShare(store: Store, st: FinalStats) {
  const { config } = store.ctx;
  const lines = [`${config.title} のツリーが完成しました！`, `${st.total}個の飾りが集まりました（${st.people}人が参加）`];
  if (st.myDays) lines.push(`わたしは${st.myDays}日参加しました`);
  lines.push(store.ctx.test ? `${config.siteUrl}?test=1` : config.siteUrl, `#${store.ctx.tTag}`);

  const ta = h('textarea', { class: 'text', rows: 6 }) as HTMLTextAreaElement;
  ta.value = lines.join('\n');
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
      const note = await signGuarded(signer, { kind: 1, created_at: nowSec(), content, tags: [['t', store.ctx.tTag]] });
      const r = await publish(config.relays, note);
      if (r.ok.length === 0) throw new Error('リレーに送信できませんでした。もう一度お試しください');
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

  const { close } = overlay(h('div', { class: 'share' }, h('h2', {}, 'Nostrでシェア'), h('p', { class: 'muted small' }, '文面は直してから投稿できます'), ta, err, submit));
  ta.focus();
}
