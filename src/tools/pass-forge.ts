import { t } from '../i18n';
import { FieldValidationError, UserInputError } from '../utils/pdf-utils';
import type { Tool } from './types';

const LOWER = 'abcdefghijklmnopqrstuvwxyz';
const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const NUMBERS = '0123456789';
const AMBIGUOUS = new Set(['0', 'O', 'o', '1', 'l', 'I', '|']);

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;
export const MIN_PASSWORD_COUNT = 1;
export const MAX_PASSWORD_COUNT = 25;

/** Unbiased cryptographic integer in [0, max) using rejection sampling. */
export function randomCryptoInt(max: number): number {
  if (!Number.isInteger(max) || max <= 0 || max > 0xffffffff) {
    throw new RangeError('Invalid upper bound for randomCryptoInt');
  }
  const limit = Math.floor(0x100000000 / max) * max;
  const buf = new Uint32Array(1);
  while (true) {
    crypto.getRandomValues(buf);
    if (buf[0] < limit) {
      return buf[0] % max;
    }
  }
}

export interface PasswordGenOptions {
  length: number;
  count: number;
  lowercase: boolean;
  uppercase: boolean;
  numbers: boolean;
  symbols: boolean;
  excludeAmbiguous: boolean;
  customSymbols: string;
  excludeChars: string;
}

function filterPool(chars: string, excluded: Set<string>, excludeAmbiguous: boolean): string {
  const seen = new Set<string>();
  let out = '';
  for (const ch of chars) {
    if (excluded.has(ch)) continue;
    if (excludeAmbiguous && AMBIGUOUS.has(ch)) continue;
    if (!seen.has(ch)) {
      seen.add(ch);
      out += ch;
    }
  }
  return out;
}

export function generatePasswords(opts: PasswordGenOptions): string[] {
  if (!Number.isInteger(opts.length) || opts.length < MIN_PASSWORD_LENGTH || opts.length > MAX_PASSWORD_LENGTH) {
    throw new FieldValidationError(
      'length',
      t('err.passForgeLength', { min: MIN_PASSWORD_LENGTH, max: MAX_PASSWORD_LENGTH })
    );
  }
  if (!Number.isInteger(opts.count) || opts.count < MIN_PASSWORD_COUNT || opts.count > MAX_PASSWORD_COUNT) {
    throw new FieldValidationError(
      'count',
      t('err.passForgeCount', { min: MIN_PASSWORD_COUNT, max: MAX_PASSWORD_COUNT })
    );
  }

  const excluded = new Set(Array.from(opts.excludeChars));
  const pools: string[] = [];

  if (opts.lowercase) {
    const p = filterPool(LOWER, excluded, opts.excludeAmbiguous);
    if (p.length > 0) pools.push(p);
  }
  if (opts.uppercase) {
    const p = filterPool(UPPER, excluded, opts.excludeAmbiguous);
    if (p.length > 0) pools.push(p);
  }
  if (opts.numbers) {
    const p = filterPool(NUMBERS, excluded, opts.excludeAmbiguous);
    if (p.length > 0) pools.push(p);
  }
  if (opts.symbols) {
    const symSource = opts.customSymbols.trim();
    if (!symSource) {
      throw new FieldValidationError('customSymbols', t('err.passForgeEmptySymbols'));
    }
    const p = filterPool(symSource, excluded, opts.excludeAmbiguous);
    if (p.length === 0) {
      throw new FieldValidationError('customSymbols', t('err.passForgeEmptySymbols'));
    }
    pools.push(p);
  }

  if (pools.length === 0) {
    throw new UserInputError(t('err.passForgeNoCharset'));
  }

  const combined = Array.from(new Set(pools.join(''))).join('');
  if (!combined) {
    throw new UserInputError(t('err.passForgeNoCharset'));
  }

  const results: string[] = [];
  for (let n = 0; n < opts.count; n++) {
    const chars: string[] = [];
    // Ensure at least one character from each enabled pool when length permits
    for (let i = 0; i < pools.length && chars.length < opts.length; i++) {
      const pool = pools[i];
      chars.push(pool[randomCryptoInt(pool.length)]);
    }
    while (chars.length < opts.length) {
      chars.push(combined[randomCryptoInt(combined.length)]);
    }
    // Fisher-Yates shuffle with unbiased cryptographic randomness
    for (let i = chars.length - 1; i > 0; i--) {
      const j = randomCryptoInt(i + 1);
      const tmp = chars[i];
      chars[i] = chars[j];
      chars[j] = tmp;
    }
    results.push(chars.join(''));
  }

  return results;
}

export const passForgeTool: Tool = {
  id: 'pass-forge',
  name: 'Password Generator',
  accepts: [],
  needs: 0,
  allowEmptyFiles: true,
  allowRegenerate: true,
  allowClear: true,
  sensitiveOutput: true,
  desc: 'Generate random passwords with the Web Crypto API',
  icon: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  optionFields: [
    {
      type: 'number',
      key: 'length',
      label: 'Password length (8–128)',
      defaultValue: '16',
      min: MIN_PASSWORD_LENGTH
    },
    {
      type: 'number',
      key: 'count',
      label: 'Number of passwords (1–25)',
      defaultValue: '1',
      min: MIN_PASSWORD_COUNT
    },
    {
      type: 'checkbox',
      key: 'lowercase',
      label: 'Include lowercase (a–z)',
      defaultValue: true
    },
    {
      type: 'checkbox',
      key: 'uppercase',
      label: 'Include uppercase (A–Z)',
      defaultValue: true
    },
    {
      type: 'checkbox',
      key: 'numbers',
      label: 'Include numbers (0–9)',
      defaultValue: true
    },
    {
      type: 'checkbox',
      key: 'symbols',
      label: 'Include symbols',
      defaultValue: true
    },
    {
      type: 'checkbox',
      key: 'excludeAmbiguous',
      label: 'Exclude ambiguous characters (0, O, o, 1, l, I, |)',
      defaultValue: true
    },
    {
      type: 'text',
      key: 'customSymbols',
      label: 'Symbol set',
      defaultValue: '!@#$%^&*()-_=+[]{};:,.?',
      placeholder: '!@#$%^&*'
    },
    {
      type: 'text',
      key: 'excludeChars',
      label: 'Exclude specific characters',
      defaultValue: '',
      placeholder: 'e.g. "\'`\\'
    }
  ],

  async run(_files, options) {
    const length = Number(String(options.values.length ?? '16').trim());
    const count = Number(String(options.values.count ?? '1').trim());
    const passwords = generatePasswords({
      length,
      count,
      lowercase: Boolean(options.values.lowercase),
      uppercase: Boolean(options.values.uppercase),
      numbers: Boolean(options.values.numbers),
      symbols: Boolean(options.values.symbols),
      excludeAmbiguous: Boolean(options.values.excludeAmbiguous),
      customSymbols: String(options.values.customSymbols ?? ''),
      excludeChars: String(options.values.excludeChars ?? '')
    });

    const outputText = passwords.join('\n');
    const previewLines = [
      t('prev.passForgeHeader'),
      t('prev.passForgeMeta', { count: passwords.length, length }),
      t('prev.passForgeSecurityNote'),
      '',
      ...passwords
    ];

    return {
      summary: t('sum.passForgeGenerated', { count: passwords.length, length }),
      previewText: previewLines.join('\n'),
      copyableItems: passwords,
      outputs: [
        {
          name: 'passwords.txt',
          blob: new Blob([outputText], { type: 'text/plain;charset=utf-8' })
        }
      ]
    };
  }
};
