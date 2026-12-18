import { describe, expect, it } from 'vitest';
import { bytesToHex, digestBytes, hashGenTool, MAX_HASH_FILE_BYTES } from './hash-gen';

describe('hash-gen (Hash Generator)', () => {
  it('computes exact known NIST vectors for "abc" across SHA-1, SHA-256, SHA-384, and SHA-512', async () => {
    const input = new TextEncoder().encode('abc');
    expect(await digestBytes('SHA-1', input)).toBe('a9993e364706816aba3e25717850c26c9cd0d89d');
    expect(await digestBytes('SHA-256', input)).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
    );
    expect(await digestBytes('SHA-384', input)).toBe(
      'cb00753f45a35e8bb5a03d699ac65007272c32ab0eded1631a8b605a43ff5bed8086072ba1e7cc2358baeca134c825a7'
    );
    expect(await digestBytes('SHA-512', input)).toBe(
      'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f'
    );
  });

  it('handles UTF-8 Unicode text and local File input accurately', async () => {
    const unicodeRes = await hashGenTool.run([], {
      values: { algorithm: 'SHA-256', textInput: 'こんにちは' }
    });
    expect(unicodeRes.copyableItems?.[0]).toMatch(/^[0-9a-f]{64}$/);
    expect(unicodeRes.previewText).toContain('SHA-256');

    const fileRes = await hashGenTool.run([new File(['abc'], 'sample.txt')], {
      values: { algorithm: 'SHA-256', textInput: '' }
    });
    expect(fileRes.copyableItems?.[0]).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
    );
  });

  it('warns that SHA-1 is legacy and rejects empty input or oversized files', async () => {
    const sha1Res = await hashGenTool.run([], {
      values: { algorithm: 'SHA-1', textInput: 'abc' }
    });
    expect(sha1Res.previewText).toContain('legacy');

    await expect(
      hashGenTool.run([], { values: { algorithm: 'SHA-256', textInput: '' } })
    ).rejects.toThrow();

    const oversized = { name: 'huge.bin', size: MAX_HASH_FILE_BYTES + 1 } as File;
    await expect(
      hashGenTool.run([oversized], { values: { algorithm: 'SHA-256', textInput: '' } })
    ).rejects.toThrow(/50\.0 MB/);
  });

  it('formats zero-padded lowercase hex from raw bytes', () => {
    const buf = new Uint8Array([0x00, 0x0f, 0xab, 0xff]).buffer;
    expect(bytesToHex(buf)).toBe('000fabff');
  });
});

