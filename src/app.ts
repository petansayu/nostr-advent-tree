import { npubEncode } from 'nostr-tools/nip19';
import type { YearConfig } from './config/types';
import { canCelebrate, makeCtx, phaseOf } from './core/context';
import { daysBetween, formatJa, jstMidnight, nowSec } from './core/date';
import { rarityLabel } from './core/gacha';
import { growthState } from './core/growth';
import { clearLogin, lastMethod } from './nostr/keystore';
import { restoreNip46 } from './nostr/nip46';
import { clearNosskey, restoreNosskey } from './nostr/nosskey';
import { cachedProfile, fetchProfiles } from './nostr/profiles';
import { fetchAllEvents, fetchMuted, subscribeNew } from './nostr/relays';
import { isOrganizer, setAllowedKinds, setOrganizer } from './nostr/signer';
import { openMuteList } from './ui/mute';
import { myDecorations, openMyList } from './ui/mylist';
import { Store } from './store';
import { aboutLink } from './ui/about';
import { clear, h } from './ui/dom';
import { openEdit, openGacha } from './ui/gacha';
import { attendanceSection } from './ui/attendance';
import { Calendar } from './ui/calendar';
import { announceNewStages, celebrate, Snow } from './ui/effects';
import { openShare } from './ui/share';
import { openLogin } from './ui/login';
import { assetUrl } from './ui/sprites';
import { openTierZoom, spriteImage } from './ui/tierzoom';
import { TreeView, visibleTiers } from './ui/treeview';

