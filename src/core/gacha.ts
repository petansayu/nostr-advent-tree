import type { Ornament, YearConfig } from '../config/types';
import { readUint32BE, sha256Bytes } from './hash';

/**
 * ガチャの結果。公開鍵(hex)と日付だけで決まる。
 *   h = SHA-256(pubkey + ":" + date + ":" + salt)
 *   r = h[0..4] (BE) / 2^32
 *   n = h[4..8] (BE)
 *   r < 0.70 → normals[n % len], r < 0.95 → rares[n % len], それ以外 → その日の限定
 * ★ 公開後は変えない
 */
export function drawOrnament(config: YearConfig, pubkeyHex: string, date: string): Ornament {
  const h = sha256Bytes(`${pubkeyHex.toLowerCase()}:${date}:${config.gachaSalt}`);
  const r = readUint32BE(h, 0) / 2 ** 32;
  const n = readUint32BE(h, 4);
  if (r < 0.7) return config.normals[n % config.normals.length];
  if (r < 0.95) return config.rares[n % config.rares.length];
  const limited = config.limiteds.find((o) => o.date === date);
  if (!limited) throw new Error(`no limited ornament for ${date}`);
  return limited;
}

export function findOrnament(config: YearConfig, id: string): Ornament | undefined {
  return [...config.normals, ...config.rares, ...config.limiteds].find((o) => o.id === id);
}

export const rarityLabel = { normal: 'ノーマル', rare: 'レア', limited: '限定' } as const;
