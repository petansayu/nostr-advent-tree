import type { Event } from 'nostr-tools/core';

/** 数える人の記録のうち、やぶみに無いもの。同じ人・同じ d は新しいものだけが残る種類なので、いちばん新しいものだけを見る */
export function missingRecords(all: Event[], yabu: Event[], people: Set<string>): Event[] {
  const key = (e: Event) => `${e.kind}:${e.pubkey}:${e.tags.find((t) => t[0] === 'd')?.[1] ?? ''}`;
  // 同じ時刻なら id の小さいほうが残る（NIP-01）
  const newer = (a: Event, b: Event | undefined) => !b || a.created_at > b.created_at || (a.created_at === b.created_at && a.id < b.id);
  const latest = (list: Event[]) => {
    const m = new Map<string, Event>();
    for (const e of list) if (newer(e, m.get(key(e)))) m.set(key(e), e);
    return m;
  };
  const have = latest(yabu);
  return [...latest(all.filter((e) => people.has(e.pubkey)))].filter(([k, e]) => newer(e, have.get(k))).map(([, e]) => e);
}
