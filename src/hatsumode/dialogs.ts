import { npubEncode } from 'nostr-tools/nip19';
import { dTagFor } from '../core/context';
import { formatJa, formatSlash, nowSec } from '../core/date';
import { countChars, graphemes } from '../core/text';
import { cachedProfile } from '../nostr/profiles';
import { isGuest } from './guest';
import { publish } from '../nostr/relays';
import { signGuarded, type Signer } from '../nostr/signer';
import { openLogin } from '../ui/login';
import { jstMidnight } from '../core/date';
import { clear, h, overlay, shortNpub, toast } from '../ui/dom';
import { applyMutes, confirmBox, muteButtons } from '../ui/mute';
import { openNoteComposer, postNote } from '../ui/share';
import { art, picture } from './assets';
import { kakiImage, kakiPicture, kakiReady } from './brush';
import { dataUrlBlob, mikujiImage, shareButton, yumeImage } from './card';
import { GUEST_NAME_MAX, kakiStyles, type KakiStyle } from './config';
import { BADGE_HOUR, BADGE_LAST_HOUR } from './badge';
import { BADGE_KEY, cleanName, cleanText, designOf, drawMikuji, drawYume, guestsMuteAddr, hasInk, kakiKey, mikujiKey, YUME_KEY, type Kaki, type Mikuji, type Yume } from './core';
import { itemEmoji, whatEmoji, whereEmoji, whoEmoji } from './placeholder';
import type { ShrineStore } from './store';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** guest はゲストの呼び名（ゲストのときだけ） */
export const nameOf = (pk: string, guest?: string) => (guest !== undefined ? `${guest}（ゲスト）` : cachedProfile(pk)?.name || shortNpub(npubEncode(pk)));

/** 丸い顔。画像がなければ名前の1文字目 */
export function face(pk: string, guest?: string): HTMLElement {
  if (guest !== undefined) return h('span', { class: 'face guest' }, graphemes(guest)[0] ?? '🐑');
  const p = cachedProfile(pk);
  const el = h('span', { class: 'face' }, Array.from(p?.name ?? '')[0] ?? '🐑');
  if (p?.picture) {
    const img = h('img', { alt: '', referrerpolicy: 'no-referrer', loading: 'lazy' });
    img.addEventListener('error', () => img.remove());
    img.src = p.picture;
    el.append(img);
  }
  return el;
}

const errorText = (signer: Signer, e: unknown) =>
  signer.method !== 'nsec' && e instanceof Error && /timed out|timeout/i.test(e.message)
    ? '署名が届きませんでした。署名アプリを確かめて、もう一度押してください'
    : e instanceof Error
      ? e.message
      : '送信できませんでした';

const tail = (store: ShrineStore) => {
  const { config, test, tTag } = store.ctx;
  return [test ? `${config.siteUrl}?test=1` : config.siteUrl, `#${tTag}`];
};

/** 記録（kind 31225）を1つ送る */
async function send(store: ShrineStore, signer: Signer, key: string, tag: [string, string], alt: string, content = '') {
  const { config } = store.ctx;
  // ゲストの初夢とおみくじは、どこにも送らず、端末の中にだけ残す
  if (isGuest(signer) && !content) {
    store.guests.markDone(signer.guest, key);
    return store.emit();
  }
  const ev = await signGuarded(signer, {
    kind: config.kind,
    created_at: nowSec(),
    content,
    tags: [['d', dTagFor(store.ctx, key)], tag, ...(isGuest(signer) ? [['guest', signer.guest.name]] : []), ['t', store.ctx.tTag], ['alt', alt], ['client', config.title]],
  });
  const res = await publish(config.relays, ev);
  if (res.ok.length === 0) throw new Error('リレーに送信できませんでした。もう一度お試しください');
  store.addEvents([ev]);
}

/** 押すと送って、結果を出すボタン（初夢とおみくじで共通） */
function drawButton(store: ShrineStore, signer: Signer, day: string, label: string, err: HTMLElement, go: () => Promise<void>) {
  const btn = h('button', { class: 'btn primary big' }, label);
  btn.addEventListener('click', async () => {
    err.textContent = '';
    if (store.day() !== day) return void (err.textContent = '日付が変わりました。いったん閉じて、もう一度開いてください');
    btn.disabled = true;
    btn.textContent = signer.method === 'nsec' ? 'おまちください…' : '署名を待っています…';
    try {
      await go();
    } catch (e) {
      err.textContent = errorText(signer, e);
      btn.disabled = false;
      btn.textContent = label;
    }
  });
  return btn;
}

