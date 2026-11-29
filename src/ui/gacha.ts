import type { Ornament } from '../config/types';
import { dTagFor } from '../core/context';
import { formatJa, formatSlash, nowSec } from '../core/date';
import { drawOrnament, rarityLabel } from '../core/gacha';
import { countChars } from '../core/text';
import { publish } from '../nostr/relays';
import { signGuarded } from '../nostr/signer';
import type { Store } from '../store';
import { clear, h, overlay, toast } from './dom';
import { assetUrl } from './sprites';
import { spriteImage } from './tierzoom';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** ガチャ → メッセージ入力 → 飾る */
export function openGacha(store: Store, onDecorated: () => void) {
  const signer = store.signer;
  if (!signer) return;
  const box = h('div', { class: 'gacha' });
  const { close } = overlay(box);

  const start = () => {
    const date = store.today();
    const orn = drawOrnament(store.ctx.config, signer.pubkey, date);
    clear(box);
    const machine = h('div', { class: 'machine' }, h('img', { class: 'machine-img', src: assetUrl('gacha.png'), alt: 'ガチャマシン', width: 200, height: 200 }));
    const btn = h('button', { class: 'btn primary big' }, 'ハンドルを回す');
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      machine.classList.add('turning');
      await sleep(1200);
      machine.classList.remove('turning');
      // カプセルの色でレア度が分かる（銀＝ノーマル、水色＝レア、金＝限定）
      const capsule = h(
        'button',
        { class: `capsule r-${orn.rarity}`, 'aria-label': 'カプセルを開ける' },
        h('img', { src: assetUrl(`capsule-${orn.rarity}.png`), alt: '', width: 64, height: 64 }),
      );
      machine.append(capsule);
      btn.textContent = 'カプセルをタップして開けよう';
      const open = () => reveal(orn, date);
      capsule.addEventListener('click', open);
      btn.disabled = false;
      btn.onclick = open;
    });
    box.append(h('h2', {}, `${formatJa(date)}のガチャ`), machine, btn);
  };

  const reveal = (orn: Ornament, date: string) => {
    clear(box);
    box.append(
      h('div', { class: `reveal r-${orn.rarity}` }, spriteImage({ ornament: orn }, 5)),
      h('div', { class: 'orn-name big' }, `「${orn.name}」`),
      h('div', { class: `rarity r-${orn.rarity}` }, rarityLabel[orn.rarity]),
      h('button', { class: 'btn primary big', onclick: () => messageForm(store, orn, date, false, box, close, start, onDecorated) }, 'メッセージを書く'),
    );
  };

  start();
}

/** メッセージを直す（今日の分だけ） */
export function openEdit(store: Store, onDone: () => void) {
  const date = store.today();
  const mine = store.myDecoration(date);
  if (!mine) return;
  const box = h('div', { class: 'gacha' });
  const { close } = overlay(box);
  messageForm(store, mine.ornament, date, true, box, close, close, onDone, mine.message);
}

function messageForm(
  store: Store,
  orn: Ornament,
  date: string,
  edit: boolean,
  box: HTMLElement,
  close: () => void,
  restart: () => void,
  onDone: () => void,
  initial = '',
) {
  const { config } = store.ctx;
  const max = config.messageMaxChars;
  clear(box);
  const ta = h('textarea', { class: 'text', rows: 3, placeholder: 'メッセージ（なくてもOK）' });
  ta.value = initial;
  const counter = h('div', { class: 'counter' });
  // テスト用の設定では、タイムラインに流れないよう最初はOFF
  const post = h('input', { type: 'checkbox', id: 'post-k1', checked: !store.ctx.test });
  const err = h('p', { class: 'error', role: 'alert' });
  const submit = h('button', { class: 'btn primary big' }, edit ? '直す' : '飾る');
  const update = () => {
    const n = countChars(ta.value);
    counter.textContent = `${n} / ${max}`;
    counter.classList.toggle('over', n > max);
    submit.disabled = n > max;
  };
  ta.addEventListener('input', update);
  update();

  submit.addEventListener('click', async () => {
    const signer = store.signer;
    if (!signer) return;
    err.textContent = '';
    if (store.today() !== date) {
      toast(edit ? '日付が変わったので、直せなくなりました' : '日付が変わりました。もう一度引いてね', 5000);
      return edit ? close() : restart();
    }
    const content = ta.value.trim();
    if (countChars(content) > max) return;
    submit.disabled = true;
    submit.textContent = signer.method === 'nsec' ? '送信しています…' : '署名を待っています…';
    try {
      const ev = await signGuarded(signer, {
        kind: config.kind,
        created_at: nowSec(),
        content,
        tags: [
          ['d', dTagFor(store.ctx, date)],
          ['ornament', orn.id],
          ['t', store.ctx.tTag],
          ['alt', `${config.title} の飾り（${formatSlash(date)} ${orn.name}）`],
          ['client', 'Nostr Advent Tree'],
        ],
      });
      const res = await publish(config.relays, ev);
      if (res.ok.length === 0) throw new Error('リレーに送信できませんでした。もう一度お試しください');
      store.addEvents([ev]);

      if (!edit && post.checked) {
        const lines = [`${config.title} に「${orn.name}」を飾ったよ！（${formatJa(date)}・${rarityLabel[orn.rarity]}）`];
        if (content) lines.push(`「${content}」`);
        lines.push(store.ctx.test ? `${config.siteUrl}?test=1` : config.siteUrl, `#${store.ctx.tTag}`);
        try {
          const note = await signGuarded(signer, { kind: 1, created_at: nowSec(), content: lines.join('\n'), tags: [['t', store.ctx.tTag]] });
          const r = await publish(config.relays, note);
          if (r.ok.length === 0) toast('タイムラインへの投稿はできませんでした（飾りは付いています）');
        } catch {
          toast('タイムラインへの投稿はできませんでした（飾りは付いています）');
        }
      }
      close();
      toast(edit ? 'メッセージを直しました' : 'ツリーに飾りました！');
      onDone();
    } catch (e) {
      err.textContent =
        signer.method !== 'nsec' && e instanceof Error && /timed out|timeout/i.test(e.message)
          ? '署名が届きませんでした。署名アプリを確かめて、もう一度押してください'
          : e instanceof Error
            ? e.message
            : '送信できませんでした';
      submit.disabled = false;
      submit.textContent = edit ? '直す' : '飾る';
    }
  });

  box.append(
    h(
      'div',
      { class: 'detail-head' },
      spriteImage({ ornament: orn }, 3),
      h('div', {}, h('div', { class: 'orn-name' }, `「${orn.name}」`), h('div', { class: `rarity r-${orn.rarity}` }, `${rarityLabel[orn.rarity]}・${formatJa(date)}`)),
    ),
    ta,
    counter,
    edit ? '' : h('label', { class: 'check' }, post, 'タイムラインにも投稿する'),
    err,
    submit,
  );
  ta.focus();
}