export function start(config: YearConfig, root: HTMLElement) {
  const ctx = makeCtx(config, location.search);
  setAllowedKinds([config.kind, 1]);
  const store = new Store(ctx);
  setOrganizer(store.organizerHex);

  // ---- 骨組み ----
  const logoImg = h('img', { class: 'logo-img', alt: config.title, src: assetUrl('logo.png') });
  const logo = h('h1', { class: 'logo' }, logoImg);
  logoImg.addEventListener('error', () => {
    logo.textContent = '';
    logo.append(h('span', { class: 'logo-text' }, 'Nostr Advent Tree'), h('span', { class: 'logo-year' }, String(config.year)));
  });
  const userBar = h('div', { class: 'userbar' });
  const progress = h('div', { class: 'progress' });
  const tree = new TreeView(store, (i) => openTierZoom(store, i));
  const action = h('div', { class: 'action' });
  const calendar = new Calendar(store);
  const help = h(
    'div',
    { class: 'help' },
    h('p', {}, '1日1回参加できます'),
    h('p', {}, '段をタップすると飾りのメッセージが見られます'),
  );
  // スクリーンショット用（?snapshot=YYYY-MM-DD）：ツリーと数だけ。ログイン・ボタン・お知らせ・雪は出さない
  const snap = !!ctx.snapshot;
  // 記事用の画像（?results=1）：12/26 以降（テスト用の設定なら いつでも）、読み込んだらお祝い画面を名前を全部広げて出す
  const results = !snap && new URLSearchParams(location.search).get('results') === '1';
  root.append(
    ctx.test ? h('div', { class: 'test-banner' }, `テスト用の設定${ctx.testDate ? `（今日＝${ctx.testDate}）` : ''}。本番のデータとは混ざりません`) : '',
    userBar,
    logo,
    progress,
    h('div', { class: 'tree-wrap' }, tree.canvas),
    snap ? '' : calendar.el,
    snap ? '' : action,
    snap ? '' : help,
    snap ? '' : aboutLink(config, 'tree'),
  );

  // ---- 表示の更新 ----
  let lastToday = store.today();
  let countdownTimer = 0;

  const renderUser = () => {
    clear(userBar);
    const s = store.signer;
    if (!s) return;
    const p = cachedProfile(s.pubkey);
    const npub = npubEncode(s.pubkey);
    const icon = h('img', { class: 'avatar small', alt: '', referrerpolicy: 'no-referrer', width: 24, height: 24, hidden: !p?.picture });
    if (p?.picture) icon.src = p.picture;
    icon.addEventListener('error', () => (icon.hidden = true));
    userBar.append(
      icon,
      h('span', { class: 'user-name' }, p?.name || `${npub.slice(0, 12)}…`),
      isOrganizer(s) ? h('button', { class: 'link', onclick: () => openMuteList(store) }, 'ミュートの一覧') : '',
      h(
        'button',
        {
          class: 'link',
          onclick: () => {
            store.signer?.close?.();
            clearLogin();
            clearNosskey();
            store.setSigner(null);
          },
        },
        'ログアウト',
      ),
    );
  };

  const renderProgress = () => {
    clear(progress);
    const t = store.today();
    const phase = phaseOf(ctx, t);
    if (phase === 'during') {
      progress.append(h('div', { class: 'date' }, `${formatJa(t)}・${daysBetween(config.startDate, t) + 1}日目`));
    } else if (phase === 'after') {
      progress.append(h('div', { class: 'date' }, '完成！'));
    }
    if (!store.loaded) {
      progress.append(h('div', { class: 'muted' }, 'ツリーを読み込んでいます…'));
      return;
    }
    if (phase === 'before') return;
    if (snap) progress.append(h('div', { class: 'muted' }, `${formatJa(t)} 23:59 の時点`));
    progress.append(h('div', {}, `飾られたオーナメント `, h('strong', {}, String(store.total)), ' 個'));
    const g = growthState(config, store.total, t);
    if (g.next && phase === 'during') progress.append(h('div', { class: 'muted' }, `「${g.next.stage.name}」まであと ${g.next.remaining} 個`));
  };

  /** 自分の「これまでの飾り」。まだ1つもなければ出さない */
  const myListButton = () => (store.signer && myDecorations(store).length ? h('button', { class: 'btn', onclick: () => openMyList(store) }, 'これまでの飾り') : '');

  /** 最終日だけ：「結果を見る」（途中経過）。12/26 以降は別に出す */
  const resultsTodayButton = () =>
    !snap && store.loaded && store.today() === config.endDate ? h('button', { class: 'btn', onclick: () => openResults() }, '結果を見る') : '';

  const renderAction = () => {
    clear(action);
    clearInterval(countdownTimer);
    const t = store.today();
    const phase = phaseOf(ctx, t);
    if (phase === 'before') {
      const remain = h('div', { class: 'countdown' });
      const tick = () => {
        let s = Math.max(0, jstMidnight(config.startDate) - nowSec());
        const d = Math.floor(s / 86400);
        s -= d * 86400;
        const hh = Math.floor(s / 3600);
        s -= hh * 3600;
        const mm = Math.floor(s / 60);
        s -= mm * 60;
        remain.textContent = `あと ${d}日 ${hh}時間 ${mm}分 ${s}秒`;
      };
      tick();
      if (!ctx.testDate) countdownTimer = window.setInterval(tick, 1000);
      action.append(h('div', { class: 'big-label' }, '12/1スタート！'), remain);
      return;
    }
    if (phase === 'after') {
      action.append(
        h('div', { class: 'big-label' }, 'ご参加ありがとう！'),
        h('p', {}, `${store.total}個の飾りで、ツリーが完成しました`),
        snap || !store.loaded ? '' : h('button', { class: 'btn primary', onclick: () => openResults() }, '結果を見る'),
        snap || !store.loaded ? '' : h('div', { class: 'row' }, store.signer ? myListButton() : h('button', { class: 'btn', onclick: () => openLogin(store) }, 'ログインして自分の飾りを見る')),
      );
      return;
    }
    if (!store.signer) {
      action.append(h('button', { class: 'btn primary big', onclick: () => openLogin(store) }, 'Nostrでログイン'), h('p', { class: 'muted small' }, 'ログインしなくてもツリーは見られます'), h('div', { class: 'row' }, resultsTodayButton()));
      return;
    }
    if (!store.loaded) {
      action.append(h('p', { class: 'muted' }, '読み込み中…'));
      return;
    }
    const mine = store.myDecoration(t);
    if (!mine) {
      action.append(h('button', { class: 'btn primary big', onclick: () => openGacha(store, afterDecorate) }, '今日のガチャを引く'), h('div', { class: 'row' }, myListButton(), resultsTodayButton()));
      return;
    }
    action.append(
      h('div', { class: 'big-label' }, '今日は参加済み！'),
      h('div', { class: 'mine' }, spriteImage(mine, 2), h('span', {}, `「${mine.ornament.name}」${rarityLabel[mine.ornament.rarity]}`)),
      h(
        'div',
        { class: 'row' },
        h('button', { class: 'btn', onclick: () => openTierZoom(store, visibleTiers(store) - 1, mine.pubkey) }, '自分の飾りを見る'),
        h('button', { class: 'btn', onclick: () => openEdit(store, () => {}) }, 'メッセージを直す'),
        myListButton(),
        resultsTodayButton(),
      ),
    );
  };

  const scrollToToday = () => {
    const r = tree.canvas.getBoundingClientRect();
    const y = window.scrollY + r.top + r.height * tree.todayRatio() - 80;
    window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
  };
  /** 飾ったあと：自分の飾りが見える所までスクロールして「キラッ」 */
  const afterDecorate = () => {
    const me = store.signer?.pubkey;
    if (!me) return;
    const seed = `${me}:${store.today()}`;
    // 描き直し（requestAnimationFrame）が終わってから位置を調べる
    setTimeout(() => {
      const ratio = tree.ornamentRatio(seed);
      if (ratio === null) return scrollToToday(); // 飾りきれず「+N」に入ったとき
      const r = tree.canvas.getBoundingClientRect();
      const y = window.scrollY + r.top + r.height * ratio - window.innerHeight * 0.4;
      window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
      setTimeout(() => tree.flash(seed), 450);
    }, 120);
  };

  let pending = 0;
  const renderAll = () => {
    cancelAnimationFrame(pending);
    pending = requestAnimationFrame(() => {
      renderUser();
      renderProgress();
      renderAction();
      tree.update();
      if (!snap) phaseOf(ctx, store.today()) === 'before' ? clear(calendar.el) : calendar.update();
      renderEffects();
    });
  };
  store.onChange(renderAll);

  /** 完成のお祝い画面に出す数 */
  const finalStats = () => {
    const people = new Set<string>();
    for (const list of store.byDate.values()) for (const d of list) people.add(d.pubkey);
    const me = store.signer?.pubkey;
    let myDays: number | null = null;
    if (me) myDays = [...store.byDate.values()].filter((list) => list.some((d) => d.pubkey === me)).length;
    return { total: store.total, people: people.size, myDays };
  };

  /** お祝い画面の「Nostrでシェア」。ログインしていなければ先にログイン */
  const shareFinal = () => (store.signer ? openShare(store, finalStats()) : openLogin(store));
  /** お祝い画面（参加の記録つき）。12/25 から「結果を見る」で何度でも */
  const openResults = () => celebrate(finalStats(), shareFinal, attendanceSection(store, { full: results }));

  // 成長演出（目安の数か保証日の早いほう）。初めて出たときはお知らせ
  const snow = new Snow();
  const renderEffects = () => {
    const t = store.today();
    if (snap || phaseOf(ctx, t) === 'before') return snow.set(false);
    const { achieved } = growthState(config, store.total, t);
    snow.set(achieved.some((s) => s.id === 'snow'));
    if (store.loaded && !results) announceNewStages(ctx.tTag, achieved, canCelebrate(ctx), finalStats, shareFinal, () => attendanceSection(store));
  };

  // ログインしたら自分のプロフィールを取得
  let lastSigner: string | null = null;
  store.onChange(() => {
    const pk = store.signer?.pubkey ?? null;
    if (pk && pk !== lastSigner) fetchProfiles(config.relays, [pk]).then(renderUser, () => {});
    lastSigner = pk;
  });

  // 日付が変わったら描き直す
  setInterval(() => {
    const t = store.today();
    if (t !== lastToday) {
      lastToday = t;
      store.recompute();
      renderAll();
    } else if (canCelebrate(ctx)) renderEffects(); // 開いたままの人にも、夜になったらお祝い画面を出す（1回だけ）
  }, 15000);

  // 前回 Nostr Connect でログインしていたら、そのまま続ける
  if (!snap && lastMethod() === 'nip46') {
    const s = restoreNip46();
    if (s) store.setSigner(s);
  }
  // 前回 Nosskey でログインしていたら、覚えた公開鍵で続ける（署名するときに初めて nosskey.app を読み込む）
  if (!snap && lastMethod() === 'nosskey') {
    const s = restoreNosskey();
    if (s) store.setSigner(s);
  }

  renderAll();

  // ---- 読み込み ----
  (async () => {
    try {
      store.muted = await fetchMuted(ctx, store.organizerHex).catch(() => new Set<string>());
      const evs = await fetchAllEvents(ctx);
      store.loaded = true;
      store.addEvents(evs);
      // テスト用：?test=1&fake=200 で、見た目を確かめるための仮の飾りをこの画面の中だけで作る（送信しない）
      const fake = Number(new URLSearchParams(location.search).get('fake') ?? 0);
      if (ctx.test && fake > 0) store.addEvents(await makeFakeEvents(store, Math.min(fake, 1000)));
      // テスト用：?test=1&regulars=12 で、何日も来る仮の人（皆勤賞・いっぱい・まあまあ）を作る（送信しない）
      const regulars = Number(new URLSearchParams(location.search).get('regulars') ?? 0);
      if (ctx.test && regulars > 0) store.addEvents(await makeFakeRegulars(store, Math.min(regulars, 100)));
      store.recompute();
      store.emit();
      if (!snap) requestAnimationFrame(() => requestAnimationFrame(scrollToToday));
      // テスト用：?test=1&celebrate=1 で、完成のお祝い画面を何度でも出す
      if (ctx.test && new URLSearchParams(location.search).get('celebrate') === '1') setTimeout(() => openResults(), 300);
      if (results && (ctx.test || phaseOf(ctx, store.today()) === 'after')) setTimeout(() => openResults(), 300);
    } finally {
      store.loaded = true;
      renderAll();
    }
    if (snap) {
      // 撮る側が待つための印（読み込みが終わってから、画像が描かれるまで少し待つ）
      setTimeout(() => (document.documentElement.dataset.snapshotReady = '1'), 1500);
      return;
    }
    subscribeNew(ctx, (e) => store.addEvents([e]));
  })();
}

