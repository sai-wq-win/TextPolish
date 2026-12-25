import { throwIfAborted } from '../utils/pdf-utils';
import { formatBytes } from '../utils/format';
import type { Tool } from './types';

/* ------------------------------------------------------------------ */
/*  Constants                                                         */
/* ------------------------------------------------------------------ */

/** Magic bytes "ORGN" = 0x4F 0x52 0x47 0x4E */
export const MAGIC = new Uint8Array([0x4F, 0x52, 0x47, 0x4E]);
const MAGIC_SIZE = 4;
const VERSION_SIZE = 1;
const ITERATIONS_SIZE = 4;
const SALT_SIZE = 16;
const IV_SIZE = 12;
const KEY_SIZE_BITS = 256;

/** Header: magic(4) + version(1) + iterations(4) + salt(16) + iv(12) = 37 bytes */
export const HEADER_SIZE = MAGIC_SIZE + VERSION_SIZE + ITERATIONS_SIZE + SALT_SIZE + IV_SIZE; // 37

const OFFSET_MAGIC = 0;
const OFFSET_VERSION = 4;
const OFFSET_ITERATIONS = 5;
const OFFSET_SALT = 9;
const OFFSET_IV = 25;
const OFFSET_CIPHERTEXT = 37;

const VERSION = 0x01;
export { VERSION };
export const PBKDF2_ITERATIONS = 600_000; // OWASP baseline
const MIN_ITERATIONS = 100_000;
const MAX_ITERATIONS = 5_000_000; // DoS guardrail

const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50 MB single-shot Web Crypto cap

/* ------------------------------------------------------------------ */
/*  Byte helpers                                                      */
/* ------------------------------------------------------------------ */

function readUint32BE(data: Uint8Array, offset: number): number {
  return (
    ((data[offset] << 24) |
      (data[offset + 1] << 16) |
      (data[offset + 2] << 8) |
      data[offset + 3]) >>> 0
  );
}

function writeUint32BE(data: Uint8Array, offset: number, value: number): void {
  data[offset] = (value >>> 24) & 0xff;
  data[offset + 1] = (value >>> 16) & 0xff;
  data[offset + 2] = (value >>> 8) & 0xff;
  data[offset + 3] = value & 0xff;
}

/** Overwrite buffer contents with zeros where feasible. */
function zeroize(buffer: Uint8Array): void {
  for (let i = 0; i < buffer.length; i++) {
    buffer[i] = 0;
  }
}

/* ------------------------------------------------------------------ */
/*  Key derivation                                                    */
/* ------------------------------------------------------------------ */

/**
 * Derive an AES-256-GCM key from a passphrase using PBKDF2-SHA-256.
 * Honours AbortSignal before and after the (non-cancellable) KDF call.
 */
async function deriveKeyFromPassword(
  password: string,
  salt: Uint8Array,
  iterations: number,
  signal?: AbortSignal
): Promise<CryptoKey> {
  throwIfAborted(signal);

  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  throwIfAborted(signal);

  const key = await crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as unknown as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: KEY_SIZE_BITS },
    false,
    ['encrypt', 'decrypt']
  );

  throwIfAborted(signal);
  return key;
}

/* ------------------------------------------------------------------ */
/*  Container format                                                  */
/* ------------------------------------------------------------------ */

/**
 * Encrypt `plaintext` into a versioned ORGN binary container.
 *
 * Container layout (byte offsets):
 *   0..3     Magic bytes "ORGN" (0x4F 0x52 0x47 0x4E)
 *   4        Format version 0x01
 *   5..8     Big-endian uint32 PBKDF2 iteration count
 *   9..24    16-byte PBKDF2 salt (cryptographically random)
 *   25..36   12-byte AES-GCM IV (cryptographically random)
 *   37..end  AES-256-GCM ciphertext || 16-byte authentication tag
 *
 * The complete 37-byte header is bound as additionalData (AAD) so that
 * any tampering with magic, version, iteration count, salt, or IV is
 * cryptographically rejected on decrypt (AAD integrity).
 */
export async function encryptContainer(
  plaintext: Uint8Array,
  password: string,
  options: { iterations?: number; signal?: AbortSignal }
): Promise<
  | { ok: true; container: Uint8Array }
  | { ok: false; error: string }
