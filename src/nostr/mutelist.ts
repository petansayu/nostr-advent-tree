import type { Event } from 'nostr-tools/core';
import { nowSec } from '../core/date';
import { latestMuteList, mutesFromList } from '../core/mutes';
import { pool, publish } from './relays';
import { MUTE_LIST_KIND, signGuarded, type Signer } from './signer';

/**
 * サイト上でのミュート（企画用アカウントだけ）。
 * ミュートリストは毎回まるごと書き直す仕組みなので、いまのリストを読めなかったときは書き込まない。
 * いまの中身（公開の部分のほかのタグも、非公開＝暗号化された部分も）はそのまま残し、1つ足すか外すだけにする。
 */

export type MuteTag = ['p', string] | ['a', string];

/** いまの最新のミュートリスト。どのリレーにもつながらなければエラー */
async function fetchCurrent(relays: string[], organizerHex: string): Promise<Event | undefined> {
  const found: Event[] = [];
  let reached = 0;
  await Promise.all(
    relays.map(async (url) => {
      try {
        await pool.ensureRelay(url, { connectionTimeout: 6000 });
        found.push(...(await pool.querySync([url], { kinds: [MUTE_LIST_KIND], authors: [organizerHex] }, { maxWait: 6000 })));
        reached++;
      } catch {
        /* このリレーはつながらない */
      }
    }),
  );
  if (reached === 0) throw new Error('リレーにつながらず、いまのミュートリストを読めませんでした。消えてしまうといけないので、書き込みませんでした');
  return latestMuteList(found, organizerHex);
}

/**
 * ミュートを足す・外す。書き込んだあとの「サイトで使うミュート」を返す。
 * 変える必要がなければ（もう入っている／もう外れている）、書き込まずにいまのものを返す。
 */
export async function changeMutes(
  signer: Signer,
  relays: string[],
  decorationKind: number,
  change: { add?: MuteTag; remove?: MuteTag },
): Promise<Set<string>> {
  const organizerHex = signer.pubkey;
  const cur = await fetchCurrent(relays, organizerHex);
  const same = (t: string[], m: MuteTag) => t[0] === m[0] && t[1] === m[1];
  let tags = cur ? cur.tags.map((t) => [...t]) : [];
  const before = tags.length;
  if (change.add && !tags.some((t) => same(t, change.add!))) tags.push([...change.add]);
  if (change.remove) tags = tags.filter((t) => !same(t, change.remove!));
  if (tags.length === before) return mutesFromList(cur, decorationKind);

  const ev = await signGuarded(signer, {
    kind: MUTE_LIST_KIND,
    // 前のリストより必ず新しくする（同じ秒だと、どちらが新しいかリレーが決められない）
    created_at: Math.max(nowSec(), (cur?.created_at ?? 0) + 1),
    content: cur?.content ?? '', // 非公開（暗号化）の部分は、読まずにそのまま残す
    tags,
  });
  const res = await publish(relays, ev);
  if (res.ok.length === 0) throw new Error('リレーに送信できませんでした。もう一度お試しください');
  return mutesFromList(ev, decorationKind);
}
