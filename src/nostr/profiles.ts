import { pool } from './relays';

export interface Profile {
  name?: string;
  picture?: string;
}

const KEY = 'nostr-advent-tree:profiles';
const TTL = 24 * 3600 * 1000;

type Cache = Record<string, { p: Profile; at: number }>;

function load(): Cache {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}');
  } catch {
    return {};
  }
}
const cache: Cache = load();
const mem = new Map<string, Profile>();

function save() {
  try {
    const now = Date.now();
    for (const k of Object.keys(cache)) if (now - cache[k].at > TTL) delete cache[k];
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    /* 容量オーバーなどは無視 */
  }
}

function parse(content: string): Profile {
  try {
    const j = JSON.parse(content);
    const name = typeof j.display_name === 'string' && j.display_name ? j.display_name : typeof j.name === 'string' ? j.name : undefined;
    const picture = typeof j.picture === 'string' && /^https:\/\//.test(j.picture) ? j.picture : undefined;
    return { name: name?.slice(0, 50), picture };
  } catch {
    return {};
  }
}

export function cachedProfile(pubkey: string): Profile | undefined {
  if (mem.has(pubkey)) return mem.get(pubkey);
  const c = cache[pubkey];
  if (c && Date.now() - c.at < TTL) return c.p;
  return undefined;
}

/** まだ持っていないプロフィールをまとめて取得する */
export async function fetchProfiles(relays: string[], pubkeys: string[]): Promise<void> {
  const need = [...new Set(pubkeys)].filter((pk) => !cachedProfile(pk));
  if (need.length === 0) return;
  for (let i = 0; i < need.length; i += 100) {
    const chunk = need.slice(i, i + 100);
    const evs = await pool.querySync(relays, { kinds: [0], authors: chunk }, { maxWait: 5000 });
    const latest = new Map<string, { at: number; c: string }>();
    for (const e of evs) {
      const cur = latest.get(e.pubkey);
      if (!cur || e.created_at > cur.at) latest.set(e.pubkey, { at: e.created_at, c: e.content });
    }
    for (const pk of chunk) {
      const p = latest.has(pk) ? parse(latest.get(pk)!.c) : {};
      mem.set(pk, p);
      cache[pk] = { p, at: Date.now() };
    }
  }
  save();
}
