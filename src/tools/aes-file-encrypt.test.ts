import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import {
  aesFileEncryptTool,
  encryptContainer,
  decryptContainer,
  HEADER_SIZE,
  MAGIC,
  PBKDF2_ITERATIONS,
  VERSION,
} from './aes-file-encrypt';

function file(name: string, bytes: number[]): File {
  return new File([new Uint8Array(bytes)], name, { type: 'application/octet-stream' });
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

async function encryptToContainer(
  plaintext: Uint8Array,
  password: string,
  iterations: number = PBKDF2_ITERATIONS
): Promise<Uint8Array> {
  const result = await encryptContainer(plaintext, password, { iterations });
  if (!result.ok) throw new Error(result.error);
  return result.container;
}

async function decryptFromContainer(
  container: Uint8Array,
  password: string
): Promise<Uint8Array> {
  const result = await decryptContainer(container, password, {});
  if (!result.ok) throw new Error(result.error);
  return result.plaintext;
}

describe('aes-file-encrypt (crypto core)', () => {
  it('round-trips empty file', async () => {
    const plaintext = new Uint8Array(0);
    const container = await encryptToContainer(plaintext, 'hunter2');
    const decrypted = await decryptFromContainer(container, 'hunter2');
    expect(bytesEqual(plaintext, decrypted)).toBe(true);
    expect(decrypted.length).toBe(0);
  });

  it('round-trips text file', async () => {
    const text = 'The quick brown fox jumps over the lazy dog. 1234567890!@#$%^&*()';
    const plaintext = new TextEncoder().encode(text);
    const container = await encryptToContainer(plaintext, 'correct horse battery staple');
    const decrypted = await decryptFromContainer(container, 'correct horse battery staple');
    expect(bytesEqual(plaintext, decrypted)).toBe(true);
    expect(new TextDecoder().decode(decrypted)).toBe(text);
  });

  it('round-trips random binary file', async () => {
    const plaintext = crypto.getRandomValues(new Uint8Array(10_000));
    const container = await encryptToContainer(plaintext, 's3cur3-p@ssw0rd');
    const decrypted = await decryptFromContainer(container, 's3cur3-p@ssw0rd');
    expect(bytesEqual(plaintext, decrypted)).toBe(true);
  });

  it('produces different ciphertext, salt, and IV for identical inputs', async () => {
    const plaintext = new TextEncoder().encode('same plaintext');
    const password = 'same password';

    const c1 = await encryptToContainer(plaintext, password);
    const c2 = await encryptToContainer(plaintext, password);

    // Containers must differ
    expect(bytesEqual(c1, c2)).toBe(false);

    // Salt (bytes 9..24) must differ
    const salt1 = c1.slice(9, 25);
    const salt2 = c2.slice(9, 25);
    expect(bytesEqual(salt1, salt2)).toBe(false);

    // IV (bytes 25..36) must differ
    const iv1 = c1.slice(25, 37);
    const iv2 = c2.slice(25, 37);
    expect(bytesEqual(iv1, iv2)).toBe(false);

    // Ciphertext must differ
    const ct1 = c1.slice(37);
    const ct2 = c2.slice(37);
    expect(bytesEqual(ct1, ct2)).toBe(false);
  });

  it('rejects wrong password cleanly', async () => {
    const plaintext = new TextEncoder().encode('secret data');
    const container = await encryptToContainer(plaintext, 'correct-password');

    await expect(decryptFromContainer(container, 'wrong-password')).rejects.toThrow(
      'Wrong password or corrupted/tampered file.'
    );
  });

  it('rejects single-bit flip in ciphertext', async () => {
    const plaintext = new TextEncoder().encode('tamper me');
    const container = await encryptToContainer(plaintext, 'password123');

    const tampered = new Uint8Array(container);
    tampered[tampered.length - 1] ^= 0x01; // flip last byte (inside auth tag / ciphertext)

    await expect(decryptFromContainer(tampered, 'password123')).rejects.toThrow(
      'Wrong password or corrupted/tampered file.'
    );
  });

  it('rejects single-bit flip in header version byte', async () => {
    const plaintext = new TextEncoder().encode('header tamper test');
    const container = await encryptToContainer(plaintext, 'password123');

    const tampered = new Uint8Array(container);
    tampered[4] ^= 0x01; // flip version byte

    await expect(decryptFromContainer(tampered, 'password123')).rejects.toThrow(
      'Unsupported file version.'
    );
  });

  it('rejects single-bit flip in header iteration count (AAD integrity)', async () => {
    const plaintext = new TextEncoder().encode('iter tamper test');
    const container = await encryptToContainer(plaintext, 'password123');

    // Flip the LSB of the iteration count (byte 8) so the value stays in range
    // and is caught by AAD authentication rather than the range check.
    const tampered = new Uint8Array(container);
    tampered[8] ^= 0x01;

    await expect(decryptFromContainer(tampered, 'password123')).rejects.toThrow(
      'Wrong password or corrupted/tampered file.'
    );
  });

  it('rejects invalid magic bytes', async () => {
    // Build a container with wrong magic
    const bad = new Uint8Array(HEADER_SIZE + 16);
    bad[0] = 0x00; // not 'O'
    bad[1] = 0x52;
    bad[2] = 0x47;
    bad[3] = 0x4E;
    bad[4] = VERSION;

    await expect(decryptFromContainer(bad, 'anything')).rejects.toThrow(
      'Invalid file format.'
    );
  });

  it('rejects unsupported version', async () => {
    const plaintext = new TextEncoder().encode('x');
    const container = await encryptToContainer(plaintext, 'password123');

    const tampered = new Uint8Array(container);
    tampered[4] = 0x02; // unsupported version

    await expect(decryptFromContainer(tampered, 'password123')).rejects.toThrow(
      'Unsupported file version.'
    );
  });

  it('rejects truncated header (< 37 bytes)', async () => {
    const short = new Uint8Array(30); // less than HEADER_SIZE
    short.set(MAGIC, 0);
    short[4] = VERSION;

    await expect(decryptFromContainer(short, 'password123')).rejects.toThrow(
      'File is too small to contain a valid header.'
    );
  });

  it('rejects out-of-range iterations (too low)', async () => {
    // Build a container manually with iterations below MIN_ITERATIONS
    const container = new Uint8Array(HEADER_SIZE + 16);
    container.set(MAGIC, 0);
    container[4] = VERSION;
    // Write 99_999 as big-endian uint32 at offset 5
    container[5] = 0;
    container[6] = 0;
    container[7] = 1;
    container[8] = 99_999 & 0xff; // 99_999 = 0x0001869F
    // Salt, IV, ciphertext are random but irrelevant for iteration check
    crypto.getRandomValues(container.slice(9, 25));
    crypto.getRandomValues(container.slice(25, 37));
    crypto.getRandomValues(container.slice(37));

    await expect(decryptFromContainer(container, 'password123')).rejects.toThrow(
      'Invalid iteration count in header.'
    );
  });

  it('rejects out-of-range iterations (too high)', async () => {
    // Build a container manually with iterations above MAX_ITERATIONS
    const container = new Uint8Array(HEADER_SIZE + 16);
    container.set(MAGIC, 0);
    container[4] = VERSION;
    // Write 9_999_999 (0x0098967F) as big-endian uint32 at offset 5
    container[5] = 0;
    container[6] = 152; // 0x98
    container[7] = 150; // 0x96
    container[8] = 127; // 0x7F
    crypto.getRandomValues(container.slice(9, 25));
    crypto.getRandomValues(container.slice(25, 37));
    crypto.getRandomValues(container.slice(37));

    await expect(decryptFromContainer(container, 'password123')).rejects.toThrow(
      'Invalid iteration count in header.'
    );
  });

  it('rejects empty password', async () => {
    const plaintext = new TextEncoder().encode('x');
    const result = await encryptContainer(plaintext, '', {});
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('Password is required');
  });
});

describe('aes-file-encrypt (tool contract)', () => {
  it('requires exactly one file', async () => {
    const result = await aesFileEncryptTool.run([], {
      values: { action: 'encrypt', password: 'pw', iterations: String(PBKDF2_ITERATIONS) },
      signal: undefined
    });
    expect(result.outputs).toHaveLength(0);
    expect(result.previewText).toContain('exactly one file');
  });

  it('rejects empty password', async () => {
    const result = await aesFileEncryptTool.run([file('a.txt', [1, 2, 3])], {
      values: { action: 'encrypt', password: '', iterations: String(PBKDF2_ITERATIONS) },
      signal: undefined
    });
    expect(result.outputs).toHaveLength(0);
    expect(result.previewText).toContain('Password is required');
  });

  it('rejects oversized file (> 50 MB)', async () => {
    const big = new Uint8Array(50 * 1024 * 1024 + 1);
    const result = await aesFileEncryptTool.run(
      [new File([big], 'big.bin', { type: 'application/octet-stream' })],
      {
        values: { action: 'encrypt', password: 'pw', iterations: String(PBKDF2_ITERATIONS) },
        signal: undefined
      }
    );
    expect(result.outputs).toHaveLength(0);
    expect(result.previewText).toContain('exceeds');
  });

  it('encrypts then decrypts round-trip via tool', async () => {
    const bytes = [72, 101, 108, 108, 111, 32, 87, 111, 114, 108, 100];
    const encResult = await aesFileEncryptTool.run(
      [file('hello.txt', bytes)],
      {
        values: { action: 'encrypt', password: 'roundtrip', iterations: String(PBKDF2_ITERATIONS) },
        signal: undefined
      }
    );
    expect(encResult.outputs).toHaveLength(1);
    expect(encResult.previewText).toContain('Encrypted');

    const encBlob = await encResult.outputs[0].blob.arrayBuffer();
    const encBytes = new Uint8Array(encBlob);

    const decResult = await aesFileEncryptTool.run(
      [new File([encBytes], 'hello.txt.enc', { type: 'application/octet-stream' })],
      {
        values: { action: 'decrypt', password: 'roundtrip', iterations: String(PBKDF2_ITERATIONS) },
        signal: undefined
      }
    );
    expect(decResult.outputs).toHaveLength(1);
    expect(decResult.previewText).toContain('Decrypted');

    const decBlob = await decResult.outputs[0].blob.arrayBuffer();
    const decBytes = new Uint8Array(decBlob);
    expect(bytesEqual(new Uint8Array(bytes), decBytes)).toBe(true);
  });

  it('rejects wrong password via tool with generic message', async () => {
    const bytes = [1, 2, 3, 4, 5];
    const encResult = await aesFileEncryptTool.run(
      [file('secret.txt', bytes)],
      {
        values: { action: 'encrypt', password: 'correct', iterations: String(PBKDF2_ITERATIONS) },
        signal: undefined
      }
    );
    const encBlob = await encResult.outputs[0].blob.arrayBuffer();

    const decResult = await aesFileEncryptTool.run(
      [new File([encBlob], 'secret.txt.enc', { type: 'application/octet-stream' })],
      {
        values: { action: 'decrypt', password: 'wrong', iterations: String(PBKDF2_ITERATIONS) },
        signal: undefined
      }
    );
    expect(decResult.outputs).toHaveLength(0);
    expect(decResult.previewText).toContain('Wrong password or corrupted/tampered file.');
  });

  it('honours abort signal before encrypt', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      aesFileEncryptTool.run([file('a.txt', [1])], {
        values: { action: 'encrypt', password: 'pw', iterations: String(PBKDF2_ITERATIONS) },
        signal: controller.signal
      })
    ).rejects.toThrow(/Abort|Cancelled/);
  });

  it('honours abort signal before decrypt', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      aesFileEncryptTool.run([file('a.enc', [1])], {
        values: { action: 'decrypt', password: 'pw', iterations: String(PBKDF2_ITERATIONS) },
        signal: controller.signal
      })
    ).rejects.toThrow(/Abort|Cancelled/);
  });
});

