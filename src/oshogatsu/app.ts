import type { YearConfig } from '../config/types';
import { makeCtx } from '../core/context';
import { formatJa, formatSlash } from '../core/date';
import { rarityLabel } from '../core/gacha';
import type { Decoration } from '../core/validate';
import { clearLogin, lastMethod } from '../nostr/keystore';
import { restoreNip46 } from '../nostr/nip46';
import { clearNosskey, restoreNosskey } from '../nostr/nosskey';
import { fetchProfiles } from '../nostr/profiles';
import { fetchAllEvents, fetchMuted, subscribeNew } from '../nostr/relays';
import { isOrganizer, setAllowedKinds, setOrganizer } from '../nostr/signer';
import { aboutLink } from '../ui/about';
import { clear, h } from '../ui/dom';
import { openLogin } from '../ui/login';
import { openMuteList } from '../ui/mute';
import { art, dreamPicture, picture } from './assets';
import { NEW_YEAR, peeusaSpots } from './config';
import { canDrawOmikuji, futonOf, isNewYear, makeClock, nightsUntil, omikujiEnd, openAt, propsAt, roomAt, sleepableNight, sleepsLeft } from './core';
import { face, maybeSunrise, nameOf, openOmikuji, openSleep, openSleeper } from './dialogs';
import { PeeusaHunt } from './peeusa';
import { HallStore } from './store';

