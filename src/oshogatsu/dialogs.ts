import { npubEncode } from 'nostr-tools/nip19';
import type { Ornament } from '../config/types';
import { dTagFor } from '../core/context';
import { formatJa, formatSlash, nowSec } from '../core/date';
import { rarityLabel } from '../core/gacha';
import { countChars } from '../core/text';
import type { Decoration } from '../core/validate';
import { cachedProfile } from '../nostr/profiles';
import { publish } from '../nostr/relays';
import { signGuarded, type Signer } from '../nostr/signer';
import { clear, h, overlay, shortNpub, toast } from '../ui/dom';
import { muteButtons } from '../ui/mute';
import { openNoteComposer, postNote } from '../ui/share';
import { art, dreamPicture, picture } from './assets';
import { NEW_YEAR, type Fortune } from './config';
import { canDrawOmikuji, drawDream, drawFortune, sleepableNight, sleepsLeft } from './core';
import type { HallStore } from './store';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const nameOf = (pk: string) => cachedProfile(pk)?.name || shortNpub(npubEncode(pk));

const errorText = (signer: Signer, e: unknown) =>
  signer.method !== 'nsec' && e instanceof Error && /timed out|timeout/i.test(e.message)
    ? '署名が届きませんでした。署名アプリを確かめて、もう一度押してください'
    : e instanceof Error
      ? e.message
      : '送信できませんでした';

const tail = (store: HallStore) => {
  const { config, test, tTag } = store.ctx;
  return [test ? `${config.siteUrl}?test=1` : config.siteUrl, `#${tTag}`];
};

/** 記録（kind 31225）を1つ送る */
async function send(store: HallStore, signer: Signer, date: string, tag: [string, string], alt: string, content: string) {
  const { config } = store.ctx;
  const ev = await signGuarded(signer, {
    kind: config.kind,
    created_at: nowSec(),
    content,
    tags: [['d', dTagFor(store.ctx, date)], tag, ['t', store.ctx.tTag], ['alt', alt], ['client', config.title]],
  });
  const res = await publish(config.relays, ev);
  if (res.ok.length === 0) throw new Error('リレーに送信できませんでした。もう一度お試しください');
  store.addEvents([ev]);
}

// ---- 寝る ----

