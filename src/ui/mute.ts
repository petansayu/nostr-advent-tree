import { npubEncode } from 'nostr-tools/nip19';
import { formatJa } from '../core/date';
import { decorationAddr, isMutedPubkey, parseDecorationAddr } from '../core/mutes';
import type { Decoration } from '../core/validate';
import { changeMutes, type MuteTag } from '../nostr/mutelist';
import { cachedProfile, fetchProfiles } from '../nostr/profiles';
import { fetchMuted } from '../nostr/relays';
import { isOrganizer } from '../nostr/signer';
import type { Store } from '../store';
import { closeAllOverlays, h, overlay, shortNpub, toast } from './dom';

/** サイト上でのミュート（企画用アカウントでログインしているときだけ出す） */

const nameOf = (pk: string) => cachedProfile(pk)?.name || shortNpub(npubEncode(pk));

/** 企画ごとの呼び名 */
const words = (store: Store) => store.ctx.config.words ?? { item: '飾り', place: 'ツリー' };

/** 確認の画面。OK なら true */
export function confirmBox(title: string, lines: string[], okLabel: string): Promise<boolean> {
  return new Promise((resolve) => {
    let answered = false;
    const done = (v: boolean) => {
      if (answered) return;
      answered = true;
      close();
      resolve(v);
    };
    const { close } = overlay(
      h(
        'div',
        { class: 'confirm' },
        h('h2', {}, title),
        ...lines.map((l) => h('p', {}, l)),
        h(
          'div',
          { class: 'row' },
          h('button', { class: 'btn', onclick: () => done(false) }, 'やめる'),
          h('button', { class: 'btn primary', onclick: () => done(true) }, okLabel),
        ),
      ),
      { onClose: () => done(false) },
    );
  });
}

/** 書き込んで、サイトに反映する */
export async function applyMutes(store: Store, change: { add?: MuteTag; remove?: MuteTag }, doneText: string): Promise<boolean> {
  const signer = store.signer;
  if (!isOrganizer(signer)) return false;
  const waiting = toastStay(signer!.method === 'nsec' ? '送信しています…' : '署名を待っています…');
  try {
    store.muted = await changeMutes(signer!, store.ctx.config.relays, store.ctx.config.kind, change);
    store.recompute();
    store.emit();
    toast(doneText);
    return true;
  } catch (e) {
    toast(e instanceof Error ? e.message : 'ミュートできませんでした', 6000);
    return false;
  } finally {
    waiting.remove();
  }
}

function toastStay(text: string) {
  const t = h('div', { class: 'toast', role: 'status' }, text);
  document.body.append(t);
  return t;
}

/** 飾りの詳細に付ける、企画用アカウントの操作 */
export function muteButtons(store: Store, d: Decoration): HTMLElement | null {
  if (!isOrganizer(store.signer)) return null;
  const dTag = d.event.tags.find((t) => t[0] === 'd')?.[1];
  if (!dTag) return null;
  const who = nameOf(d.pubkey);
  const w = words(store);
  const one = async () => {
    const ok = await confirmBox(`この${w.item}を消しますか？`, [`${who} さんの ${formatJa(d.date)} の${w.item}を、${w.place}から消します（${w.item}の数にも入らなくなります）。`, 'メッセージを直されても、消えたままです。あとで「ミュートの一覧」から戻せます。'], '消す');
    if (ok && (await applyMutes(store, { add: ['a', decorationAddr(d.event.kind, d.pubkey, dTag)] }, `${w.item}を消しました`))) closeAllOverlays();
  };
  const all = async () => {
    const ok = await confirmBox(`この人の${w.item}をすべて消しますか？`, [`${who} さんの${w.item}を、すべての日について${w.place}から消します（これから付ける${w.item}も出なくなります）。`, '企画用アカウントのミュートにも入ります。あとで「ミュートの一覧」から戻せます。'], 'すべて消す');
    if (ok && (await applyMutes(store, { add: ['p', d.pubkey] }, `${who} さんをミュートしました`))) closeAllOverlays();
  };
  return h(
    'div',
    { class: 'organizer-tools' },
    h('h3', {}, '企画用アカウントの操作'),
    h('div', { class: 'row' }, h('button', { class: 'btn small', onclick: one }, `この${w.item}を消す`), h('button', { class: 'btn small', onclick: all }, `この人の${w.item}をすべて消す`)),
  );
}

/** ミュートの一覧（戻すとき用） */
export async function openMuteList(store: Store) {
  if (!isOrganizer(store.signer)) return;
  const body = h('div', { class: 'mute-list' }, h('h2', {}, 'ミュートの一覧'), h('p', { class: 'muted' }, '読み込んでいます…'));
  const { close } = overlay(body, { className: 'wide' });
  // 最新を読み直す
  try {
    store.muted = await fetchMuted(store.ctx, store.organizerHex);
    store.recompute();
    store.emit();
  } catch {
    /* 手元のものを出す */
  }
  const kind = store.ctx.config.kind;
  const w = words(store);
  const people = [...store.muted].filter(isMutedPubkey);
  const decos = [...store.muted].map((v) => ({ v, a: parseDecorationAddr(v, kind) })).filter((x) => x.a && x.a.d.startsWith(`${store.ctx.dPrefix}:`));
  await fetchProfiles(store.ctx.config.relays, [...people, ...decos.map((x) => x.a!.pubkey)]).catch(() => {});

  const unmute = async (tag: MuteTag, label: string) => {
    const ok = await confirmBox('ミュートを外しますか？', [`${label} を、${w.place}に戻します。`], '外す');
    if (ok && (await applyMutes(store, { remove: tag }, 'ミュートを外しました'))) {
      close();
      openMuteList(store);
    }
  };

  const rows: HTMLElement[] = [];
  for (const pk of people) {
    const label = `${nameOf(pk)} さん（すべての${w.item}）`;
    rows.push(h('li', {}, h('span', {}, label), h('button', { class: 'btn small', onclick: () => unmute(['p', pk], label) }, '外す')));
  }
  for (const { v, a } of decos) {
    const date = a!.d.slice(store.ctx.dPrefix.length + 1);
    const label = `${nameOf(a!.pubkey)} さんの ${formatJa(date)} の${w.item}`;
    rows.push(h('li', {}, h('span', {}, label), h('button', { class: 'btn small', onclick: () => unmute(['a', v], label) }, '外す')));
  }
  body.replaceChildren(
    h('h2', {}, 'ミュートの一覧'),
    rows.length === 0 ? h('p', { class: 'muted' }, `ミュートしている${w.item}や人はいません`) : h('ul', {}, ...rows),
    h('p', { class: 'muted small' }, 'アプリで非公開にしたミュートは、ここには出ません（サイトにも効きません）。'),
  );
}
