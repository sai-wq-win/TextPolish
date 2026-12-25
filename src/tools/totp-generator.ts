import { t } from '../i18n';
import { throwIfAborted } from '../utils/pdf-utils';
import type { Tool } from './types';

/**
 * Decode a base32 string (RFC 4648) to bytes.
 * Rejects invalid characters and padding.
 */
export function decodeBase32(input: string): { ok: true; bytes: Uint8Array } | { ok: false; error: string } {
  const cleaned = input.replace(/\s/g, '').toUpperCase();
  if (cleaned.length === 0) {
    return { ok: false, error: 'Secret key is empty.' };
  }
  // Remove padding
  const unpadded = cleaned.replace(/=+$/, '');
  if (unpadded.length === 0) {
    return { ok: false, error: 'Secret key contains only padding.' };
  }

  const base32Chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let buffer = 0;
  let bitsLeft = 0;
  const out: number[] = [];

  for (let i = 0; i < unpadded.length; i++) {
    const ch = unpadded[i];
    const val = base32Chars.indexOf(ch);
    if (val === -1) {
      return { ok: false, error: `Invalid base32 character: "${ch}".` };
    }
    buffer = (buffer << 5) | val;
    bitsLeft += 5;
    if (bitsLeft >= 8) {
      out.push((buffer >> (bitsLeft - 8)) & 0xff);
      bitsLeft -= 8;
    }
  }

  return { ok: true, bytes: new Uint8Array(out) };
}

/**
 * HMAC-SHA1 using Web Crypto.
 */
async function hmacSha1(key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    key as BufferSource,
    { name: 'HMAC', hash: { name: 'SHA-1' } },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', cryptoKey, data as BufferSource);
  return new Uint8Array(sig);
}

/**
 * Generate a TOTP code (RFC 6238).
 * secret: base32-encoded shared secret
 * period: time step in seconds (default 30)
 * digits: code length (default 6)
 */
export async function generateTotp(
  secretBase32: string,
  period: number,
  digits: number,
  nowSeconds?: number
): Promise<{ ok: true; code: string; expiresIn: number } | { ok: false; error: string }> {
  const decoded = decodeBase32(secretBase32);
  if (!decoded.ok) {
    return { ok: false, error: decoded.error };
  }

  if (!Number.isInteger(period) || period <= 0 || period > 86400) {
    return { ok: false, error: 'Time step must be an integer between 1 and 86400 seconds.' };
  }
  if (digits !== 6 && digits !== 8) {
    return { ok: false, error: 'Code length must be 6 or 8 digits.' };
  }

  const now = nowSeconds ?? Math.floor(Date.now() / 1000);
  let counter = BigInt(Math.floor(now / period));
  const counterBytes = new Uint8Array(8);
  for (let i = 7; i >= 0; i--) {
    counterBytes[i] = Number(counter & 0xffn);
    counter >>= 8n;
  }

  const mac = await hmacSha1(decoded.bytes, counterBytes);
  throwIfAborted(undefined);

  // Dynamic truncation (RFC 4226)
  const offset = mac[mac.length - 1] & 0x0f;
  const binary =
    ((mac[offset] & 0x7f) << 24) |
    ((mac[offset + 1] & 0xff) << 16) |
    ((mac[offset + 2] & 0xff) << 8) |
    (mac[offset + 3] & 0xff);

  const otp = binary % Math.pow(10, digits);
  const code = otp.toString().padStart(digits, '0');

  const expiresIn = period - (now % period);

  return { ok: true, code, expiresIn };
}

export const totpGeneratorTool: Tool = {
  id: 'totp-generator',
  name: 'TOTP Authenticator',
  accepts: [],
  needs: 0,
  allowEmptyFiles: true,
  allowClear: true,
  sensitiveOutput: true,
  desc: 'Generate time-based one-time passwords (RFC 6238) locally with secret key entry.',
  icon: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="M9 12l2 2 4-4"/><path d="M12 18V6"/>',

  optionFields: [
    {
      type: 'textarea',
      key: 'secret',
      label: 'Secret key (base32)',
      defaultValue: '',
      placeholder: 'Enter base32 secret key from your authenticator app…'
    },
    {
      type: 'number',
      key: 'period',
      label: 'Time step (seconds)',
      defaultValue: '30',
      placeholder: 'e.g. 30',
      min: 1
    },
    {
      type: 'select',
      key: 'digits',
      label: 'Code length (digits)',
      defaultValue: '6',
      choices: [
        { value: '6', label: '6 digits' },
        { value: '8', label: '8 digits' }
      ]
    }
  ],

  async run(_files, options) {
    throwIfAborted(options.signal);
    const secret = String(options.values.secret ?? '');
    const period = Number(String(options.values.period ?? '30')) || 30;
    const digits = Number(String(options.values.digits ?? '6')) || 6;

    if (secret.trim().length === 0) {
      return {
        summary: t('tool.totp-generator.name'),
        previewText: t('empty.totpSecret'),
        copyableItems: [],
        outputs: []
      };
    }

    const result = await generateTotp(secret, period, digits);
    throwIfAborted(options.signal);

    if (!result.ok) {
      return {
        summary: 'TOTP generation failed',
        previewText: result.error,
        copyableItems: [],
        outputs: []
      };
    }

    return {
      summary: `TOTP code: ${result.code} (expires in ${result.expiresIn}s)`,
      previewText: `Current code: ${result.code}\nExpires in: ${result.expiresIn}s\n\nThis code is generated locally using RFC 6238 (TOTP) with HMAC-SHA1. Nothing is transmitted.`,
      copyableItems: [result.code],
      outputs: [
        {
          name: 'totp-code.txt',
          blob: new Blob([result.code], { type: 'text/plain;charset=utf-8' })
        }
      ]
    };
  }
};
