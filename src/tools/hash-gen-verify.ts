/**
 * hash-gen-verify.ts
 *
 * Non-breaking enhancement patch for production `src/tools/hash-gen.ts`.
 * Adds: checksum verification input (compare against user-supplied digest)
 * and streaming/chunked file hashing so files >50 MB do not spike RAM.
 *
 * Designed to merge into production `hash-gen.ts` without changing the tool ID
 * (`hash-gen`), `accepts`, `needs`, or existing behavior.
 *
 * SHA-256 incremental hasher is a pure TypeScript implementation (FIPS 180-4).
 * Zero external dependencies, zero network, lazy-loaded, fully auditable.
 * SHA-1 / SHA-384 / SHA-512 use Web Crypto `crypto.subtle.digest()` on whole
 * buffer for files under the 50 MB cap (documented trade-off: not streaming
 * for those algorithms; only SHA-256 streams in chunks).
 */

import { throwIfAborted } from '../utils/pdf-utils';

export type HashAlgorithm = 'SHA-1' | 'SHA-256' | 'SHA-384' | 'SHA-512';

export const HASH_HEX_LENGTHS: Record<HashAlgorithm, number> = {
  'SHA-1': 40,
  'SHA-256': 64,
  'SHA-384': 96,
  'SHA-512': 128
};

export const DEFAULT_CHUNK_SIZE = 2 * 1024 * 1024; // 2 MB slices

// ── SHA-256 incremental hasher (FIPS 180-4) ────────────────────────────────

const K: Uint32Array = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5,
  0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc,
  0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7,
  0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3,
  0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5,
  0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
]);

const INITIAL_H: Uint32Array = new Uint32Array([
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
  0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
]);

function rotr(x: number, n: number): number {
  return (x >>> n) | (x << (32 - n));
}

export class Sha256Incremental {
  private h = new Uint32Array(INITIAL_H);
  private buffer = new Uint8Array(64);
  private bufferLength = 0;
  private totalBytes = 0;
  private finished = false;

  update(data: Uint8Array): void {
    if (this.finished) throw new Error('Sha256Incremental: digest already called');
    this.totalBytes += data.length;
    let i = 0;

    // Fill partial buffer first
    if (this.bufferLength > 0) {
      const toCopy = Math.min(data.length, 64 - this.bufferLength);
      this.buffer.set(data.subarray(0, toCopy), this.bufferLength);
      this.bufferLength += toCopy;
      i = toCopy;
      if (this.bufferLength === 64) {
        this._compress(this.buffer);
        this.bufferLength = 0;
      }
    }

    // Process full 64-byte blocks directly from source
    while (i + 64 <= data.length) {
      this._compress(data.subarray(i, i + 64));
      i += 64;
    }

    // Copy remainder into buffer
    if (i < data.length) {
      this.buffer.set(data.subarray(i), 0);
      this.bufferLength = data.length - i;
    }
  }

  private _compress(block: Uint8Array): void {
    const w = new Uint32Array(64);
    for (let i = 0; i < 16; i++) {
      w[i] =
        (block[i * 4] << 24) |
        (block[i * 4 + 1] << 16) |
        (block[i * 4 + 2] << 8) |
        block[i * 4 + 3];
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }

    let a = this.h[0];
    let b = this.h[1];
    let c = this.h[2];
    let d = this.h[3];
    let e = this.h[4];
    let f = this.h[5];
    let g = this.h[6];
    let h = this.h[7];

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + w[i]) | 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) | 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) | 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) | 0;
    }

    this.h[0] = (this.h[0] + a) | 0;
    this.h[1] = (this.h[1] + b) | 0;
    this.h[2] = (this.h[2] + c) | 0;
    this.h[3] = (this.h[3] + d) | 0;
    this.h[4] = (this.h[4] + e) | 0;
    this.h[5] = (this.h[5] + f) | 0;
    this.h[6] = (this.h[6] + g) | 0;
    this.h[7] = (this.h[7] + h) | 0;
  }

  digest(): Uint8Array {
    if (this.finished) throw new Error('Sha256Incremental: digest already called');

    const originalTotalBytes = this.totalBytes;
    const bitLength = originalTotalBytes * 8;

    // Append 0x80 (single 1 bit)
    this.update(new Uint8Array([0x80]));

    // Append zero bytes until length in bytes ≡ 56 mod 64
    while ((this.totalBytes % 64) !== 56) {
      this.update(new Uint8Array([0]));
    }

    // Append 64-bit big-endian original length in bits
    const lenBytes = new Uint8Array(8);
    let remaining = bitLength;
    for (let i = 7; i >= 0; i--) {
      lenBytes[i] = remaining & 0xff;
      remaining = Math.floor(remaining / 256);
    }
    this.update(lenBytes);

    this.finished = true;

    const out = new Uint8Array(32);
    for (let i = 0; i < 8; i++) {
      out[i * 4] = (this.h[i] >>> 24) & 0xff;
      out[i * 4 + 1] = (this.h[i] >>> 16) & 0xff;
      out[i * 4 + 2] = (this.h[i] >>> 8) & 0xff;
      out[i * 4 + 3] = this.h[i] & 0xff;
    }
    return out;
  }
}

