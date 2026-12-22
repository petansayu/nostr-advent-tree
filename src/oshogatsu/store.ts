import type { Ctx } from '../core/context';
import { Store } from '../store';
import { collect, sleepableNight, type Omikuji } from './core';
import { NEW_YEAR } from './config';

/** ツリーの Store を、朝5時切り替え・おみくじ付きにしたもの（ログインやミュートの画面をそのまま使うため） */
export class HallStore extends Store {
  omikuji = new Map<string, Omikuji>();

  constructor(
    ctx: Ctx,
    public now: () => number,
  ) {
    super(ctx);
  }

  /** いま寝ると、どの夜の分か（寝られなければお正月の日付） */
  override today() {
    return sleepableNight(this.ctx.config, this.now()) ?? NEW_YEAR;
  }

  override recompute() {
    const r = collect(this.ctx, this.events.values(), this.now(), this.muted);
    this.byDate = r.byNight;
    this.omikuji = r.omikuji;
    this.total = [...r.byNight.values()].reduce((a, l) => a + l.length, 0);
  }

  myOmikuji(): Omikuji | null {
    return (this.signer && this.omikuji.get(this.signer.pubkey)) ?? null;
  }
}
