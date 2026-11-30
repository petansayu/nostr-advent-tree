import type { Event } from 'nostr-tools/core';
import { decode } from 'nostr-tools/nip19';
import { today, type Ctx } from './core/context';
import { nowSec } from './core/date';
import { collectDecorations, optsFor, totalCount, type Decoration } from './core/validate';
import type { Signer } from './nostr/signer';

/** アプリ全体の状態 */
export class Store {
  events = new Map<string, Event>();
  muted = new Set<string>();
  byDate = new Map<string, Decoration[]>();
  total = 0;
  loaded = false;
  signer: Signer | null = null;
  private listeners = new Set<() => void>();

  constructor(public ctx: Ctx) {}

  get organizerHex(): string | null {
    const n = this.ctx.config.organizerNpub;
    if (!n) return null;
    try {
      const d = decode(n);
      return d.type === 'npub' ? d.data : null;
    } catch {
      return null;
    }
  }

  today() {
    return today(this.ctx);
  }

  onChange(f: () => void) {
    this.listeners.add(f);
  }
  emit() {
    this.listeners.forEach((f) => f());
  }

  recompute() {
    this.byDate = collectDecorations(this.ctx, this.events.values(), optsFor(this.ctx, nowSec(), this.muted));
    // スクリーンショット用：その日より後の飾りは数えない（日付が変わってから撮っても、その日の終わりの状態になる）
    const snap = this.ctx.snapshot;
    if (snap) for (const d of [...this.byDate.keys()]) if (d > snap) this.byDate.delete(d);
    this.total = totalCount(this.byDate);
  }

  addEvents(evs: Event[]) {
    let changed = false;
    for (const e of evs) {
      if (!this.events.has(e.id)) {
        this.events.set(e.id, e);
        changed = true;
      }
    }
    if (changed) {
      this.recompute();
      this.emit();
    }
  }

  setSigner(s: Signer | null) {
    this.signer = s;
    this.emit();
  }

  /** ログイン中の人の、ある日の有効な飾り */
  myDecoration(date: string): Decoration | null {
    const me = this.signer?.pubkey;
    if (!me) return null;
    return this.byDate.get(date)?.find((d) => d.pubkey === me) ?? null;
  }
}
