import type { YearConfig } from '../config/types';
import { makeCtx } from '../core/context';
import { formatSlash } from '../core/date';
import { clearLogin, lastMethod } from '../nostr/keystore';
import { restoreNip46 } from '../nostr/nip46';
import { clearNosskey, restoreNosskey } from '../nostr/nosskey';
import { fetchProfiles } from '../nostr/profiles';
import { fetchAllEvents, fetchMuted, subscribeNew } from '../nostr/relays';
import { isOrganizer, setAllowedKinds, setOrganizer } from '../nostr/signer';
import { makeClock } from '../oshogatsu/core';
import { aboutLink } from '../ui/about';
import { clear, h } from '../ui/dom';
import { openLogin } from '../ui/login';
import { openMuteList } from '../ui/mute';
import { art, picture } from './assets';
import { kakiPicture } from './brush';
import { props } from './config';
import { closeAt, dayOf, designOf, fireAt, openAt } from './core';
import { face, nameOf, openBadge, openGuest, openKaki, openMikuji, openWrite, openYume, toggleGuests, yumeCard } from './dialogs';
import { ShrineStore } from './store';

type Tab = 'ema' | 'kakizome' | 'yume';
const tabNames: Record<Tab, string> = { ema: '絵馬', kakizome: '書き初め', yume: '初夢' };
const emptySheep: Record<Tab, string> = { ema: 'sheep/draw', kakizome: 'sheep/write', yume: 'sheep/sleep' };
const PAGE = 24;