> {
  const { signal } = options;
  const iterations = options.iterations ?? PBKDF2_ITERATIONS;

  if (iterations < MIN_ITERATIONS || iterations > MAX_ITERATIONS) {
    return { ok: false, error: 'Iteration count out of safe range.' };
  }

  if (password.length === 0) {
    return { ok: false, error: 'Password is required.' };
  }

  throwIfAborted(signal);

  const salt = crypto.getRandomValues(new Uint8Array(SALT_SIZE));
  const iv = crypto.getRandomValues(new Uint8Array(IV_SIZE));

  throwIfAborted(signal);

  let key: CryptoKey | null = null;
  try {
    key = await deriveKeyFromPassword(password, salt, iterations, signal);

    throwIfAborted(signal);

    // Build header
    const header = new Uint8Array(HEADER_SIZE);
    header.set(MAGIC, OFFSET_MAGIC);
    header[OFFSET_VERSION] = VERSION;
    writeUint32BE(header, OFFSET_ITERATIONS, iterations);
    header.set(salt, OFFSET_SALT);
    header.set(iv, OFFSET_IV);

    throwIfAborted(signal);

    // Header bound as AAD — any header tampering fails decryption
    const ciphertext = await crypto.subtle.encrypt(
      {
        name: 'AES-GCM',
        iv: iv as unknown as BufferSource,
        additionalData: header as unknown as BufferSource,
      },
      key,
      plaintext as unknown as BufferSource
    );

    throwIfAborted(signal);

    const ct = new Uint8Array(ciphertext);
    const container = new Uint8Array(HEADER_SIZE + ct.length);
    container.set(header, 0);
    container.set(ct, OFFSET_CIPHERTEXT);

    // Zeroize our local salt copy (already embedded in container output)
    zeroize(salt);
    zeroize(iv);

    return { ok: true, container };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw err;
    }
    return { ok: false, error: 'Encryption failed.' };
  } finally {
    if (key) {
      // CryptoKey cannot be zeroized directly; drop reference
      key = null;
    }
  }
}

/**
 * Decrypt an ORGN container back to plaintext.
 * Any header or ciphertext tampering is rejected via AAD + GCM authentication tag.
 */
export async function decryptContainer(
  container: Uint8Array,
  password: string,
  options: { signal?: AbortSignal }
): Promise<
  | { ok: true; plaintext: Uint8Array }
  | { ok: false; error: string }
> {
  const { signal } = options;

  throwIfAborted(signal);

  if (container.length < HEADER_SIZE) {
    return { ok: false, error: 'File is too small to contain a valid header.' };
  }

  // Validate magic bytes
  for (let i = 0; i < MAGIC_SIZE; i++) {
    if (container[OFFSET_MAGIC + i] !== MAGIC[i]) {
      return { ok: false, error: 'Invalid file format.' };
    }
  }

  // Validate version
  const version = container[OFFSET_VERSION];
  if (version !== VERSION) {
    return { ok: false, error: 'Unsupported file version.' };
  }

  // Read and validate iteration count
  const iterations = readUint32BE(container, OFFSET_ITERATIONS);
  if (iterations < MIN_ITERATIONS || iterations > MAX_ITERATIONS) {
    return { ok: false, error: 'Invalid iteration count in header.' };
  }

  const salt = container.slice(OFFSET_SALT, OFFSET_SALT + SALT_SIZE);
  const iv = container.slice(OFFSET_IV, OFFSET_IV + IV_SIZE);
  const ciphertext = container.slice(OFFSET_CIPHERTEXT);

  throwIfAborted(signal);

  let key: CryptoKey | null = null;
  try {
    key = await deriveKeyFromPassword(password, salt, iterations, signal);

    throwIfAborted(signal);

    const header = container.slice(0, HEADER_SIZE);

    const plaintext = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: iv as unknown as BufferSource,
        additionalData: header as unknown as BufferSource, // same AAD as encrypt
      },
      key,
      ciphertext as unknown as BufferSource
    );

    throwIfAborted(signal);

    return { ok: true, plaintext: new Uint8Array(plaintext) };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw err;
    }
    // Authentication failure: wrong password, corrupted, or tampered file/header.
    // Return a generic message — never leak which check failed.
    return { ok: false, error: 'Wrong password or corrupted/tampered file.' };
  } finally {
    if (key) {
      key = null;
    }
  }
}

