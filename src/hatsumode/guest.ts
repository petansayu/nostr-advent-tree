import { bytesToHex, hexToBytes } from 'nostr-tools/utils';
import { finalizeEvent, generateSecretKey, getPublicKey } from 'nostr-tools/pure';
import type { Ctx } from '../core/context';
import type { Signer } from '../nostr/signer';

/**
 * ゲスト参加（Nostr のアカウントがない人。2026-12-23 ぺぇさん決定）。
 * この企画だけで使う使い捨ての鍵を、端末の中に自動で作る。
 * 「暗号化していない秘密鍵は保存しない」決まりの、ただ1つの例外（人のアカウントの鍵ではないため）。
 * 1台を家族で使えるよう、何人分か覚えておく。
 */
export interface Guest {
  sk: string;
  name: string;
  /** 端末の中だけに残す記録（初夢とおみくじ）。d タグのうしろの部分と同じ形 */
  done: string[];
}
interface Saved {
  guests: Guest[];
  /** いま参加している人（公開鍵） */
  active: string | null;
}
export interface GuestSigner extends Signer {
  guest: Guest;
}
export const isGuest = (s: Signer | null): s is GuestSigner => !!s && 'guest' in s;

export const MAX_GUESTS = 8;
const HEX = /^[0-9a-f]{64}$/;

export class GuestBook {
  private data: Saved = { guests: [], active: null };
  private key: string;

  constructor(
    private ctx: Ctx,
    private storage: Pick<Storage, 'getItem' | 'setItem'> | null,
  ) {
    this.key = `nostr-hatsumode:guests:${ctx.tTag}`;
    try {
      const v = JSON.parse(this.storage?.getItem(this.key) ?? 'null') as Saved | null;
      if (v && Array.isArray(v.guests))
        this.data = {
          guests: v.guests.filter((g) => HEX.test(g?.sk) && typeof g.name === 'string' && Array.isArray(g.done)),
          active: typeof v.active === 'string' ? v.active : null,
        };
    } catch {
      /* こわれていたら、はじめから */
    }
  }
  private save() {
    try {
      this.storage?.setItem(this.key, JSON.stringify(this.data));
    } catch {
      /* 保存できない端末では、ページを閉じるまで */
    }
  }
  get list(): readonly Guest[] {
    return this.data.guests;
  }

  signerOf(guest: Guest): GuestSigner {
    const sk = hexToBytes(guest.sk);
    return {
      method: 'nsec',
      pubkey: getPublicKey(sk),
      guest,
      // 使い捨ての鍵では、この企画の記録にしか署名しない（タイムラインには投稿しない）
      sign: async (t) => {
        if (t.kind !== this.ctx.config.kind) throw new Error('ゲストでは投稿できません');
        return finalizeEvent(t, sk);
      },
    };
  }
  /** 新しい人で始める */
  create(name: string): GuestSigner {
    if (this.data.guests.length >= MAX_GUESTS) throw new Error(`この端末で始められるのは、${MAX_GUESTS}人までです`);
    const g: Guest = { sk: bytesToHex(generateSecretKey()), name, done: [] };
    this.data.guests.push(g);
    return this.resume(g);
  }
  /** 前に始めた人でつづける */
  resume(g: Guest): GuestSigner {
    const s = this.signerOf(g);
    this.data.active = s.pubkey;
    this.save();
    return s;
  }
  /** 参加中の人をいったん終わる（鍵は残すので、あとでつづけられる） */
  leave() {
    this.data.active = null;
    this.save();
  }
  /** ページを開きなおしたとき、参加中だった人 */
  restore(): GuestSigner | null {
    return this.data.active ? (this.data.guests.map((g) => this.signerOf(g)).find((s) => s.pubkey === this.data.active) ?? null) : null;
  }
  markDone(g: Guest, key: string) {
    if (!g.done.includes(key)) g.done.push(key);
    this.save();
  }
}