describe('aes-file-encrypt (no side channels)', () => {
  let consoleLogSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleLogSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('does not call console.log during encrypt', async () => {
    const plaintext = new TextEncoder().encode('no side channels');
    await encryptToContainer(plaintext, 'password123');
    expect(consoleLogSpy).not.toHaveBeenCalled();
  });

  it('does not call console.log during decrypt', async () => {
    const plaintext = new TextEncoder().encode('no side channels');
    const container = await encryptToContainer(plaintext, 'password123');
    await decryptFromContainer(container, 'password123');
    expect(consoleLogSpy).not.toHaveBeenCalled();
  });
});

describe('aes-file-encrypt (container header spec)', () => {
  it('has correct magic bytes at offset 0', async () => {
    const container = await encryptToContainer(new Uint8Array([1]), 'pw');
    expect(container[0]).toBe(0x4F);
    expect(container[1]).toBe(0x52);
    expect(container[2]).toBe(0x47);
    expect(container[3]).toBe(0x4E);
  });

  it('has version byte 0x01 at offset 4', async () => {
    const container = await encryptToContainer(new Uint8Array([1]), 'pw');
    expect(container[4]).toBe(0x01);
  });

  it('stores iteration count as big-endian uint32 at offset 5', async () => {
    const container = await encryptToContainer(new Uint8Array([1]), 'pw', PBKDF2_ITERATIONS);
    const stored = (container[5] << 24) | (container[6] << 16) | (container[7] << 8) | container[8];
    expect(stored).toBe(PBKDF2_ITERATIONS);
  });

  it('has total header size of 37 bytes', async () => {
    const container = await encryptToContainer(new Uint8Array([1, 2, 3]), 'pw');
    expect(container.length).toBeGreaterThanOrEqual(HEADER_SIZE);
    expect(HEADER_SIZE).toBe(37);
  });
});
