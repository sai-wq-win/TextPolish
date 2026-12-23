import { t } from '../i18n';
import { readTextFromFile } from '../utils/format';
import type { Tool } from './types';
import { UserInputError } from '../utils/pdf-utils';

export type Base64Mode = 'encode' | 'decode';

const B64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/**
 * UTF-8 safe Base64 encoder using TextEncoder and Uint8Array without passing
 * multi-byte Unicode strings directly to btoa().
 */
export function encodeUtf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  if (bytes.length === 0) return '';

  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const hasB1 = i + 1 < bytes.length;
    const hasB2 = i + 2 < bytes.length;
    const b1 = hasB1 ? bytes[i + 1] : 0;
    const b2 = hasB2 ? bytes[i + 2] : 0;

    const triplet = (b0 << 16) | (b1 << 8) | b2;
    chunks.push(
      B64_ALPHABET[(triplet >> 18) & 0x3f] +
        B64_ALPHABET[(triplet >> 12) & 0x3f] +
        (hasB1 ? B64_ALPHABET[(triplet >> 6) & 0x3f] : '=') +
        (hasB2 ? B64_ALPHABET[triplet & 0x3f] : '=')
    );
  }
  return chunks.join('');
}

const B64_LOOKUP = (() => {
  const table = new Int16Array(128).fill(-1);
  for (let i = 0; i < B64_ALPHABET.length; i++) {
    table[B64_ALPHABET.charCodeAt(i)] = i;
  }
  return table;
})();

/**
 * Validate Base64 strictly and decode into UTF-8 text (throwing distinct errors
 * for malformed Base64 syntax vs valid Base64 containing invalid UTF-8 bytes).
 */
export function decodeBase64ToUtf8(raw: string): string {
  const cleaned = raw.replace(/[\r\n\t ]+/g, '');
  if (!cleaned) return '';

  if (cleaned.length % 4 !== 0) {
    throw new UserInputError(t('err.base64Invalid'));
  }

  const paddingMatch = /=+$/.exec(cleaned);
  const padLen = paddingMatch ? paddingMatch[0].length : 0;
  if (padLen > 2) {
    throw new UserInputError(t('err.base64Invalid'));
  }

  const dataLen = cleaned.length - padLen;
  for (let i = 0; i < dataLen; i++) {
    const code = cleaned.charCodeAt(i);
    if (code >= 128 || B64_LOOKUP[code] === -1) {
      throw new UserInputError(t('err.base64Invalid'));
    }
  }

  // Validate non-zero unused padding bits for canonical Base64
  if (padLen === 1) {
    const lastChar = B64_LOOKUP[cleaned.charCodeAt(dataLen - 1)];
    if ((lastChar & 0x03) !== 0) {
      throw new UserInputError(t('err.base64Invalid'));
    }
  } else if (padLen === 2) {
    const lastChar = B64_LOOKUP[cleaned.charCodeAt(dataLen - 1)];
    if ((lastChar & 0x0f) !== 0) {
      throw new UserInputError(t('err.base64Invalid'));
    }
  }

  const outLen = (cleaned.length / 4) * 3 - padLen;
  const bytes = new Uint8Array(outLen);
  let byteIdx = 0;

  for (let i = 0; i < cleaned.length; i += 4) {
    const c0 = B64_LOOKUP[cleaned.charCodeAt(i)];
    const c1 = B64_LOOKUP[cleaned.charCodeAt(i + 1)];
    const isPad2 = cleaned[i + 2] === '=';
    const isPad3 = cleaned[i + 3] === '=';
    const c2 = isPad2 ? 0 : B64_LOOKUP[cleaned.charCodeAt(i + 2)];
    const c3 = isPad3 ? 0 : B64_LOOKUP[cleaned.charCodeAt(i + 3)];

    const triplet = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    bytes[byteIdx++] = (triplet >> 16) & 0xff;
    if (!isPad2) bytes[byteIdx++] = (triplet >> 8) & 0xff;
    if (!isPad3) bytes[byteIdx++] = triplet & 0xff;
  }

  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new UserInputError(t('err.base64InvalidUtf8'));
  }
}

export const base64Tool: Tool = {
  id: 'base64-tool',
  name: 'Base64 Encoder / Decoder',
  accepts: ['.txt', '.b64', '.md', '.json', '.csv'],
  needs: 0,
  allowEmptyFiles: true,
  allowClear: true,
  desc: 'Encode text to UTF-8 Base64 or decode Base64 back to text locally',
  icon: '<path d="M16 18l6-6-6-6"/><path d="M8 6l-6 6 6 6"/>',
  optionFields: [
    {
      type: 'select',
      key: 'mode',
      label: 'Mode',
      defaultValue: 'encode',
      choices: [
        { value: 'encode', label: 'Text -> Base64' },
        { value: 'decode', label: 'Base64 -> Text' }
      ]
    },
    {
      type: 'textarea',
      key: 'textInput',
      label: 'Input text or Base64 (optional if a local file is selected)',
      defaultValue: '',
      placeholder: 'Enter UTF-8 text to encode, or Base64 to decode...'
    }
  ],

  async run(files, options) {
    const mode = (String(options.values.mode ?? 'encode') as Base64Mode) || 'encode';
    const textInput = String(options.values.textInput ?? '');

    let source = '';
    if (files.length > 0) {
      source = await readTextFromFile(files[0], options.onProgress, options.signal);
    } else {
      source = textInput;
    }

    if (!source.length) {
      throw new UserInputError(t('err.base64NoInput'));
    }

    const result = mode === 'encode' ? encodeUtf8ToBase64(source) : decodeBase64ToUtf8(source);
    const previewBody = result.length > 12000 ? `${result.slice(0, 12000)}\n…` : result;

    return {
      summary:
        mode === 'encode'
          ? t('sum.base64Encoded', { chars: result.length })
          : t('sum.base64Decoded', { chars: result.length }),
      previewText: [
        t('prev.base64Note'),
        '',
        previewBody
      ].join('\n'),
      copyableItems: [result],
      outputs: [
        {
          name: mode === 'encode' ? 'encoded-base64.txt' : 'decoded-text.txt',
          blob: new Blob([result], { type: 'text/plain;charset=utf-8' })
        }
      ]
    };
  }
};