// ---- 初夢 ----

const starText = (n: number) => '★'.repeat(n) + '☆'.repeat(5 - n);
export const yumeText = (y: Yume) => `${y.where}${y.who}${y.what}夢`;

/** 初夢の絵。「どこで」の景色の上に、「だれと」と「なにを」を重ねる */
function yumePicture({ art: [a, b, d] }: Yume): HTMLElement {
  const bg = art(`where/${a}`);
  const part = (dir: string, n: number, emoji: string) => {
    const src = art(`${dir}/${n}`);
    return h('span', { class: `yume-${dir}` }, src ? h('img', { class: 'pix', src, alt: '' }) : h('span', { class: 'ph' }, emoji));
  };
  return h(
    'div',
    { class: 'yume-pic', 'aria-hidden': 'true', style: bg ? `background-image:url("${bg}")` : `--hue:${a * 18}` },
    bg ? '' : h('span', { class: 'yume-where ph' }, whereEmoji[a]),
    part('who', b, whoEmoji[b]),
    part('what', d, whatEmoji[d]),
  );
}

export function yumeCard(y: Yume, reveal = false): HTMLElement {
  const bg = art('yume-card');
  return h(
    'div',
    { class: `yume-card s${y.stars} ${reveal ? 'reveal-lines' : ''} ${bg ? 'art' : ''}`, style: bg ? `background-image:url("${bg}")` : undefined },
    h('div', { class: 'yume-title' }, '今年の初夢'),
    yumePicture(y),
    h('p', {}, h('span', {}, y.where), h('span', {}, y.who), h('span', {}, `${y.what}夢`)),
    h('div', { class: 'yume-stars', 'aria-label': `縁起のよさ 5つ中${y.stars}` }, h('small', {}, '縁起のよさ'), starText(y.stars)),
  );
}

export function openYume(store: ShrineStore) {
  const signer = store.signer;
  if (!signer) return;
  const box = h('div', { class: 'gacha' });
  const show = (y: Yume, reveal: boolean) => {
    clear(box);
    const share = () => openNoteComposer(store, '初夢を投稿する', ['今年の初夢は…', `「${yumeText(y)}」でした！`, `縁起のよさ ${starText(y.stars)}`, ...tail(store)].join('\n'));
    box.append(h('h2', {}, '初夢'), yumeCard(y, reveal));
    if (!store.guest) box.append(h('button', { class: 'btn primary big', onclick: share }, 'タイムラインに投稿する'));
    box.append(shareButton(() => yumeImage(y, store.ctx.config.title), 'hatsuyume-2027.png', `今年の初夢は「${yumeText(y)}」でした！ ${tail(store).join(' ')}`, !!store.guest));
  };
  const mine = store.myYume();
  const day = store.day();
  if (mine) show(mine.yume, false);
  else if (day) {
    const err = h('p', { class: 'error', role: 'alert' });
    const btn = drawButton(store, signer, day, '初夢を見る', err, async () => {
      const y = drawYume(store.ctx.config, signer.pubkey);
      await send(store, signer, YUME_KEY, ['yume', y.id], `${store.ctx.config.title} の初夢（${yumeText(y)}）`);
      box.replaceChildren(h('div', { class: 'sleeper', 'aria-hidden': 'true' }, picture('sheep/sleep', '🐑', 150)), h('p', {}, 'すやすや……'));
      await sleep(1500);
      show(y, true);
    });
    box.append(h('h2', {}, '初夢'), h('div', { class: 'sleeper', 'aria-hidden': 'true' }, picture('sheep/sleep', '🐑', 150)), h('p', {}, '今年の初夢を引きます。引けるのは1人1回だけ！'), err, btn);
  } else return;
  overlay(box);
}

// ---- おみくじ ----

function mikujiPaper(m: Mikuji, date: string): HTMLElement {
  const bg = art('mikuji-paper');
  return h(
    'div',
    { class: `paper ${bg ? 'art' : ''}`, style: bg ? `background-image:url("${bg}")` : undefined },
    h('div', { class: 'paper-date' }, `${formatJa(date)}のおみくじ`),
    h('div', { class: 'paper-text' }, m.text),
    h('div', { class: 'paper-item' }, h('small', {}, 'ラッキーアイテム'), picture(`items/${m.art}`, itemEmoji[m.art], 72), m.item),
  );
}