/* ------------------------------------------------------------------ */
/*  Tool                                                              */
/* ------------------------------------------------------------------ */

export const aesFileEncryptTool: Tool = {
  id: 'aes-file-encrypt',
  name: 'AES File Encrypt / Decrypt',
  accepts: ['*'],
  needs: 1,
  maxFiles: 1,
  allowEmptyFiles: false,
  allowClear: true,
  sensitiveOutput: true,
  desc: 'Encrypt or decrypt files locally with AES-256-GCM (PBKDF2-SHA-256, 600k iterations). Nothing is uploaded.',
  icon: '<path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/>',

  optionFields: [
    {
      type: 'select',
      key: 'action',
      label: 'Action',
      defaultValue: 'encrypt',
      choices: [
        { value: 'encrypt', label: 'Encrypt' },
        { value: 'decrypt', label: 'Decrypt' }
      ]
    },
    {
      type: 'textarea',
      key: 'password',
      label: 'Password',
      defaultValue: '',
      placeholder: 'Enter a strong passphrase…'
    },
    {
      type: 'number',
      key: 'iterations',
      label: 'PBKDF2 iterations',
      defaultValue: String(PBKDF2_ITERATIONS),
      placeholder: 'e.g. 600000',
      min: MIN_ITERATIONS
    }
  ],

  async run(files, options) {
    throwIfAborted(options.signal);

    const action = String(options.values.action ?? 'encrypt');
    const password = String(options.values.password ?? '');
    const iterations = Number(String(options.values.iterations ?? String(PBKDF2_ITERATIONS))) || PBKDF2_ITERATIONS;

    if (password.length === 0) {
      return {
        summary: 'AES file operation failed',
        previewText: 'Password is required.',
        copyableItems: [],
        outputs: []
      };
    }

    if (files.length !== 1) {
      return {
        summary: 'AES file operation failed',
        previewText: 'Select exactly one file.',
        copyableItems: [],
        outputs: []
      };
    }

    const file = files[0];
    if (file.size > MAX_FILE_SIZE) {
      return {
        summary: 'AES file operation failed',
        previewText: `File exceeds the ${formatBytes(MAX_FILE_SIZE)} size limit.`,
        copyableItems: [],
        outputs: []
      };
    }

    if (action !== 'encrypt' && action !== 'decrypt') {
      return {
        summary: 'AES file operation failed',
        previewText: 'Invalid action.',
        copyableItems: [],
        outputs: []
      };
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    throwIfAborted(options.signal);

    if (action === 'encrypt') {
      const result = await encryptContainer(bytes, password, { iterations, signal: options.signal });
      throwIfAborted(options.signal);

      if (!result.ok) {
        return {
          summary: 'Encryption failed',
          previewText: result.error,
          copyableItems: [],
          outputs: []
        };
      }

      const outName = file.name + '.enc';
      return {
        summary: 'File encrypted',
        previewText: `Encrypted "${file.name}" → ${outName} (${result.container.byteLength} bytes)`,
        copyableItems: [],
        outputs: [
          {
            name: outName,
            blob: new Blob([result.container as unknown as BlobPart], { type: 'application/octet-stream' })
          }
        ]
      };
    }

    // decrypt
    const result = await decryptContainer(bytes, password, { signal: options.signal });
    throwIfAborted(options.signal);

    if (!result.ok) {
      return {
        summary: 'Decryption failed',
        previewText: result.error,
        copyableItems: [],
        outputs: []
      };
    }

    const outName = file.name.endsWith('.enc')
      ? file.name.slice(0, -MAGIC_SIZE) // strip ".enc"
      : file.name + '.dec';

    return {
      summary: 'File decrypted',
      previewText: `Decrypted "${file.name}" → ${outName} (${result.plaintext.byteLength} bytes)`,
      copyableItems: [],
      outputs: [
        {
          name: outName,
          blob: new Blob([result.plaintext as unknown as BlobPart], { type: 'application/octet-stream' })
        }
      ]
    };
  }
};