export function start(config: YearConfig, root: HTMLElement) {
  const ctx = makeCtx(config, location.search);
  const clock = makeClock(location.search, ctx.test);
  let storage: Storage | null = null;
  try {
    storage = window.localStorage;
  } catch {
    /* 保存できない端末では、ページを閉じるまで */
  }
  const store = new ShrineStore(ctx, clock.now, storage);
  setAllowedKinds([config.kind, 1]);
  setOrganizer(store.organizerHex);

  const userBar = h('div', { class: 'userbar' });
  const logoSrc = art('logo');
  const scene = h('div', { class: 'scene' });
  const visitors = h('p', { class: 'visitors' });
  const badge = h('div', { class: 'badge-window' });
  const tabs = h('div', { class: 'tabs', role: 'group', 'aria-label': '見るものを選ぶ' });
  const filter = h('div', { class: 'filter' });
  const wall = h('div', { class: 'wall' });
  const more = h('div', { class: 'more' });
  const action = h('div', { class: 'action' });
  root.append(
    ctx.test ? h('div', { class: 'test-banner' }, `テスト用の設定${clock.faked ? `（今＝${clock.faked}）` : ''}。本番のデータとは混ざりません`) : '',
    userBar,
    h('h1', { class: 'logo' }, logoSrc ? h('img', { class: 'logo-img', src: logoSrc, alt: config.title }) : h('span', { class: 'logo-text' }, config.title)),
    scene,
    visitors,
    badge,
    h('div', { class: 'gallery' }, tabs, filter, wall, more),
    action,
    aboutLink(config, 'shrine'),
  );

  let tab: Tab = 'ema';
  let onlyMine = false;
  let limit = PAGE;

  const renderUser = () => {
    clear(userBar);
    const s = store.signer;
    if (!s) return;
    const logout = () => {
      store.signer?.close?.();
      // ゲストを終わるときは、Nostr のログイン情報には触らない
      if (store.guest) store.guests.leave();
      else {
        clearLogin();
        clearNosskey();
      }
      onlyMine = false;
      store.setSigner(null);
    };
    const guest = store.guest?.name;
    userBar.append(
      face(s.pubkey, guest),
      h('span', { class: 'user-name' }, nameOf(s.pubkey, guest)),
      ...(isOrganizer(s)
        ? [h('button', { class: 'link', onclick: () => toggleGuests(store) }, store.guestsHidden ? 'ゲストを戻す' : 'ゲストを隠す'), h('button', { class: 'link', onclick: () => openMuteList(store) }, 'ミュートの一覧')]
        : []),
      h('button', { class: 'link', onclick: logout }, guest === undefined ? 'ログアウト' : '人をかえる'),
    );
  };

  let sceneKey = '';
  const renderScene = () => {
    const fire = store.now() >= fireAt(config);
    // 焚き上げは、新しい作品から10枚
    const burn = fire ? store.all.kaki.slice(0, 10) : [];
    const day = store.now() < openAt(config) ? config.startDate : dayOf(store.now());
    const key = `${fire}:${day}:${burn.map((k) => k.event.id).join()}`;
    if (key === sceneKey) return;
    sceneKey = key;
    clear(scene);
    scene.classList.toggle('fire', fire);
    const bg = art(fire ? 'shrine-fire' : 'shrine') ?? art('shrine');
    scene.style.backgroundImage = bg ? `url("${bg}")` : '';
    if (!bg)
      scene.append(
        h('div', { class: 'sun', 'aria-hidden': 'true' }),
        h('div', { class: 'curtain', 'aria-hidden': 'true' }),
        h('div', { class: 'hall-ph', 'aria-hidden': 'true' }, h('i', { class: 'roof' }), h('i', { class: 'body' })),
        h('div', { class: 'torii', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('i')),
      );
    // やぐらは、火がついたら火の絵に変わる
    for (const p of props.filter((x) => x.from <= day && day <= x.until && !(fire && x.id === 'yagura'))) {
      const src = art(`props/${p.id}`);
      scene.append(h('div', { class: 'prop', role: 'img', 'aria-label': p.name, style: `left:${p.x}%;bottom:${p.y}%;width:${p.w}%` }, src ? h('img', { class: 'pix', src, alt: '' }) : h('span', { class: 'ph' }, p.emoji)));
    }
    scene.append(h('div', { class: 'scene-sheep' }, picture('sheep/pray', '🐑', 72, '晴れ着のひつじ')));
    if (fire) {
      scene.append(h('div', { class: 'bonfire' }, picture('fire', '🔥', 96, 'どんど焼きの火')));
      burn.forEach((k, i) => {
        const p = kakiPicture(k.style, k.message, designOf(k.pubkey, k.date));
        p.alt = '';
        scene.append(h('div', { class: `burning ${k.style}`, style: `left:${8 + ((i * 37) % 76)}%;animation-delay:${i * 1.3}s` }, p));
      });
    }
  };

  const renderVisitors = () => {
    clear(visitors);
    if (!store.loaded) return visitors.append('境内を読み込んでいます…');
    if (store.now() >= fireAt(config)) visitors.append(h('strong', { class: 'fire-title' }, 'どんど焼き'), h('span', { class: 'fire-note' }, 'みんなの願いが、空へのぼっていきます'));
    const { people, kaki, mikuji } = store.all;
    visitors.append('お参りした人 ', h('strong', {}, String(people.size)), ' 人　作品 ', h('strong', {}, String(kaki.length)), ' 枚　おみくじ ', h('strong', {}, String(mikuji.length)), ' 回');
  };

  /** 参加記念バッジの窓口。参加できる間だけ出す */
  const renderBadge = () => {
    clear(badge);
    if (!store.loaded || !store.day()) return;
    badge.append(
      h(
        'button',
        { class: 'badge-btn', onclick: () => openBadge(store) },
        h('img', { src: `${import.meta.env.BASE_URL}hatsumode/badge-256.png`, alt: '', width: 40, height: 40 }),
        h('span', {}, '参加記念バッジの窓口'),
        h('small', {}, store.badgeWanted ? '申し込みずみ' : 'ほしい人はこちら'),
      ),
    );
  };

  const renderTabs = () => {
    clear(tabs);
    for (const t of Object.keys(tabNames) as Tab[])
      tabs.append(h('button', { class: `tab ${t === tab ? 'on' : ''}`, 'aria-pressed': String(t === tab), onclick: () => ((tab = t), (limit = PAGE), renderAll()) }, tabNames[t]));
    clear(filter);
    if (store.signer) filter.append(h('button', { class: 'link', 'aria-pressed': String(onlyMine), onclick: () => ((onlyMine = !onlyMine), (limit = PAGE), renderAll()) }, onlyMine ? 'みんなの分を見る' : '自分の分だけ見る'));
  };

  const by = (pk: string, date?: string, guest?: string) => h('span', { class: 'by' }, face(pk, guest), h('span', { class: 'by-name' }, nameOf(pk, guest)), date ? h('small', {}, formatSlash(date)) : '');

  /** 作品の一覧。増えたときに画像がちらつかないよう、同じ作品の要素は使い回す */
  const cards = new Map<string, HTMLElement>();
  const renderWall = () => {
    clear(more);
    wall.className = `wall ${tab}`;
    if (!store.loaded) return clear(wall);
    const me = store.signer?.pubkey;
    const pickMine = <T extends { pubkey: string }>(l: T[]) => (onlyMine ? l.filter((x) => x.pubkey === me) : l);
    let nodes: HTMLElement[];
    let total: number;
    let pks: string[];
    if (tab === 'yume') {
      // ゲストの初夢は端末の中だけなので、「自分の分だけ」のときに自分にだけ見せる
      const own = store.guest && store.myYume();
      const all = onlyMine && own ? [own] : pickMine(store.all.yume);
      const list = all.slice(0, limit);
      total = all.length;
      pks = list.map((y) => y.pubkey);
      nodes = list.map((y) => h('div', { class: 'yume-item' }, yumeCard(y.yume), by(y.pubkey, undefined, onlyMine ? store.guest?.name : undefined)));
    } else {
      const all = pickMine(store.all.kaki.filter((k) => k.style === tab));
      const list = all.slice(0, limit);
      total = all.length;
      pks = list.filter((k) => k.guest === undefined).map((k) => k.pubkey);
      nodes = list.map((k) => {
        const el = cards.get(k.event.id) ?? h('button', { class: 'kaki', onclick: () => openKaki(store, k) }, kakiPicture(k.style, k.message, designOf(k.pubkey, k.date)));
        cards.set(k.event.id, el);
        el.querySelector('.by')?.remove();
        el.append(by(k.pubkey, k.date, k.guest));
        el.classList.toggle('me', k.pubkey === me);
        el.setAttribute('aria-label', `${nameOf(k.pubkey, k.guest)}さんの${tabNames[k.style]}「${k.message}」`);
        return el;
      });
    }
    wall.replaceChildren(...(nodes.length ? nodes : [h('div', { class: 'empty' }, picture(emptySheep[tab], '🐑', 96), h('p', {}, onlyMine ? `自分の${tabNames[tab]}は、まだありません` : `${tabNames[tab]}は、まだありません`))]));
    if (total > limit) more.append(h('button', { class: 'btn', onclick: () => ((limit += PAGE), renderAll()) }, `もっと見る（あと${total - limit}）`));
    loadProfiles(pks);
  };

  const asked = new Set<string>();
  const loadProfiles = (pks: string[]) => {
    const need = [...new Set(pks)].filter((p) => !asked.has(p));
    if (!need.length) return;
    need.forEach((p) => asked.add(p));
    fetchProfiles(config.relays, need).then(renderAll, () => {});
  };

  let timer = 0;
  const renderAction = () => {
    clear(action);
    clearInterval(timer);
    const now = store.now();
    if (now < openAt(config)) {
      const remain = h('div', { class: 'countdown' });
      const tick = () => {
        const s = Math.max(0, openAt(config) - store.now());
        remain.textContent = `あと ${Math.floor(s / 86400)}日 ${Math.floor(s / 3600) % 24}時間 ${Math.floor(s / 60) % 60}分 ${s % 60}秒`;
        if (s === 0) renderAll();
      };
      tick();
      timer = window.setInterval(tick, 1000);
      return void action.append(h('div', { class: 'big-label' }, '1/2 朝5:00 スタート！'), remain);
    }
    const day = store.day();
    if (!day) {
      action.append(h('div', { class: 'big-label' }, 'お参りありがとう！'), h('p', { class: 'small' }, '今年もいい年になりますように'));
      if (store.myYume()) action.append(h('button', { class: 'btn', onclick: () => openYume(store) }, '自分の初夢を見る'));
      return;
    }
    if (!store.signer)
      return void action.append(
        h('div', { class: 'joins' }, h('button', { class: 'btn primary', onclick: () => openLogin(store) }, 'Nostrでログイン'), h('button', { class: 'btn', onclick: () => openGuest(store) }, '名前だけで参加')),
        h('p', { class: 'small' }, 'Nostrのアカウントがなくても楽しめます'),
      );
    if (!store.loaded) return void action.append(h('p', {}, '読み込み中…'));
    const item = (icon: string, emoji: string, label: string, done: boolean, note: string, go: () => void) =>
      h('button', { class: `do ${done ? 'done' : ''}`, onclick: go }, h('span', { class: 'do-icon' }, picture(icon, emoji, 34)), h('span', {}, label), h('small', {}, done ? 'できた！' : note));
    action.append(
      h(
        'div',
        { class: 'dos' },
        item('sheep/sleep', '🌙', '初夢', !!store.myYume(), '1回だけ', () => openYume(store)),
        item('mikuji-box', '🥢', 'おみくじ', !!store.myMikuji(day), '今日の分', () => openMikuji(store)),
        item('sheep/write', '🖌️', '絵馬・書き初め', !!store.myKaki(day), '今日の1枚', () => openWrite(store, showMine)),
      ),
    );
  };

  /** 飾った自分の作品までスクロールする */
  const showMine = (style: Tab) => {
    tab = style;
    limit = PAGE;
    renderNow();
    const el = wall.querySelector('.kaki.me');
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el?.classList.add('flash');
  };

  let pending = 0;
  const renderNow = () => {
    cancelAnimationFrame(pending);
    renderUser();
    renderScene();
    renderVisitors();
    renderBadge();
    renderTabs();
    renderWall();
    renderAction();
  };
  const renderAll = () => {
    cancelAnimationFrame(pending);
    pending = requestAnimationFrame(renderNow);
  };
  store.onChange(renderAll);
  let lastSigner: string | null = null;
  store.onChange(() => {
    const pk = store.signer?.pubkey ?? null;
    if (pk && pk !== lastSigner && !store.guest) loadProfiles([pk]);
    lastSigner = pk;
  });

  // 朝5時・どんど焼き・終わりをまたいだら描き直す
  const stateKey = () => [store.day(), store.now() >= fireAt(config), store.now() >= closeAt(config)].join();
  let state = stateKey();
  setInterval(() => {
    if (stateKey() === state) return;
    state = stateKey();
    store.recompute();
    renderAll();
  }, 5000);

  const guest = store.guests.restore();
  if (guest) store.setSigner(guest);
  else if (lastMethod() === 'nip46') {
    const s = restoreNip46();
    if (s) store.setSigner(s);
  } else if (lastMethod() === 'nosskey') {
    const s = restoreNosskey();
    if (s) store.setSigner(s);
  }
  renderAll();

  (async () => {
    try {
      store.muted = await fetchMuted(ctx, store.organizerHex).catch(() => new Set<string>());
      store.addEvents(await fetchAllEvents(ctx));
      // テスト用：?test=1&fake=30 で、仮の人の記録をこの画面の中だけに出す（送信しない）
      const fake = Number(new URLSearchParams(location.search).get('fake') ?? 0);
      if (ctx.test && fake > 0) store.addEvents((await import('./fake')).fakeEvents(store, Math.min(fake, 200)));
    } finally {
      store.loaded = true;
      store.recompute();
      renderAll();
    }
    subscribeNew(ctx, (e) => store.addEvents([e]));
  })();
}