export function openMikuji(store: ShrineStore) {
  const signer = store.signer;
  const day = store.day();
  if (!signer || !day) return;
  const box = h('div', { class: 'gacha' });
  const show = (m: Mikuji) => {
    clear(box);
    const share = () => openNoteComposer(store, 'おみくじを投稿する', [`${formatJa(day)}のおみくじ`, `「${m.text}」`, `ラッキーアイテム：${m.item}`, ...tail(store)].join('\n'));
    box.append(h('h2', {}, 'おみくじ'), mikujiPaper(m, day), h('p', { class: 'small' }, 'また明日の朝5時から引けます'), store.guest ? '' : h('button', { class: 'btn primary big', onclick: share }, 'タイムラインに投稿する'));
    box.append(shareButton(() => mikujiImage(m, `${formatJa(day)}のおみくじ`, store.ctx.config.title), `omikuji-${day}.png`, `${formatJa(day)}のおみくじ「${m.text}」 ${tail(store).join(' ')}`, !!store.guest));
    if (day === store.ctx.config.endDate) box.querySelector('p.small')?.remove();
  };
  const mine = store.myMikuji(day);
  if (mine) show(mine.mikuji);
  else {
    const err = h('p', { class: 'error', role: 'alert' });
    const pot = h('div', { class: 'omikuji-pot' }, picture('mikuji-box', '🥢', 150));
    const btn = drawButton(store, signer, day, 'おみくじを引く', err, async () => {
      pot.classList.add('turning');
      pot.replaceChildren(picture('mikuji-shake', '🥢', 150));
      const m = drawMikuji(store.ctx.config, signer.pubkey, day);
      try {
        await Promise.all([send(store, signer, mikujiKey(day), ['omikuji', m.id], `${store.ctx.config.title} のおみくじ（${m.text}）`), sleep(1200)]);
      } finally {
        pot.classList.remove('turning');
        pot.replaceChildren(picture('mikuji-box', '🥢', 150));
      }
      pot.replaceChildren(picture('mikuji-folded', '📜', 130));
      await sleep(800);
      show(m);
    });
    box.append(h('h2', {}, 'おみくじ'), pot, err, btn);
  }
  overlay(box);
}

// ---- 絵馬・書き初め ----

export function openWrite(store: ShrineStore, onDone: (k: KakiStyle) => void) {
  const signer = store.signer;
  const day = store.day();
  if (!signer || !day) return;
  const mine = store.myKaki(day);
  if (mine) return openKaki(store, mine);
  if (store.guest && store.guestsHidden) return void overlay(h('div', { class: 'gacha' }, h('h2', {}, '絵馬・書き初め'), h('p', {}, 'いま、ゲストの絵馬・書き初めはお休みしています。'), h('p', {}, '初夢とおみくじは、いつもどおり楽しめます。')));

  let style: KakiStyle = 'ema';
  let done = false;
  const box = h('div', { class: 'gacha' });
  const { close } = overlay(box, { onClose: () => done && onDone(style) });
  const tabs = h('div', { class: 'style-tabs', role: 'group', 'aria-label': '絵馬か書き初めを選ぶ' });
  const preview = h('div', { class: 'preview' });
  const input = h('input', { class: 'text', type: 'text', autocomplete: 'off', 'aria-label': '書く文字' });
  const counter = h('div', { class: 'counter' });
  const post = h('input', { type: 'checkbox', checked: !store.ctx.test });
  const err = h('p', { class: 'error', role: 'alert' });
  const submit = h('button', { class: 'btn primary big' }, '飾る');
  let sending = false;
  let timer = 0;

  // 新しい画像ができてから差し替える（打つたびに消えないように）
  let latest = 0;
  const drawPreview = async () => {
    const n = ++latest;
    const [st, text, design] = [style, cleanText(input.value) || (style === 'ema' ? '願いごと' : '初春'), designOf(signer.pubkey, day)];
    await kakiReady(st, text, design);
    if (n === latest) preview.replaceChildren(kakiPicture(st, text, design));
  };
  const update = () => {
    const { max, hint } = kakiStyles[style];
    const text = cleanText(input.value);
    const n = countChars(text);
    input.placeholder = hint;
    counter.textContent = `${n} / ${max}`;
    counter.classList.toggle('over', n > max);
    submit.disabled = sending || n > max || !hasInk(text);
    preview.classList.toggle('sample', !text);
    clearTimeout(timer);
    timer = window.setTimeout(drawPreview, 200);
  };
  const renderTabs = () =>
    tabs.replaceChildren(
      ...(Object.keys(kakiStyles) as KakiStyle[]).map((s) =>
        h('button', { class: `btn small ${s === style ? 'primary' : ''}`, 'aria-pressed': String(s === style), onclick: () => !sending && ((style = s), renderTabs(), update()) }, `${kakiStyles[s].name}（${kakiStyles[s].max}文字まで）`),
      ),
    );
  input.addEventListener('input', update);
  renderTabs();
  update();

  submit.addEventListener('click', async () => {
    err.textContent = '';
    if (store.day() !== day) return void (err.textContent = '日付が変わりました。文字を控えて、もう一度開いてください');
    const text = cleanText(input.value);
    const { name } = kakiStyles[style];
    sending = input.disabled = submit.disabled = true;
    submit.textContent = signer.method === 'nsec' ? '飾っています…' : '署名を待っています…';
    try {
      await send(store, signer, kakiKey(day), ['style', style], `${store.ctx.config.title} に飾った${name}（${formatSlash(day)}）`, text);
    } catch (e) {
      err.textContent = errorText(signer, e);
      sending = input.disabled = false;
      submit.textContent = '飾る';
      update();
      return;
    }
    done = true;
    if (post.checked && !store.guest) {
      const verb = style === 'ema' ? '絵馬を飾りました' : '書き初めをしました';
      postNote(store, signer, [`ゆるゆる初詣で${verb}（${formatJa(day)}）`, `「${text}」`, ...tail(store)].join('\n')).catch(() => toast('タイムラインへの投稿はできませんでした（作品は飾られています）', 6000));
    }
    close();
  });

  box.append(h('h2', {}, '絵馬・書き初め'), h('p', { class: 'small' }, '1日1枚、どちらかを飾れます。飾ったあとは直せません'), tabs, preview, input, counter, store.guest ? h('p', { class: 'note' }, `「${nameOf('', store.guest.name)}」として飾ります。だれでも見られて、あとから完全には消せません。本名や連絡先は書かないでね`) : h('label', { class: 'check' }, post, 'タイムラインにも投稿する'), err, submit);
}

