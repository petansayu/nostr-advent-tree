import type { Ornament, YearConfig } from '../config/types';
import { readUint32BE, sha256Bytes } from './hash';

/**
 * ガチャの結果。公開鍵(hex)と日付だけで決まる。
 *   h = SHA-256(pubkey + ":" + date + ":" + salt)
 *   r = h[0..4] (BE) / 2^32
 *   n = h[4..8] (BE)
 *   r < 0.70 → normals[n % len], r < 0.95 → rares[n % len], それ以外 → その日の限定
 * ★ 公開後は変えない（式・salt・並び順）。
 *
 * 2026-12-06 追加（ぺぇさん決定）：config.limitedBoost の日から、ノーマルの帯の上の端
 *   (0.70 - 上げる幅) ≦ r < 0.70 を、その日の限定にする。レアと、もともとの限定（r ≧ 0.95）は変わらない。
 *   変わるのはこの帯の人だけ（ノーマル → 限定）。
 */
export function drawOrnament(config: YearConfig, pubkeyHex: string, date: string): Ornament {
  return draw(config, pubkeyHex, date, true);
}

/** 有効として扱う結果（今の結果と、限定の確率を上げる前の結果）。同じなら1つ */
export function acceptedOrnaments(config: YearConfig, pubkeyHex: string, date: string): Ornament[] {
  const now = draw(config, pubkeyHex, date, true);
  const before = draw(config, pubkeyHex, date, false);
  return now.id === before.id ? [now] : [now, before];
}

function draw(config: YearConfig, pubkeyHex: string, date: string, boost: boolean): Ornament {
  const h = sha256Bytes(`${pubkeyHex.toLowerCase()}:${date}:${config.gachaSalt}`);
  const r = readUint32BE(h, 0) / 2 ** 32;
  const n = readUint32BE(h, 4);
  const b = boost && config.limitedBoost && date >= config.limitedBoost.from ? config.limitedBoost.rate - 0.05 : 0;
  if (r < 0.7 - b) return config.normals[n % config.normals.length];
  if (r < 0.7) return limitedOf(config, date);
  if (r < 0.95) return config.rares[n % config.rares.length];
  return limitedOf(config, date);
}

function limitedOf(config: YearConfig, date: string): Ornament {
  const limited = config.limiteds.find((o) => o.date === date);
  if (!limited) throw new Error(`no limited ornament for ${date}`);
  return limited;
}

export function findOrnament(config: YearConfig, id: string): Ornament | undefined {
  return [...config.normals, ...config.rares, ...config.limiteds].find((o) => o.id === id);
}

export const rarityLabel = { normal: 'ノーマル', rare: 'レア', limited: '限定' } as const;
