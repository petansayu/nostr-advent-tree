import { finalizeEvent, generateSecretKey, getPublicKey } from 'nostr-tools/pure';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// リレーの代わり
const state = { reach: true, list: null as null | ReturnType<typeof finalizeEvent>, published: [] as ReturnType<typeof finalizeEvent>[] };
vi.mock('../src/nostr/relays', () => ({
  pool: {
    ensureRelay: async () => {
      if (!state.reach) throw new Error('no');
    },
    querySync: async () => (state.list ? [state.list] : []),
  },
  publish: async (relays: string[], ev: ReturnType<typeof finalizeEvent>) => {
    state.published.push(ev);
    return { ok: relays, failed: [] };
  },
}));

const { changeMutes } = await import('../src/nostr/mutelist');
const { secretKeySigner, setAllowedKinds, setOrganizer } = await import('../src/nostr/signer');

const org = generateSecretKey();
const signer = secretKeySigner(org);
const someone = getPublicKey(generateSecretKey());
const relays = ['wss://a', 'wss://b'];

beforeEach(() => {
  setAllowedKinds([31225, 1]);
  setOrganizer(getPublicKey(org));
  state.reach = true;
  state.published = [];
  state.list = finalizeEvent({ kind: 10000, created_at: 2_000_000_000, content: 'ENCRYPTED-PRIVATE', tags: [['p', 'f'.repeat(64)], ['t', 'spam']] }, org);
});

describe('サイト上でのミュートの書き込み', () => {
  it('いまの中身（非公開の部分・ほかのタグ）を残して1つ足す', async () => {
    const muted = await changeMutes(signer, relays, 31225, { add: ['p', someone] });
    const ev = state.published[0];
    expect(ev.content).toBe('ENCRYPTED-PRIVATE');
    expect(ev.tags).toEqual([['p', 'f'.repeat(64)], ['t', 'spam'], ['p', someone]]);
    expect(ev.created_at).toBeGreaterThan(2_000_000_000);
    expect(muted.has(someone)).toBe(true);
  });
  it('外すときは、そのタグだけ外す', async () => {
    await changeMutes(signer, relays, 31225, { remove: ['p', 'f'.repeat(64)] });
    expect(state.published[0].tags).toEqual([['t', 'spam']]);
  });
  it('もう入っていれば書き込まない', async () => {
    await changeMutes(signer, relays, 31225, { add: ['p', 'f'.repeat(64)] });
    expect(state.published.length).toBe(0);
  });
  it('どのリレーにもつながらなければ書き込まない', async () => {
    state.reach = false;
    await expect(changeMutes(signer, relays, 31225, { add: ['p', someone] })).rejects.toThrow();
    expect(state.published.length).toBe(0);
  });
  it('企画用アカウント以外では署名しない', async () => {
    const other = secretKeySigner(generateSecretKey());
    await expect(changeMutes(other, relays, 31225, { add: ['p', someone] })).rejects.toThrow();
    expect(state.published.length).toBe(0);
  });
});
