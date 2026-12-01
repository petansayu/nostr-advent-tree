import { npubEncode } from 'nostr-tools/nip19';
import { byTier, computeAttendance, type Attendance, type Attendee } from '../core/attendance';
import { phaseOf } from '../core/context';
import { cachedProfile, fetchProfiles } from '../nostr/profiles';
import type { Store } from '../store';
import { h, shortNpub } from './dom';
import { assetUrl } from './sprites';

/**
 * お祝い画面の「参加の記録」。順位は付けず、皆勤賞・いっぱい来てくれた・まあまあ来てくれた の3つの枠で名前を並べる。
 * 12/25 は途中経過（23:59 まで飾れば入る）、12/26 以降は確定。
 */

export function attendanceOf(store: Store): { a: Attendance; interim: boolean } {
  const t = store.today();
  return { a: computeAttendance(store.ctx.config, store.byDate, t), interim: phaseOf(store.ctx, t) !== 'after' };
}

const nameOf = (pk: string) => cachedProfile(pk)?.name || shortNpub(npubEncode(pk));

function person(p: Attendee, perfect: boolean, me: string | undefined): HTMLElement {
  const name = h('span', { class: 'att-name' }, nameOf(p.pubkey));
  name.dataset.pk = p.pubkey;
  return h(
    'li',
    { class: p.pubkey === me ? 'att-me' : undefined },
    perfect ? h('img', { class: 'att-medal', src: assetUrl('medal.png'), alt: '', width: 17, height: 22 }) : '',
    name,
    perfect ? '' : h('span', { class: 'att-days' }, `（${p.days}日・最長 ${p.longestStreak}日連続）`),
  );
}

/** 参加の記録の欄。名前は読み込めたものから順に差し替える */
export function attendanceSection(store: Store, opts: { full?: boolean } = {}): HTMLElement {
  const { a, interim } = attendanceOf(store);
  const me = store.signer?.pubkey;
  const groups = byTier(a);
  const box = h(
    'section',
    { class: `attendance${opts.full ? ' full' : ''}` },
    h('h3', {}, '参加の記録'),
    interim ? h('p', { class: 'att-note' }, `12/25 23:59 までの途中経過です。今日まだ飾っていない人は、飾ると入ります。`) : '',
  );
  for (const { tier, people } of groups) {
    const range = tier.id === 'perfect' ? `${a.periodDays}日すべて` : `${tier.minDays}日以上`;
    box.append(
      h(
        'div',
        { class: `att-tier att-${tier.id}` },
        h('h4', {}, tier.label, h('span', { class: 'att-count' }, ` ${people.length}人`), h('span', { class: 'att-range' }, `（${range}）`)),
        people.length === 0 ? h('p', { class: 'att-empty' }, interim ? 'まだいません' : 'いませんでした') : h('ul', {}, ...people.map((p) => person(p, tier.id === 'perfect', me))),
      ),
    );
  }
  const listed = groups.flatMap((g) => g.people.map((p) => p.pubkey));
  fetchProfiles(store.ctx.config.relays, listed)
    .catch(() => {})
    .finally(() => {
      for (const el of box.querySelectorAll<HTMLElement>('.att-name')) el.textContent = nameOf(el.dataset.pk!);
      box.dataset.ready = '1';
    });
  return box;
}