/** 作品を大きく見る。画像は長押し（右クリック）で保存できる */
export function openKaki(store: ShrineStore, k: Kaki) {
  overlay(
    h(
      'div',
      { class: 'gacha' },
      h('h2', {}, `${formatJa(k.date)}の${kakiStyles[k.style].name}`),
      h('div', { class: 'preview big' }, kakiPicture(k.style, k.message, designOf(k.pubkey, k.date), 4, 2)),
      h('p', { class: 'kaki-text' }, `「${k.message}」`),
      h('div', { class: 'author' }, face(k.pubkey, k.guest), h('div', { class: 'author-name' }, nameOf(k.pubkey, k.guest))),
      k.pubkey === store.signer?.pubkey
        ? shareButton(async () => dataUrlBlob(await kakiImage(k.style, k.message, designOf(k.pubkey, k.date), 6)), `${k.style}-${k.date}.png`, `ゆるゆる初詣で${k.style === 'ema' ? '絵馬を飾りました' : '書き初めをしました'}「${k.message}」 ${tail(store).join(' ')}`, true)
        : '',
      h('p', { class: 'muted small' }, '画像は、長押し（パソコンは右クリック）で保存できます'),
      muteButtons(store, k),
    ),
  );
}

// ---- 参加記念バッジの窓口 ----

