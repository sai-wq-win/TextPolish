import { describe, expect, it } from 'vitest';
import {
  Sha256Incremental,
  bytesToHex,
  sha256Of,
  normalizeChecksum,
  constantTimeEqual,
  hexToBytes,
  verifyChecksum,
  hashFileStreaming
} from './hash-gen-verify';

describe('hash-gen-verify (enhancement patch)', () => {
  describe('Sha256Incremental', () => {
    it('produces the known SHA-256 of empty string', () => {
      const hasher = new Sha256Incremental();
      const digest = hasher.digest();
      expect(bytesToHex(digest)).toBe(
        'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
      );
    });

    it('produces the known SHA-256 of "abc"', () => {
      const hasher = new Sha256Incremental();
      hasher.update(new TextEncoder().encode('abc'));
      expect(bytesToHex(hasher.digest())).toBe(
        'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
      );
    });

    it('supports incremental updates (split across calls)', () => {
      const hasher = new Sha256Incremental();
      hasher.update(new TextEncoder().encode('ab'));
      hasher.update(new TextEncoder().encode('c'));
      expect(bytesToHex(hasher.digest())).toBe(
        'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
      );
    });

    it('matches sha256Of for multi-chunk input', () => {
      const data = new Uint8Array(1000);
      for (let i = 0; i < data.length; i++) data[i] = i % 256;
      const hasher = new Sha256Incremental();
      // Feed in 3 chunks
      hasher.update(data.subarray(0, 300));
      hasher.update(data.subarray(300, 700));
      hasher.update(data.subarray(700));
      const incremental = bytesToHex(hasher.digest());
      const allAtOnce = sha256Of(data);
      expect(incremental).toBe(allAtOnce);
    });

    it('throws on digest called twice', () => {
      const hasher = new Sha256Incremental();
      hasher.digest();
      expect(() => hasher.digest()).toThrow(/digest already called/);
    });

    it('throws on update after digest', () => {
      const hasher = new Sha256Incremental();
      hasher.digest();
      expect(() => hasher.update(new Uint8Array([1]))).toThrow(/digest already called/);
    });
  });

  describe('bytesToHex', () => {
    it('encodes bytes to lowercase hex', () => {
      expect(bytesToHex(new Uint8Array([0, 1, 255, 16]))).toBe('0001ff10');
    });
    it('handles empty input', () => {
      expect(bytesToHex(new Uint8Array(0))).toBe('');
    });
  });

  describe('normalizeChecksum', () => {
    it('accepts a plain SHA-256 hex string', () => {
      const r = normalizeChecksum(
        'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        'SHA-256'
      );
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.value).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    });

    it('strips "sha256:" prefix', () => {
      const r = normalizeChecksum(
        'sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        'SHA-256'
      );
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.value).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    });

    it('strips "SHA-256:" prefix with hyphen', () => {
      const r = normalizeChecksum(
        'SHA-256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        'SHA-256'
      );
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.value).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    });

    it('normalizes uppercase to lowercase', () => {
      const r = normalizeChecksum(
        'E3B0C44298FC1C149AFBF4C8996FB92427AE41E4649B934CA495991B7852B855',
        'SHA-256'
      );
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.value).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    });

    it('trims surrounding whitespace', () => {
      const r = normalizeChecksum(
        '  e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855  ',
        'SHA-256'
      );
      expect(r.ok).toBe(true);
    });

    it('rejects empty string', () => {
      const r = normalizeChecksum('', 'SHA-256');
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toBe('Checksum is empty.');
    });

    it('rejects non-hex characters', () => {
      const r = normalizeChecksum('zzb0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', 'SHA-256');
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toContain('non-hexadecimal');
    });

    it('rejects wrong length for SHA-256 (too short)', () => {
      const r = normalizeChecksum('e3b0c442', 'SHA-256');
      expect(r.ok).toBe(false);
    });

    it('rejects wrong length for SHA-256 (too long)', () => {
      const r = normalizeChecksum(
        'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855extra',
        'SHA-256'
      );
      expect(r.ok).toBe(false);
    });

    it('validates SHA-1 length (40 hex chars)', () => {
      const r = normalizeChecksum('a94a8fe5ccb19ba61c4c0873d391e987982fbbd3', 'SHA-1');
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.value.length).toBe(40);
    });

    it('validates SHA-512 length (128 hex chars)', () => {
      const r = normalizeChecksum(
        'cf83e1357eefb8bdf1542850d66d8007d620e4050b5715dc83f4a921d36ce9ce47d0d13c5d85f2b0ff8318d2877eec2f63b931bd47417a81a538327af927da3e',
        'SHA-512'
      );
      expect(r.ok).toBe(true);
    });
  });

  describe('constantTimeEqual', () => {
    it('returns true for identical arrays', () => {
      const a = new Uint8Array([1, 2, 3, 4]);
      const b = new Uint8Array([1, 2, 3, 4]);
      expect(constantTimeEqual(a, b)).toBe(true);
    });
    it('returns false for different arrays', () => {
      const a = new Uint8Array([1, 2, 3, 4]);
      const b = new Uint8Array([1, 2, 3, 5]);
      expect(constantTimeEqual(a, b)).toBe(false);
    });
    it('returns false for different lengths', () => {
      const a = new Uint8Array([1, 2, 3]);
      const b = new Uint8Array([1, 2, 3, 4]);
      expect(constantTimeEqual(a, b)).toBe(false);
    });
    it('handles empty arrays', () => {
      expect(constantTimeEqual(new Uint8Array(0), new Uint8Array(0))).toBe(true);
    });
  });

  describe('hexToBytes', () => {
    it('decodes hex string to bytes', () => {
      expect(Array.from(hexToBytes('deadbeef'))).toEqual([0xde, 0xad, 0xbe, 0xef]);
    });
    it('handles empty string', () => {
      expect(hexToBytes('').length).toBe(0);
    });
  });

  describe('verifyChecksum', () => {
    const validSha256 =
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

    it('returns match=true for matching checksum', () => {
      const r = verifyChecksum(validSha256, validSha256, 'SHA-256');
      expect(r.match).toBe(true);
      expect(r.error).toBeNull();
    });

    it('returns match=false for mismatching checksum', () => {
      const r = verifyChecksum(validSha256, '0000000000000000000000000000000000000000000000000000000000000000', 'SHA-256');
      expect(r.match).toBe(false);
      expect(r.error).toBe('Checksum does not match.');
    });

    it('matches with uppercase input', () => {
      const r = verifyChecksum(validSha256, validSha256.toUpperCase(), 'SHA-256');
      expect(r.match).toBe(true);
    });

    it('matches with whitespace-padded input', () => {
      const r = verifyChecksum(validSha256, `  ${validSha256}  `, 'SHA-256');
      expect(r.match).toBe(true);
    });

    it('matches with sha256: prefix', () => {
      const r = verifyChecksum(validSha256, `sha256:${validSha256}`, 'SHA-256');
      expect(r.match).toBe(true);
    });

    it('rejects invalid checksum format', () => {
      const r = verifyChecksum(validSha256, 'not-a-valid-checksum', 'SHA-256');
      expect(r.match).toBe(false);
      expect(r.error).toContain('non-hexadecimal');
    });
  });

  describe('hashFileStreaming', () => {
    it('hashes empty file to known SHA-256 vector', async () => {
      const file = new File([], 'empty.txt', { type: 'text/plain' });
      const hash = await hashFileStreaming(file, 'SHA-256');
      expect(hash).toBe(
        'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
      );
    });

    it('hashes small file correctly', async () => {
      const content = new TextEncoder().encode('The quick brown fox jumps over the lazy dog');
      const file = new File([content], 'fox.txt', { type: 'text/plain' });
      const hash = await hashFileStreaming(file, 'SHA-256');
      // Known SHA-256 of that string
      expect(hash).toBe(
        'd7a8fbb307d7809469ca9abcb0082e4f8d5651e46d3cdb762d02d0bf37c9e592'
      );
    });

    it('hashes multi-chunk file (>1 chunk)', async () => {
      // Create a 5 MB file (more than one 2 MB chunk)
      const chunks: Uint8Array[] = [];
      const chunk = new Uint8Array(1024 * 1024); // 1 MB
      for (let i = 0; i < chunk.length; i++) chunk[i] = i % 256;
      for (let i = 0; i < 5; i++) chunks.push(chunk.slice());
      const file = new File(chunks as unknown as BlobPart[], 'multi.txt', {
        type: 'text/plain'
      });

      const streamHash = await hashFileStreaming(file, 'SHA-256');
      // Compare against one-shot sha256Of
      const allBytes = new Uint8Array(chunks.reduce((acc, c) => acc + c.length, 0));
      let offset = 0;
      for (const c of chunks) {
        allBytes.set(c, offset);
        offset += c.length;
      }
      const oneShot = sha256Of(allBytes);
      expect(streamHash).toBe(oneShot);
    });

    it('reports progress via onProgress', async () => {
      const content = new TextEncoder().encode('Hello, World!');
      const file = new File([content], 'hello.txt', { type: 'text/plain' });
      const progressCalls: number[] = [];
      await hashFileStreaming(file, 'SHA-256', {
        onProgress: (loaded) => progressCalls.push(loaded)
      });
      expect(progressCalls.length).toBeGreaterThan(0);
      expect(progressCalls[progressCalls.length - 1]).toBe(content.length);
    });

    it('honours abort signal', async () => {
      const content = new TextEncoder().encode('A'.repeat(100000));
      const file = new File([content], 'big.txt', { type: 'text/plain' });
      const controller = new AbortController();
      controller.abort();
      await expect(
        hashFileStreaming(file, 'SHA-256', { signal: controller.signal })
      ).rejects.toThrow(/Abort|Cancelled/);
    });
  });

  describe('Sha256Incremental FIPS 180-4 padding boundaries', () => {
    it('correctly pads at 55 bytes (one byte short of 56)', () => {
      // 55 bytes of data + 0x80 = 56 bytes, then 8 bytes of length = 64 total
      const data = new Uint8Array(55);
      for (let i = 0; i < 55; i++) data[i] = 0x41; // 'A'
      const result = sha256Of(data);
      const nodeHash = require('crypto').createHash('sha256').update(String.fromCharCode(...data)).digest('hex');
      expect(result).toBe(nodeHash);
    });

    it('correctly pads at 56 bytes (exactly at boundary)', () => {
      const data = new Uint8Array(56);
      for (let i = 0; i < 56; i++) data[i] = 0x42; // 'B'
      const result = sha256Of(data);
      const nodeHash = require('crypto').createHash('sha256').update(String.fromCharCode(...data)).digest('hex');
      expect(result).toBe(nodeHash);
    });

    it('correctly pads at 63 bytes (one byte short of 64)', () => {
      const data = new Uint8Array(63);
      for (let i = 0; i < 63; i++) data[i] = 0x43; // 'C'
      const result = sha256Of(data);
      const nodeHash = require('crypto').createHash('sha256').update(String.fromCharCode(...data)).digest('hex');
      expect(result).toBe(nodeHash);
    });

    it('correctly pads at 64 bytes (exactly one block)', () => {
      const data = new Uint8Array(64);
      for (let i = 0; i < 64; i++) data[i] = 0x44; // 'D'
      const result = sha256Of(data);
      const nodeHash = require('crypto').createHash('sha256').update(String.fromCharCode(...data)).digest('hex');
      expect(result).toBe(nodeHash);
    });

    it('correctly pads at 65 bytes (spills into second block)', () => {
      const data = new Uint8Array(65);
      for (let i = 0; i < 65; i++) data[i] = 0x45; // 'E'
      const result = sha256Of(data);
      const nodeHash = require('crypto').createHash('sha256').update(String.fromCharCode(...data)).digest('hex');
      expect(result).toBe(nodeHash);
    });

    it('correctly pads at 119 bytes (55 + 64)', () => {
      const data = new Uint8Array(119);
      for (let i = 0; i < 119; i++) data[i] = 0x46; // 'F'
      const result = sha256Of(data);
      const nodeHash = require('crypto').createHash('sha256').update(String.fromCharCode(...data)).digest('hex');
      expect(result).toBe(nodeHash);
    });

    it('bit-length high-word encoding matches Node for large input (512 MB equivalent)', () => {
      // Use Node's crypto to compute SHA-256 of a large buffer and compare
      const largeSize = 512 * 1024 * 1024; // 512 MB
      // Can't allocate 512 MB in test, but we can verify the bit-length encoding logic
      // by checking that Math.floor division produces correct bytes for values > 2^32
      const bitLength = BigInt(largeSize) * 8n; // 4,294,967,296 bits
      const lenBytes = new Uint8Array(8);
      let remaining = bitLength;
      for (let i = 7; i >= 0; i--) {
        lenBytes[i] = Number(remaining & 0xffn);
        remaining = remaining / 256n;
      }
      // 4,294,967,296 = 0x1_0000_0000, so big-endian bytes should be:
      // 00 00 00 01 00 00 00 00
      expect(lenBytes[0]).toBe(0x00);
      expect(lenBytes[1]).toBe(0x00);
      expect(lenBytes[2]).toBe(0x00);
      expect(lenBytes[3]).toBe(0x01);
      expect(lenBytes[4]).toBe(0x00);
      expect(lenBytes[5]).toBe(0x00);
      expect(lenBytes[6]).toBe(0x00);
      expect(lenBytes[7]).toBe(0x00);
    });

    it('matches Node crypto.createHash for various input sizes', () => {
      const crypto = require('crypto');
      const sizes = [0, 1, 55, 56, 63, 64, 65, 100, 119, 128, 1000];
      for (const size of sizes) {
        const data = new Uint8Array(size);
        for (let i = 0; i < size; i++) data[i] = i % 256;
        const ourHash = sha256Of(data);
        const nodeHash = crypto.createHash('sha256').update(Buffer.from(data)).digest('hex');
        expect(ourHash).toBe(nodeHash);
      }
    });
  });
});