/** テスト用の仮の飾り（ランダムな鍵で、今日までの日付に散らばらせる） */
async function makeFakeEvents(store: Store, n: number) {
  const { finalizeEvent, generateSecretKey, getPublicKey } = await import('nostr-tools/pure');
  const { drawOrnament } = await import('./core/gacha');
  const { addDays } = await import('./core/date');
  const { dTagFor } = await import('./core/context');
  const days = Math.max(1, visibleTiers(store));
  const out = [];
  for (let i = 0; i < n; i++) {
    const sk = generateSecretKey();
    const pk = getPublicKey(sk);
    const date = addDays(store.ctx.config.startDate, i % days);
    out.push(
      finalizeEvent(
        {
          kind: store.ctx.config.kind,
          created_at: nowSec() - i,
          content: `テスト${i + 1}`,
          tags: [
            ['d', dTagFor(store.ctx, date)],
            ['ornament', drawOrnament(store.ctx.config, pk, date).id],
            ['t', store.ctx.tTag],
          ],
        },
        sk,
      ),
    );
  }
  return out;
}

/** テスト用の、何日も来る仮の人。4人に1人は皆勤、ほかは日を抜かしながら 10〜24日 */
async function makeFakeRegulars(store: Store, n: number) {
  const { finalizeEvent, generateSecretKey, getPublicKey } = await import('nostr-tools/pure');
  const { drawOrnament } = await import('./core/gacha');
  const { addDays } = await import('./core/date');
  const { dTagFor } = await import('./core/context');
  const { config } = store.ctx;
  const out = [];
  for (let i = 0; i < n; i++) {
    const sk = generateSecretKey();
    const pk = getPublicKey(sk);
    const want = i % 4 === 0 ? 25 : 10 + ((i * 7) % 15);
    const skip = new Set<number>();
    while (25 - skip.size > want) skip.add(Math.floor(Math.random() * 25));
    for (let k = 0; k < 25; k++) {
      if (skip.has(k)) continue;
      const date = addDays(config.startDate, k);
      if (date > store.today()) break;
      out.push(
        finalizeEvent(
          {
            kind: config.kind,
            created_at: nowSec() - k * 60, // テスト用の設定では日付の確認をしないので、未来にならない時刻にする
            content: `常連${i + 1}`,
            tags: [
              ['d', dTagFor(store.ctx, date)],
              ['ornament', drawOrnament(config, pk, date).id],
              ['t', store.ctx.tTag],
            ],
          },
          sk,
        ),
      );
    }
  }
  return out;
}