/** 寝言を書いて「おやすみ」→ 夢が浮かぶ */
export function openSleep(store: HallStore, onDone: (night: string) => void) {
  const { config } = store.ctx;
  const signer = store.signer;
  const night = sleepableNight(config, store.now());
  if (!signer || !night) return;
  const max = config.messageMaxChars;
  const box = h('div', { class: 'gacha' });
  let slept = false;
  const { close } = overlay(box, { onClose: () => slept && onDone(night) });

  const ta = h('textarea', { class: 'text', rows: 3, placeholder: '寝言（なくてもOK）' });
  const counter = h('div', { class: 'counter' });
  const post = h('input', { type: 'checkbox', checked: !store.ctx.test });
  const err = h('p', { class: 'error', role: 'alert' });
  const submit = h('button', { class: 'btn primary big' }, 'おやすみ');
  const update = () => {
    const n = countChars(ta.value.trim());
    counter.textContent = `${n} / ${max}`;
    counter.classList.toggle('over', n > max);
    submit.disabled = n > max;
  };
  ta.addEventListener('input', update);
  update();

  submit.addEventListener('click', async () => {
    err.textContent = '';
    if (sleepableNight(config, store.now()) !== night) {
      toast('朝5時をすぎて、日付が変わりました。もう一度押してね', 5000);
      return close();
    }
    const content = ta.value.trim();
    const dream = drawDream(config, signer.pubkey, night);
    submit.disabled = true;
    submit.textContent = signer.method === 'nsec' ? '布団に入っています…' : '署名を待っています…';
    try {
      await send(store, signer, night, ['dream', dream.id], `${config.title} で寝た記録（${formatSlash(night)} 夢：${dream.name}）`, content);
    } catch (e) {
      err.textContent = errorText(signer, e);
      submit.disabled = false;
      submit.textContent = 'おやすみ';
      return;
    }
    slept = true;
    if (post.checked) {
      const left = sleepsLeft(config, store.now(), true);
      const lines = [`おやすみ大広間で寝ました（${formatJa(night)}）`, `「${dream.name}」の夢を見たよ！（${rarityLabel[dream.rarity]}）`];
      if (content) lines.push(`寝言「${content}」`);
      lines.push(left > 0 ? `あと${left}回寝るとお正月` : '起きたらお正月！', ...tail(store));
      postNote(store, signer, lines.join('\n')).catch(() => toast('タイムラインへの投稿はできませんでした（寝た記録は残っています）', 6000));
    }
    await showDream(dream);
  });

  const showDream = async (dream: Ornament) => {
    clear(box);
    box.append(h('div', { class: 'zzz', 'aria-hidden': 'true' }, h('span', {}, 'z'), h('span', {}, 'z'), h('span', {}, 'Z')), h('p', {}, 'すやすや……'));
    await sleep(1800);
    clear(box);
    const left = sleepsLeft(config, store.now(), true);
    box.append(
      h('p', {}, '夢を見ています……'),
      h('div', { class: `reveal r-${dream.rarity}` }, dreamPicture(dream, 128)),
      h('div', { class: 'orn-name big' }, `「${dream.name}」`),
      h('div', { class: `rarity r-${dream.rarity}` }, rarityLabel[dream.rarity]),
      h('p', {}, left > 0 ? `あと${left}回寝るとお正月` : '起きたらお正月！'),
      h('button', { class: 'btn primary big', onclick: () => close() }, '大広間を見る'),
    );
  };

  box.append(h('h2', {}, `${formatJa(night)}の夜`), h('p', {}, '布団に入ると、夢を1つ見られます'), ta, counter, h('label', { class: 'check' }, post, 'タイムラインにも投稿する'), err, submit);
}

// ---- 寝ている人の詳細 ----

export function openSleeper(store: HallStore, d: Decoration) {
  const p = cachedProfile(d.pubkey);
  overlay(
    h(
      'div',
      {},
      h('div', { class: 'detail-head' }, dreamPicture(d.ornament, 72), h('div', {}, h('div', { class: 'orn-name' }, `「${d.ornament.name}」の夢`), h('div', { class: `rarity r-${d.ornament.rarity}` }, `${rarityLabel[d.ornament.rarity]}・${formatJa(d.date)}の夜`))),
      h('div', { class: 'author' }, face(d.pubkey, p?.picture), h('div', { class: 'author-name' }, nameOf(d.pubkey))),
      h('p', { class: 'message' }, d.message ? `「${d.message}」` : 'すやすや……'),
      muteButtons(store, d),
    ),
  );
}

/** 丸い顔。画像がなければ名前の1文字目 */
export function face(pk: string, url = cachedProfile(pk)?.picture): HTMLElement {
  const el = h('span', { class: 'face' }, Array.from(cachedProfile(pk)?.name ?? '')[0] ?? '🐑');
  if (url) {
    const img = h('img', { alt: '', referrerpolicy: 'no-referrer', loading: 'lazy' });
    img.addEventListener('error', () => img.remove());
    img.src = url;
    el.append(img);
  }
  return el;
}

// ---- お正月 ----

const seenKey = (store: HallStore) => `nostr-oshogatsu:sunrise-seen:${store.ctx.tTag}`;

/** お正月に初めて開いたとき、障子が開いて初日の出が見える */
export function maybeSunrise(store: HallStore) {
  const view = art('sunrise');
  const door = (side: 'left' | 'right') => {
    const src = art(`shoji-${side}`);
    return h('div', { class: `shoji ${side}`, style: src ? `background:url("${src}") center/100% 100%` : undefined });
  };
  try {
    if (localStorage.getItem(seenKey(store))) return;
    localStorage.setItem(seenKey(store), '1');
  } catch {
    /* 保存できない端末では毎回出る */
  }
  const { close } = overlay(
    h(
      'div',
      { class: 'sunrise' },
      h('div', { class: 'sunrise-view', 'aria-hidden': 'true' }, ...(view ? [h('img', { class: 'sunrise-img', src: view, alt: '' })] : [h('div', { class: 'sun' }), h('div', { class: 'mountain' })]), door('left'), door('right')),
      h('h2', {}, 'あけましておめでとう！'),
      h('p', {}, `みんなで${store.total}回寝て、お正月になりました`),
      h('button', { class: 'btn primary big', onclick: () => close() }, '起きる'),
    ),
  );
}

