import { sha256 } from '@noble/hashes/sha2.js';

const enc = new TextEncoder();

export function sha256Bytes(s: string): Uint8Array {
  return sha256(enc.encode(s));
}

/** bytes[offset..offset+4] をビッグエンディアンの符号なし32bit整数として読む */
export function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) >>> 0) +
    (bytes[offset + 1] << 16) +
    (bytes[offset + 2] << 8) +
    bytes[offset + 3]
  );
}
