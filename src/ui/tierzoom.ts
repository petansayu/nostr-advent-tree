import { npubEncode } from 'nostr-tools/nip19';
import { formatJa } from '../core/date';
import { growthState } from '../core/growth';
import { rarityLabel } from '../core/gacha';
import type { Decoration } from '../core/validate';
import { cachedProfile, fetchProfiles } from '../nostr/profiles';
import type { Store } from '../store';
import { h, overlay, shortNpub } from './dom';
import { phaseOf } from '../core/context';
import { muteButtons } from './mute';
import { decoratedNoteText, openNoteComposer } from './share';
import { onSpritesChanged, sprite } from './sprites';
import { drawDynamic, drawTreeImage, W } from './tree';
import { currentGeometry, tierInfo, toTierDraw } from './treeview';

const PAD = 16;

/** スプライトを拡大表示する小さなキャンバス */
export function spriteImage(d: Decoration | { ornament: Decoration['ornament'] }, scale: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 24;
  c.className = 'sprite';
  c.style.width = c.style.height = `${24 * scale}px`;
  const g = c.getContext('2d')!;
  const draw = () => {
    g.clearRect(0, 0, 24, 24);
    g.drawImage(sprite(d.ornament), 0, 0, 24, 24);
  };
  // まだ仮の絵なら、本物の画像が届いたときに描き直す
  if (!(sprite(d.ornament) instanceof HTMLImageElement)) onSpritesChanged(draw);
  draw();
  return c;
}

/** 段の拡大表示（2倍）。その日の帯のまわりを切り抜いて、飾りはその帯の分だけ描く */
export function openTierZoom(store: Store, index: number, focusPubkey?: string) {
  const geo = currentGeometry(store);
  if (!geo || !geo.bands[index]) return;
  const band = geo.bands[index];
  const info = tierInfo(store, geo, index);
  const lights = growthState(store.ctx.config, store.total, store.today()).achieved.some((s) => s.id === 'lights');
  const state = { geo, tiers: [toTierDraw(store, info)], starLit: false, lights, presents: false, snowman: false, aurora: false }; // 拡大表示は帯のまわりだけなので、根元のプレゼント・雪だるま・オーロラは描かない
  const xs = band.slots.map((p) => p.x);
  const cropX = Math.max(0, Math.floor(Math.min(band.left, ...xs) - PAD));
  const CW = Math.min(W - cropX, Math.ceil(Math.max(band.right, ...xs) + PAD) - cropX);
  const cropY = Math.max(0, Math.floor(band.top - PAD));
  const H = Math.ceil(band.bottom + PAD) - cropY;
  const canvas = document.createElement('canvas');
  canvas.width = CW;
  canvas.height = H;
  canvas.className = 'zoom-canvas';
  canvas.style.width = `${CW * 2}px`;
  canvas.style.height = `${H * 2}px`;
  const g = canvas.getContext('2d')!;
  let alive = true;
  const frame = () => {
    if (!alive) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, CW, H);
    g.translate(-cropX, -cropY);
    drawTreeImage(g, geo);
    drawDynamic(g, state, performance.now(), false, index);
    setTimeout(() => requestAnimationFrame(frame), 125);
  };

  canvas.addEventListener('click', (ev) => {
    const r = canvas.getBoundingClientRect();
    const x = ((ev.clientX - r.left) / r.width) * CW + cropX;
    const y = ((ev.clientY - r.top) / r.height) * H + cropY;
    let best = -1,
      bestD = 14 * 14;
    band.slots.forEach((p, k) => {
      if (!info.layout.slots[k]) return;
      const dx = p.x - x,
        dy = p.y - y,
        d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = k;
      }
    });
    if (best >= 0) openDetail(store, info.layout.slots[best]!);
  });

  const scroller = h('div', { class: 'zoom-scroll' }, canvas);
  const count = info.layout.slots.filter(Boolean).length + info.layout.overflow.length;
  const body = h(
    'div',
    { class: 'tier-zoom' },
    h('h2', {}, `${formatJa(info.date)}の段`),
    h('p', { class: 'muted' }, count === 0 ? 'まだ飾りがありません' : `${count}個の飾り。飾りをタップするとメッセージが見られます`),
    scroller,
  );
  if (info.layout.overflow.length > 0) {
    const list = h('div', { class: 'overflow-list' });
    for (const d of info.layout.overflow)
      list.append(h('button', { class: 'overflow-item', onclick: () => openDetail(store, d) }, spriteImage(d, 2), h('span', {}, d.ornament.name)));
    body.append(h('h3', {}, `ほか${info.layout.overflow.length}個`), list);
  }
  overlay(body, { onClose: () => (alive = false), className: 'wide' });
  frame();
  requestAnimationFrame(() => {
    scroller.scrollLeft = (scroller.scrollWidth - scroller.clientWidth) / 2;
  });

  // プロフィールはこの段の分をまとめて取得
  const all = [...info.layout.slots.filter((d): d is Decoration => !!d), ...info.layout.overflow];
  fetchProfiles(store.ctx.config.relays, all.map((d) => d.pubkey)).catch(() => {});
  if (focusPubkey) {
    const mine = all.find((d) => d.pubkey === focusPubkey);
    if (mine) openDetail(store, mine);
  }
}

/** 飾りの詳細 */
export function openDetail(store: Store, d: Decoration) {
  const npub = npubEncode(d.pubkey);
  const icon = h('img', { class: 'avatar', alt: '', referrerpolicy: 'no-referrer', width: 40, height: 40 });
  const name = h('div', { class: 'author-name' }, '');
  const fill = () => {
    const p = cachedProfile(d.pubkey);
    name.textContent = p?.name || shortNpub(npub);
    if (p?.picture) {
      icon.src = p.picture;
      icon.hidden = false;
    } else icon.hidden = true;
  };
  icon.addEventListener('error', () => (icon.hidden = true));
  fill();
  fetchProfiles(store.ctx.config.relays, [d.pubkey]).then(fill, () => {});

  const body = h(
    'div',
    { class: 'detail' },
    h(
      'div',
      { class: 'detail-head' },
      spriteImage(d, 3),
      h(
        'div',
        {},
        h('div', { class: 'orn-name' }, `「${d.ornament.name}」`),
        h('div', { class: `rarity r-${d.ornament.rarity}` }, `${rarityLabel[d.ornament.rarity]}・${formatJa(d.date)}`),
      ),
    ),
    h('div', { class: 'author' }, icon, h('div', {}, name, h('div', { class: 'npub' }, shortNpub(npub)))),
    h('p', { class: 'message' }, d.message || '（メッセージなし）'),
    h('a', { class: 'btn small', href: `https://pyon-nostr.vercel.app/${npub}`, target: '_blank', rel: 'noopener noreferrer' }, 'プロフィールを見る'),
    muteButtons(store, d),
  );
  // 自分の今日の飾りだけ：タイムラインに投稿し直せる（飾ったときの投稿に失敗したときや、メッセージを直したあと）
  const me = store.signer?.pubkey;
  if (me && d.pubkey === me && d.date === store.today() && phaseOf(store.ctx, d.date) === 'during') {
    body.insertBefore(
      h('button', { class: 'btn small', onclick: () => openNoteComposer(store, 'タイムラインに投稿する', decoratedNoteText(store, d.ornament, d.date, d.message)) }, 'タイムラインに投稿する'),
      body.querySelector('a.btn'),
    );
  }
  overlay(body);
}
