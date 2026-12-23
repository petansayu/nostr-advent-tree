import type { Ctx } from '../core/context';
import { Store } from '../store';
import { collect, drawMikuji, drawYume, guestsMuteAddr, mikujiKey, openDay, YUME_KEY, type Collected, type Mikuji, type Yume } from './core';
import { GuestBook, isGuest, type Guest } from './guest';

/** ツリーの Store を初詣用にしたもの（ログインやミュートの画面をそのまま使うため） */
export class ShrineStore extends Store {
  all: Collected = { kaki: [], yume: [], mikuji: [], badge: [], people: new Set() };

  guests: GuestBook;

  constructor(
    ctx: Ctx,
    public now: () => number,
    storage: Pick<Storage, 'getItem' | 'setItem'> | null = null,
  ) {
    super(ctx);
    this.guests = new GuestBook(ctx, storage);
  }

  /** いま参加すると、どの日の分か */
  day() {
    return openDay(this.ctx.config, this.now());
  }
  override today() {
    return this.day() ?? this.ctx.config.endDate;
  }
  override recompute() {
    this.all = collect(this.ctx, this.events.values(), this.now(), this.muted);
    this.total = this.all.kaki.length;
  }

  private me<T extends { pubkey: string }>(list: T[]) {
    return this.signer ? list.filter((r) => r.pubkey === this.signer!.pubkey) : [];
  }
  /** ゲストで参加中なら、その人 */
  get guest(): Guest | null {
    return isGuest(this.signer) ? this.signer.guest : null;
  }
  /** 企画用アカウントが、ゲストの作品をまとめて隠しているか */
  get guestsHidden() {
    return this.muted.has(guestsMuteAddr(this.ctx));
  }

  // ゲストの初夢とおみくじは、端末の中の記録だけを見る（どこにも送らない）
  myYume(): { pubkey: string; yume: Yume } | null {
    if (this.guest) return this.guest.done.includes(YUME_KEY) ? { pubkey: this.signer!.pubkey, yume: drawYume(this.ctx.config, this.signer!.pubkey) } : null;
    return this.me(this.all.yume)[0] ?? null;
  }
  myMikuji(date: string): { mikuji: Mikuji } | null {
    if (this.guest) return this.guest.done.includes(mikujiKey(date)) ? { mikuji: drawMikuji(this.ctx.config, this.signer!.pubkey, date) } : null;
    return this.me(this.all.mikuji).find((r) => r.date === date) ?? null;
  }
  /** バッジをもらえるだけのお参りをしたか（ゲストは対象外） */
  get visited() {
    return !this.guest && !!this.signer && this.all.people.has(this.signer.pubkey);
  }
  get badgeWanted() {
    return !this.guest && this.me(this.all.badge).length > 0;
  }
  myKaki(date: string) {
    return this.me(this.all.kaki).find((r) => r.date === date) ?? null;
  }
}
