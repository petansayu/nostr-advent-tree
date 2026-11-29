import { readUint32BE, sha256Bytes } from './hash';
import type { Decoration } from './validate';

export const TIER_COUNT = 25;

/** 段ごとのスロット数。一番下（tier 0）で20、一番上（tier 24）で4 */
export function slotCount(tier: number): number {
  return Math.round(20 - (16 * tier) / (TIER_COUNT - 1));
}

export interface TierLayout {
  /** スロット番号 → 飾り */
  slots: (Decoration | null)[];
  /** 飾りきれなかった飾り */
  overflow: Decoration[];
}

/**
 * どのスロットに付くかを決める。
 * decorations は公開鍵の順に並んでいること（collectDecorations の出力）。
 * 希望位置 = SHA-256(pubkey + ":" + date + ":slot") の先頭4バイト(BE) % スロット数。
 * 埋まっていたら右隣（+1、端まで行ったら左端に戻る）を順に試す。
 */
export function layoutTier(decorations: Decoration[], date: string, count: number): TierLayout {
  const slots: (Decoration | null)[] = new Array(count).fill(null);
  const overflow: Decoration[] = [];
  let used = 0;
  for (const dec of decorations) {
    if (used >= count) {
      overflow.push(dec);
      continue;
    }
    const want = readUint32BE(sha256Bytes(`${dec.pubkey}:${date}:slot`), 0) % count;
    for (let k = 0; k < count; k++) {
      const s = (want + k) % count;
      if (!slots[s]) {
        slots[s] = dec;
        used++;
        break;
      }
    }
  }
  return { slots, overflow };
}