export function start(config: YearConfig, root: HTMLElement) {
  const ctx = makeCtx(config, location.search);
  const clock = makeClock(location.search, ctx.test);
  const store = new HallStore(ctx, clock.now);
  setAllowedKinds([config.kind, 1]);
  setOrganizer(store.organizerHex);

  const userBar = h('div', { class: 'userbar' });
  const logoSrc = art('logo');
  const logo = h('h1', { class: 'logo' }, logoSrc ? h('img', { class: 'logo-img', src: logoSrc, alt: config.title }) : h('span', { class: 'logo-text' }, h('small', {}, 'もういくつ寝ると'), 'お正月'));
  const count = h('div', { class: 'count' });
  const wall = h('div', { class: 'wall', role: 'group' });
  const hunt = new PeeusaHunt(ctx.tTag);
  const tabs = h('div', { class: 'tabs', role: 'group', 'aria-label': '夜の切り替え' });
  const floor = h('div', { class: 'floor' });
  const sheep = h('div', { class: 'sheep' });
  const action = h('div', { class: 'action' });
  const tatami = art('tatami');
  if (tatami) {
    floor.classList.add('art');
    floor.style.setProperty('--tatami', `url("${tatami}")`);
  }
  const hall = h('div', { class: 'hall' }, wall, tabs, floor);
  root.append(
    ctx.test ? h('div', { class: 'test-banner' }, `テスト用の設定${clock.faked ? `（今＝${clock.faked}）` : ''}。本番のデータとは混ざりません`) : '',
    userBar,
    logo,
    count,
    hall,
    sheep,
    action,
    aboutLink(config, 'hall'),
  );

  /** 見ている夜。null なら「いま」に合わせる */
  let picked: string | null = null;
  const pages = () => [...nightsUntil(config, store.now()), ...(isNewYear(store.now()) ? [NEW_YEAR] : [])];
  const shown = () => {
    const p = pages();
    return picked && p.includes(picked) ? picked : (p[p.length - 1] ?? config.startDate);
  };

  const renderUser = () => {
    clear(userBar);
    const s = store.signer;
    if (!s) return;
    const logout = () => {
      store.signer?.close?.();
      clearLogin();
      clearNosskey();
      store.setSigner(null);
    };
    userBar.append(face(s.pubkey), h('span', { class: 'user-name' }, nameOf(s.pubkey)), isOrganizer(s) ? h('button', { class: 'link', onclick: () => openMuteList(store) }, 'ミュートの一覧') : '', h('button', { class: 'link', onclick: logout }, 'ログアウト'));
  };

  const mineTonight = () => {
    const n = sleepableNight(config, store.now());
    return n ? store.myDecoration(n) : null;
  };

  const renderCount = () => {
    clear(count);
    const now = store.now();
    if (isNewYear(now)) return count.append(h('strong', {}, 'お正月！'), h('div', {}, 'あけましておめでとう'));
    const left = sleepsLeft(config, now, !!mineTonight());
    if (left === 0) return count.append(h('strong', {}, '起きたらお正月！'));
    count.append('あと ', h('strong', {}, String(left)), ' 回寝るとお正月');
  };

  let wallKey = '';
  const renderWall = () => {
    const page = shown();
    // ぺぇうさは、始まる前の部屋にはまだいない
    const open = store.now() >= openAt(config);
    const room = roomAt(config, page, store.now());
    const key = `${page} ${open} ${room}`;
    if (wallKey === key) return;
    wallKey = key;
    hall.dataset.room = room;
    const spot = open ? peeusaSpots.find((s) => s.night === page) : undefined;
    const peeusa = spot && hunt.element(spot);
    const ny = page === NEW_YEAR;
    const list = propsAt(page);
    clear(wall);
    wall.classList.toggle('newyear', ny);
    const bg = art(room);
    wall.style.backgroundImage = bg ? `url("${bg}")` : '';
    wall.setAttribute('aria-label', `大広間${room === 'room-dark' ? '（消灯中）' : ''}。${list.map((p) => p.name).join('、')}があります`);
    if (!bg) wall.append(h('div', { class: 'ph-window' }, h('span', {}, ny ? '🌅' : '🌙')));
    for (const p of list) {
      if (peeusa && spot?.replaces === p.id) {
        wall.append(peeusa);
        continue;
      }
      const src = art(`props/${p.id}`);
      wall.append(h('div', { class: 'prop', style: `left:${p.x}%;bottom:${p.y}%;width:${p.w}%` }, src ? h('img', { class: 'pix', src, alt: '' }) : h('span', { class: 'ph' }, p.emoji)));
    }
    if (peeusa && !spot?.replaces) wall.append(peeusa);
  };

  const renderTabs = () => {
    clear(tabs);
    const cur = shown();
    for (const p of pages())
      tabs.append(
        h('button', { class: `tab ${p === cur ? 'on' : ''}`, 'aria-pressed': String(p === cur), onclick: () => ((picked = p), renderAll()) }, p === NEW_YEAR ? 'お正月' : formatSlash(p)),
      );
  };

  const futon = (d: Decoration) => {
    const kind = futonOf(d.pubkey);
    const src = art(`futon/${kind}`);
    return h(
      'button',
      {
        class: `futon f${kind} ${d.pubkey === store.signer?.pubkey ? 'me' : ''}`,
        'data-pk': d.pubkey,
        'aria-label': `${nameOf(d.pubkey)}さん。${d.ornament.name}（${rarityLabel[d.ornament.rarity]}）の夢`,
        onclick: () => openSleeper(store, d),
      },
      h('span', { class: `bed ${src ? 'art' : ''}`, style: src ? `background-image:url("${src}")` : undefined }, face(d.pubkey)),
      h('span', { class: `dream r-${d.ornament.rarity}` }, dreamPicture(d.ornament, 27)),
      h('span', { class: 'futon-name' }, nameOf(d.pubkey)),
    );
  };

  /** お正月：1回でも寝た人・おみくじを引いた人が、みんな起きている */
  const awake = (pk: string) => {
    const f = store.omikuji.get(pk)?.fortune;
    return h('div', { class: `futon awake ${pk === store.signer?.pubkey ? 'me' : ''}` }, face(pk), h('span', { class: `fortune ${f ? '' : 'none'}` }, f?.name ?? 'おはよう'), h('span', { class: 'futon-name' }, nameOf(pk)));
  };

  const renderFloor = () => {
    clear(floor);
    const page = shown();
    if (!store.loaded) return floor.append(h('p', { class: 'floor-note' }, '大広間を読み込んでいます…'));
    if (page === NEW_YEAR) {
      const all = new Set([...[...store.byDate.values()].flat().map((d) => d.pubkey), ...store.omikuji.keys()]);
      if (!all.size) floor.append(h('p', { class: 'floor-note' }, 'まだだれもいません'));
      for (const pk of all) floor.append(awake(pk));
      loadProfiles([...all]);
      return;
    }
    const list = store.byDate.get(page) ?? [];
    if (store.now() >= openAt(config)) floor.append(h('p', { class: 'floor-note' }, list.length ? `${formatJa(page)}の夜・${list.length}人が寝ています` : `${formatJa(page)}の夜・まだだれも寝ていません`));
    for (const d of list) floor.append(futon(d));
    loadProfiles(list.map((d) => d.pubkey));
  };

  const asked = new Set<string>();
  const loadProfiles = (pks: string[]) => {
    const need = pks.filter((p) => !asked.has(p));
    if (!need.length) return;
    need.forEach((p) => asked.add(p));
    fetchProfiles(config.relays, need).then(renderAll, () => {});
  };

  const renderSheep = () => {
    clear(sheep);
    if (!store.loaded || (!store.total && !isNewYear(store.now()))) return;
    if (isNewYear(store.now())) sheep.append(picture('sheep/newyear', '🐑', 96, '晴れ着のひつじ'));
    else sheep.append(h('div', { class: 'sheep-run', 'aria-hidden': 'true' }, ...['stand', 'jump', 'sleep'].slice(0, Math.min(3, store.total)).map((s) => picture(`sheep/${s}`, '🐑', 48))));
    sheep.append(h('p', {}, 'みんなで数えたひつじ ', h('strong', {}, String(store.total)), ' 匹'));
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
      action.append(h('div', { class: 'big-label' }, '12/26 20:00 スタート！'), remain);
      return;
    }
    const night = sleepableNight(config, now);
    const omikuji = canDrawOmikuji(now);
    if (!night && !omikuji) {
      action.append(h('div', { class: 'big-label' }, 'ご参加ありがとう！'), h('p', {}, '今年もよろしくお願いします'));
      if (store.myOmikuji()) action.append(h('button', { class: 'btn', onclick: () => openOmikuji(store) }, 'おみくじを見る'));
      return;
    }
    if (!store.signer) {
      action.append(h('button', { class: 'btn primary big', onclick: () => openLogin(store) }, 'Nostrでログイン'), h('p', { class: 'small' }, 'ログインしなくても大広間は見られます'));
      return;
    }
    if (!store.loaded) return void action.append(h('p', {}, '読み込み中…'));
    const mine = mineTonight();
    if (omikuji) {
      const drawn = store.myOmikuji();
      action.append(h('button', { class: `btn big ${drawn ? '' : 'primary'}`, onclick: () => openOmikuji(store) }, drawn ? `おみくじを見る（${drawn.fortune.name}）` : 'おみくじを引く'));
      if (night && !mine) action.append(h('p', { class: 'small' }, `まだ寝ていない人はこちら（12/31の分・朝5時まで）`), h('button', { class: 'btn', onclick: () => openSleep(store, afterSleep) }, 'おやすみ'));
      return;
    }
    if (!mine) return void action.append(h('button', { class: 'btn primary big', onclick: () => openSleep(store, afterSleep) }, 'おやすみ（布団に入る）'));
    action.append(
      h('div', { class: 'big-label' }, 'おやすみなさい'),
      h('div', { class: 'mine' }, dreamPicture(mine.ornament, 32), h('span', {}, `「${mine.ornament.name}」の夢を見ています`)),
      h('button', { class: 'btn', onclick: () => afterSleep(mine.date) }, '自分の布団を見る'),
    );
  };

  /** 自分の布団までスクロールする */
  const afterSleep = (night: string) => {
    picked = night;
    renderNow();
    const el = floor.querySelector('.futon.me');
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el?.classList.add('flash');
  };

  const renderNow = () => {
    cancelAnimationFrame(pending);
    renderUser();
    renderCount();
    renderWall();
    renderTabs();
    renderFloor();
    renderSheep();
    renderAction();
    document.body.classList.toggle('is-newyear', shown() === NEW_YEAR);
  };
  let pending = 0;
  const renderAll = () => {
    cancelAnimationFrame(pending);
    pending = requestAnimationFrame(renderNow);
  };
  store.onChange(renderAll);
  let lastSigner: string | null = null;
  store.onChange(() => {
    const pk = store.signer?.pubkey ?? null;
    if (pk && pk !== lastSigner) loadProfiles([pk]);
    lastSigner = pk;
  });

  // 朝5時・お正月・おみくじの締め切りをまたいだら描き直す
  const stateKey = () => [pages().length, store.today(), isNewYear(store.now()), store.now() >= omikujiEnd, roomAt(config, shown(), store.now())].join();
  let state = stateKey();
  setInterval(() => {
    const s = stateKey();
    if (s === state) return;
    const becameNewYear = !state.split(',').includes('true') && isNewYear(store.now());
    state = s;
    picked = null;
    store.recompute();
    renderAll();
    if (becameNewYear && store.loaded) maybeSunrise(store);
  }, 5000);

  if (lastMethod() === 'nip46') {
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
      // テスト用：?test=1&fake=30 で、仮の人をこの画面の中だけで寝かせる（送信しない）
      const fake = Number(new URLSearchParams(location.search).get('fake') ?? 0);
      if (ctx.test && fake > 0) store.addEvents(await (await import('./fake')).fakeEvents(store, Math.min(fake, 200)));
    } finally {
      store.loaded = true;
      store.recompute();
      renderAll();
    }
    if (isNewYear(store.now()) && store.now() < omikujiEnd) maybeSunrise(store);
    subscribeNew(ctx, (e) => store.addEvents([e]));
  })();
}