const fortunePaper = (f: Fortune) => {
  const paper = art('omikuji/paper');
  return h('div', { class: `paper ${paper ? 'art' : ''}`, style: paper ? `background-image:url("${paper}")` : undefined }, h('div', { class: 'paper-name' }, f.name), h('p', {}, f.text));
};

function myDreams(store: HallStore): HTMLElement {
  const me = store.signer?.pubkey;
  const mine = [...store.byDate.values()].flat().filter((d) => d.pubkey === me).sort((a, b) => (a.date < b.date ? -1 : 1));
  return h(
    'div',
    {},
    h('h3', {}, '見た夢'),
    mine.length ? h('ul', { class: 'dream-list' }, ...mine.map((d) => h('li', {}, dreamPicture(d.ornament, 48), h('span', {}, `${formatSlash(d.date)} ${d.ornament.name}`)))) : h('p', { class: 'muted' }, '今回は夢の記録がありません'),
  );
}

function result(store: HallStore, f: Fortune): HTMLElement {
  const share = () => {
    const n = [...store.byDate.values()].flat().filter((d) => d.pubkey === store.signer?.pubkey).length;
    const lines = ['あけましておめでとう！', `おみくじは「${f.name}」でした`];
    if (n) lines.push(`おやすみ大広間で${n}回寝ました`);
    openNoteComposer(store, 'あけおめ投稿', [...lines, ...tail(store)].join('\n'));
  };
  return h('div', { class: 'gacha' }, h('h2', {}, 'おみくじ'), fortunePaper(f), myDreams(store), h('button', { class: 'btn primary big', onclick: share }, 'あけおめを投稿する'));
}

/** おみくじを引く。もう引いていれば結果を出す */
export function openOmikuji(store: HallStore) {
  const signer = store.signer;
  if (!signer) return;
  const drawn = store.myOmikuji();
  if (drawn) return void overlay(result(store, drawn.fortune));

  const box = h('div', { class: 'gacha' });
  overlay(box);
  const err = h('p', { class: 'error', role: 'alert' });
  const pot = h('div', { class: 'omikuji-pot' }, picture('omikuji/box', '🥢', 160));
  const btn = h('button', { class: 'btn primary big' }, 'おみくじを引く');
  btn.addEventListener('click', async () => {
    err.textContent = '';
    if (!canDrawOmikuji(store.now())) {
      err.textContent = 'おみくじの時間は終わりました';
      return;
    }
    btn.disabled = true;
    btn.textContent = signer.method === 'nsec' ? 'がらがら……' : '署名を待っています…';
    pot.classList.add('turning');
    pot.replaceChildren(picture('omikuji/shake', '🥢', 160));
    const f = drawFortune(store.ctx.config, signer.pubkey);
    try {
      await Promise.all([send(store, signer, NEW_YEAR, ['omikuji', f.id], `${store.ctx.config.title} のおみくじ（${f.name}）`, ''), sleep(1200)]);
      pot.classList.remove('turning');
      pot.replaceChildren(picture('omikuji/folded', '📜', 120));
      await sleep(800);
      box.replaceChildren(...result(store, f).childNodes);
    } catch (e) {
      err.textContent = errorText(signer, e);
      btn.disabled = false;
      btn.textContent = 'おみくじを引く';
      pot.classList.remove('turning');
      pot.replaceChildren(picture('omikuji/box', '🥢', 160));
    }
  });
  box.append(h('h2', {}, 'おみくじ'), pot, err, btn);
}
