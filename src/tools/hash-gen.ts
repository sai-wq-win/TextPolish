import { t } from '../i18n';
import { formatBytes } from '../utils/format';
import { throwIfAborted } from '../utils/pdf-utils';
import type { Tool } from './types';

export type HashAlgorithm = 'SHA-1' | 'SHA-256' | 'SHA-384' | 'SHA-512';

export const SUPPORTED_HASH_ALGORITHMS: readonly HashAlgorithm[] = [
  'SHA-1',
  'SHA-256',
  'SHA-384',
  'SHA-512'
];

export const MAX_HASH_FILE_BYTES = 50 * 1024 * 1024; // 50 MB in-memory Web Crypto bound

export function bytesToHex(buffer: ArrayBuffer): string {
  const view = new Uint8Array(buffer);
  let hex = '';
  for (let i = 0; i < view.length; i++) {
    hex += view[i].toString(16).padStart(2, '0');
  }
  return hex;
}

export async function digestBytes(algorithm: HashAlgorithm, bytes: ArrayBuffer | Uint8Array): Promise<string> {
  if (!SUPPORTED_HASH_ALGORITHMS.includes(algorithm)) {
    throw new Error(t('err.hashUnsupportedAlgorithm'));
  }
  const inputBuffer: ArrayBuffer =
    bytes instanceof ArrayBuffer
      ? bytes
      : bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength && bytes.buffer instanceof ArrayBuffer
        ? bytes.buffer
        : new Uint8Array(bytes).slice().buffer;
  const digest = await crypto.subtle.digest(algorithm, inputBuffer);
  return bytesToHex(digest);
}

export const hashGenTool: Tool = {
  id: 'hash-gen',
  name: 'Hash Generator',
  accepts: ['*'],
  needs: 0,
  maxFiles: 1,
  allowEmptyFiles: true,
  allowClear: true,
  desc: 'Compute SHA-1, SHA-256, SHA-384, and SHA-512 digests locally',
  icon: '<path d="M4 9h16M4 15h16M10 3L8 21M16 3l-2 18"/>',
  optionFields: [
    {
      type: 'select',
      key: 'algorithm',
      label: 'Hash algorithm',
      defaultValue: 'SHA-256',
      choices: [
        { value: 'SHA-256', label: 'SHA-256 (recommended)' },
        { value: 'SHA-384', label: 'SHA-384' },
        { value: 'SHA-512', label: 'SHA-512' },
        { value: 'SHA-1', label: 'SHA-1 (legacy — not for security)' }
      ]
    },
    {
      type: 'textarea',
      key: 'textInput',
      label: 'Text to hash (optional if a local file is selected)',
      defaultValue: '',
      placeholder: 'Paste text here to compute its cryptographic digest locally...'
    }
  ],

  async run(files, options) {
    const rawAlg = String(options.values.algorithm ?? 'SHA-256');
    const algorithm = (SUPPORTED_HASH_ALGORITHMS.includes(rawAlg as HashAlgorithm)
      ? rawAlg
      : 'SHA-256') as HashAlgorithm;
    const textInput = String(options.values.textInput ?? '');

    let data: ArrayBuffer | Uint8Array;
    let sourceLabel: string;

    if (files.length > 0) {
      const file = files[0];
      if (file.size > MAX_HASH_FILE_BYTES) {
        throw new Error(t('err.hashFileTooLarge', { max: formatBytes(MAX_HASH_FILE_BYTES) }));
      }
      const buffer = await file.arrayBuffer();
      throwIfAborted(options.signal);
      data = buffer;
      sourceLabel = `${file.name} (${formatBytes(file.size)})`;
    } else if (textInput.length > 0) {
      const encoded = new TextEncoder().encode(textInput);
      data = encoded;
      sourceLabel = `${encoded.byteLength} bytes (UTF-8 text)`;
    } else {
      throw new Error(t('err.hashNoInput'));
    }

    const hex = await digestBytes(algorithm, data);
    throwIfAborted(options.signal);

    const lines = [
      t('prev.hashHeader'),
      t('prev.hashAlgorithm', { algorithm }),
      t('prev.hashSource', { source: sourceLabel }),
      '',
      hex,
      ''
    ];

    if (algorithm === 'SHA-1') {
      lines.push(t('prev.hashSha1Warning'));
    }
    lines.push(t('prev.hashDisclaimer'));

    return {
      summary: t('sum.hashGenerated', { algorithm }),
      previewText: lines.join('\n'),
      copyableItems: [hex],
      outputs: [
        {
          name: `${algorithm.toLowerCase()}-digest.txt`,
          blob: new Blob([`${hex}\n`], { type: 'text/plain;charset=utf-8' })
        }
      ]
    };
  }
};