export function openBadge(store: ShrineStore) {
  const day = store.day();
  if (!day) return;
  const { config } = store.ctx;
  const box = h('div', { class: 'gacha' });
  const { close } = overlay(box);
  // 最後の夜の分を配ったあとは、翌朝にもう1回だけ贈る
  const last = store.now() >= jstMidnight(config.endDate) + BADGE_HOUR * 3600;
  const when = last ? `1/16の朝${BADGE_LAST_HOUR}時ごろ` : `夜${BADGE_HOUR - 12}時ごろ`;
  const show = () => {
    const parts: (HTMLElement | string)[] = [
      h('h2', {}, '参加記念バッジ'),
      h('img', { class: 'badge-img', src: `${import.meta.env.BASE_URL}hatsumode/badge-256.png`, alt: `${config.title} ${config.year} 参加記念バッジ`, width: 180, height: 180 }),
    ];
    const signer = store.signer;
    if (store.badgeWanted) parts.push(h('p', { class: 'big-label' }, '申し込みました！'), h('p', {}, `${when}に、自動で届きます。`), h('p', { class: 'muted small' }, 'バッジに対応したアプリで受け取ると、プロフィールに飾れます'));
    else {
      parts.push(h('p', {}, 'ほしい人に、お参りの記念バッジを贈ります。'));
      if (!signer) parts.push(h('p', { class: 'small' }, 'もらうには、Nostrでログインしてください'), h('button', { class: 'btn primary big', onclick: () => (close(), openLogin(store)) }, 'Nostrでログイン'));
      else if (store.guest) parts.push(h('p', { class: 'small' }, 'バッジを贈れるのは、Nostrのアカウントでログインした人です。'));
      else if (!store.visited) parts.push(h('p', { class: 'small' }, '初夢・おみくじ・絵馬か書き初めの、どれか1つをしてから、もう一度どうぞ。'));
      else {
        const err = h('p', { class: 'error', role: 'alert' });
        const btn = h('button', { class: 'btn primary big' }, 'バッジをもらう');
        btn.addEventListener('click', async () => {
          err.textContent = '';
          if (!store.day()) return void (err.textContent = '受け付けは終わりました');
          btn.disabled = true;
          btn.textContent = signer.method === 'nsec' ? 'おまちください…' : '署名を待っています…';
          try {
            await send(store, signer, BADGE_KEY, ['badge', 'want'], `${config.title} の参加記念バッジの申し込み`);
            show();
          } catch (e) {
            err.textContent = errorText(signer, e);
            btn.disabled = false;
            btn.textContent = 'バッジをもらう';
          }
        });
        parts.push(h('p', { class: 'small' }, `押すと、${when}に自動で届きます`), err, btn);
      }
    }
    box.replaceChildren(...parts);
  };
  show();
}

// ---- ゲスト参加 ----

/** 名前だけで参加する */
export function openGuest(store: ShrineStore) {
  const { list } = store.guests;
  const input = h('input', { class: 'text', type: 'text', autocomplete: 'off', placeholder: 'よびな（あだ名でOK）', 'aria-label': 'よびな' });
  const counter = h('div', { class: 'counter' });
  const err = h('p', { class: 'error', role: 'alert' });
  const ok = h('button', { class: `btn big ${list.length ? '' : 'primary'}` }, 'はじめる');
  const update = () => {
    const n = countChars(cleanText(input.value));
    counter.textContent = `${n} / ${GUEST_NAME_MAX}`;
    counter.classList.toggle('over', n > GUEST_NAME_MAX);
    ok.disabled = n > GUEST_NAME_MAX || !hasInk(cleanName(input.value));
  };
  input.addEventListener('input', update);
  update();
  const { close } = overlay(
    h(
      'div',
      { class: 'gacha' },
      h('h2', {}, '名前だけで参加'),
      ...(list.length
        ? [
            ...list.map((g) =>
              h('button', { class: 'btn primary big', onclick: () => (store.setSigner(store.guests.resume(g)), close()) }, `「${g.name}」でつづける`),
            ),
            h('h3', {}, 'べつの人がはじめる'),
          ]
        : [h('p', {}, '登録はいりません。よびなを決めると、すぐ始められます')]),
      input,
      counter,
      err,
      ok,
      h('p', { class: 'muted small' }, '記録はこの端末の、このブラウザの中に残ります。ほかの端末には引きつげません'),
    ),
  );
  ok.addEventListener('click', () => {
    try {
      store.setSigner(store.guests.create(cleanName(input.value)));
      close();
    } catch (e) {
      err.textContent = e instanceof Error ? e.message : 'うまくいきませんでした';
    }
  });
}

/** 企画用アカウントだけ：ゲストの作品をまとめて隠す・戻す */
export async function toggleGuests(store: ShrineStore) {
  const tag: ['a', string] = ['a', guestsMuteAddr(store.ctx)];
  if (store.guestsHidden) {
    if (await confirmBox('ゲストの作品を戻しますか？', ['隠していたゲストの作品が、また全部出ます。ゲストもまた飾れるようになります。'], '戻す')) await applyMutes(store, { remove: tag }, 'ゲストの作品を戻しました');
  } else if (await confirmBox('ゲストの作品をすべて隠しますか？', ['ゲストの絵馬と書き初めが、全部出なくなります。新しく飾ることもできなくなります。', 'Nostrの人の作品は、そのままです。あとで、いつでも戻せます。'], 'すべて隠す')) await applyMutes(store, { add: tag }, 'ゲストの作品を隠しました');
}