export function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

export function sha256Of(data: Uint8Array): string {
  const hasher = new Sha256Incremental();
  hasher.update(data);
  return bytesToHex(hasher.digest());
}

// ── Checksum normalization & validation ────────────────────────────────────

const PREFIX_RE = /^(sha[-]?\d+[:]?\s*)/i;

export function normalizeChecksum(
  input: string,
  algorithm: HashAlgorithm
): { ok: true; value: string } | { ok: false; error: string } {
  let s = input.trim();
  // Strip leading algorithm prefix like "sha256:", "SHA-256:", "sha-1 :"
  s = s.replace(PREFIX_RE, '');
  s = s.trim().toLowerCase();

  if (s.length === 0) {
    return { ok: false, error: 'Checksum is empty.' };
  }

  // Must be hexadecimal
  if (!/^[0-9a-f]+$/.test(s)) {
    return { ok: false, error: 'Checksum contains non-hexadecimal characters.' };
  }

  const expectedLen = HASH_HEX_LENGTHS[algorithm];
  if (s.length !== expectedLen) {
    return {
      ok: false,
      error: `Checksum must be ${expectedLen} hex characters for ${algorithm} (got ${s.length}).`
    };
  }

  return { ok: true, value: s };
}

// ── Constant-time comparison ───────────────────────────────────────────────

export function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a[i] ^ b[i];
  }
  return result === 0;
}

export function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

// ── Streaming file hashing ─────────────────────────────────────────────────

export interface HashFileOptions {
  chunkSize?: number;
  onProgress?: (loaded: number, total: number) => void;
  signal?: AbortSignal;
}

export async function hashFileStreaming(
  file: File,
  algorithm: HashAlgorithm,
  options: HashFileOptions = {}
): Promise<string> {
  const {
    onProgress,
    signal
  } = options;

  throwIfAborted(signal);

  // SHA-256 uses the pure-TS incremental hasher (true streaming, no RAM spike).
  if (algorithm === 'SHA-256') {
    const hasher = new Sha256Incremental();
    let loaded = 0;
    const total = file.size;

    const reader = file.stream().getReader();
    try {
      while (true) {
        throwIfAborted(signal);
        const { done, value } = await reader.read();
        if (done) break;
        hasher.update(value);
        loaded += value.length;
        onProgress?.(loaded, total);
      }
    } finally {
      reader.releaseLock();
    }
    throwIfAborted(signal);
    return bytesToHex(hasher.digest());
  }

  // SHA-1 / SHA-384 / SHA-512: Web Crypto has no incremental digest() API,
  // so we load the whole buffer (capped at 50 MB, matching production behavior).
  // Documented trade-off: these algorithms are not streaming.
  const MAX_BYTES = 50 * 1024 * 1024;
  if (file.size > MAX_BYTES) {
    throw new Error(
      `${algorithm} streaming is not available; files over ${Math.round(
        MAX_BYTES / 1024 / 1024
      )} MB cannot be hashed without loading into memory. Use SHA-256 for large files.`
    );
  }

  const buffer = await file.arrayBuffer();
  throwIfAborted(signal);
  const digest = await crypto.subtle.digest(algorithm, buffer);
  throwIfAborted(signal);
  return bytesToHex(new Uint8Array(digest));
}

// ── Verification result ────────────────────────────────────────────────────

export interface VerifyResult {
  match: boolean;
  computed: string;
  normalized: string | null;
  error: string | null;
}

export function verifyChecksum(
  computed: string,
  userChecksum: string,
  algorithm: HashAlgorithm
): VerifyResult {
  const normalized = normalizeChecksum(userChecksum, algorithm);
  if (!normalized.ok) {
    return { match: false, computed, normalized: null, error: normalized.error };
  }

  const computedBytes = hexToBytes(computed);
  const expectedBytes = hexToBytes(normalized.value);
  const match = constantTimeEqual(computedBytes, expectedBytes);

  return {
    match,
    computed,
    normalized: normalized.value,
    error: match ? null : 'Checksum does not match.'
  };
}
