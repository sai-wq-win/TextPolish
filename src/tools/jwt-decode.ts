import { t } from '../i18n';
import { readTextFromFile } from '../utils/format';
import type { Tool } from './types';
import { UserInputError } from '../utils/pdf-utils';

export interface DecodedJwt {
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  alg: string | null;
  typ: string | null;
  signatureSegment: string;
  claims: Array<{
    key: string;
    value: string;
    isoDate?: string;
    status?: 'expired' | 'not-yet-valid' | 'active';
  }>;
}

const B64_LOOKUP = (() => {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const table = new Int16Array(128).fill(-1);
  for (let i = 0; i < alphabet.length; i++) {
    table[alphabet.charCodeAt(i)] = i;
  }
  return table;
})();

export function decodeBase64UrlToUtf8(segment: string): string {
  if (!segment || !/^[A-Za-z0-9_-]+$/.test(segment)) {
    throw new UserInputError(t('err.jwtInvalidBase64'));
  }

  let b64 = segment.replace(/-/g, '+').replace(/_/g, '/');
  const mod = b64.length % 4;
  if (mod === 1) {
    throw new UserInputError(t('err.jwtInvalidBase64'));
  }
  if (mod === 2) b64 += '==';
  else if (mod === 3) b64 += '=';

  const padLen = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  const outLen = (b64.length / 4) * 3 - padLen;
  const bytes = new Uint8Array(outLen);
  let byteIdx = 0;

  for (let i = 0; i < b64.length; i += 4) {
    const c0 = B64_LOOKUP[b64.charCodeAt(i)];
    const c1 = B64_LOOKUP[b64.charCodeAt(i + 1)];
    const isPad2 = b64[i + 2] === '=';
    const isPad3 = b64[i + 3] === '=';
    const c2 = isPad2 ? 0 : B64_LOOKUP[b64.charCodeAt(i + 2)];
    const c3 = isPad3 ? 0 : B64_LOOKUP[b64.charCodeAt(i + 3)];
    const triplet = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;

    bytes[byteIdx++] = (triplet >> 16) & 0xff;
    if (!isPad2) bytes[byteIdx++] = (triplet >> 8) & 0xff;
    if (!isPad3) bytes[byteIdx++] = triplet & 0xff;
  }

  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new UserInputError(t('err.jwtInvalidUtf8'));
  }
}

function parseJsonObjectSegment(rawJson: string, part: 'header' | 'payload'): Record<string, unknown> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new UserInputError(t('err.jwtInvalidJson', { part }));
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new UserInputError(t('err.jwtInvalidJson', { part }));
  }
  return parsed as Record<string, unknown>;
}

function formatNumericClaimDate(val: unknown): string | undefined {
  if (typeof val !== 'number' || !Number.isFinite(val)) return undefined;
  const ms = val * 1000;
  if (ms < -8_640_000_000_000_000 || ms > 8_640_000_000_000_000) return undefined;
  const d = new Date(ms);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

export function decodeJwtToken(token: string, nowMs = Date.now()): DecodedJwt {
  const cleaned = token.trim();
  if (!cleaned) {
    throw new UserInputError(t('err.jwtNoInput'));
  }

  const segments = cleaned.split('.');
  if (segments.length !== 3 || !segments[0] || !segments[1]) {
    throw new UserInputError(t('err.jwtInvalidSegments'));
  }

  const headerJson = decodeBase64UrlToUtf8(segments[0]);
  const payloadJson = decodeBase64UrlToUtf8(segments[1]);
  const header = parseJsonObjectSegment(headerJson, 'header');
  const payload = parseJsonObjectSegment(payloadJson, 'payload');

  const standardKeys = ['iss', 'sub', 'aud', 'exp', 'nbf', 'iat', 'jti'] as const;
  const claims: DecodedJwt['claims'] = [];
  const nowSec = nowMs / 1000;

  for (const key of standardKeys) {
    if (!Object.prototype.hasOwnProperty.call(payload, key)) continue;
    const rawVal = payload[key];
    const displayVal = typeof rawVal === 'string' ? rawVal : JSON.stringify(rawVal);
    if (key === 'exp' || key === 'nbf' || key === 'iat') {
      const isoDate = formatNumericClaimDate(rawVal);
      let status: 'expired' | 'not-yet-valid' | 'active' | undefined;
      if (typeof rawVal === 'number' && Number.isFinite(rawVal)) {
        if (key === 'exp') {
          status = rawVal <= nowSec ? 'expired' : 'active';
        } else if (key === 'nbf') {
          status = rawVal > nowSec ? 'not-yet-valid' : 'active';
        }
      }
      claims.push({ key, value: displayVal, isoDate, status });
    } else {
      claims.push({ key, value: displayVal });
    }
  }

  return {
    header,
    payload,
    alg: typeof header.alg === 'string' ? header.alg : null,
    typ: typeof header.typ === 'string' ? header.typ : null,
    signatureSegment: segments[2],
    claims
  };
}

export const jwtDecodeTool: Tool = {
  id: 'jwt-decode',
  name: 'JWT Decoder',
  accepts: ['.txt', '.jwt'],
  needs: 0,
  allowEmptyFiles: true,
  allowClear: true,
  sensitiveOutput: true,
  desc: 'Decode JWT headers and payload claims locally without verifying signatures',
  icon: '<rect x="3" y="11" width="18" height="10" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  optionFields: [
    {
      type: 'textarea',
      key: 'textInput',
      label: 'JWT token (stored in transient memory only; never persisted or logged)',
      defaultValue: '',
      placeholder: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.signature'
    }
  ],

  async run(files, options) {
    const textInput = String(options.values.textInput ?? '');
    let source = '';
    if (files.length > 0) {
      source = await readTextFromFile(files[0], options.onProgress, options.signal);
    } else {
      source = textInput;
    }

    const decoded = decodeJwtToken(source);
    const headerPretty = JSON.stringify(decoded.header, null, 2);
    const payloadPretty = JSON.stringify(decoded.payload, null, 2);

    const lines: string[] = [
      t('prev.jwtSecurityNotice'),
      t('prev.jwtSharedEnvWarn'),
      '',
      `alg: ${decoded.alg ?? '(unspecified)'} · typ: ${decoded.typ ?? '(unspecified)'}`,
      '',
      '=== HEADER ===',
      headerPretty,
      '',
      '=== PAYLOAD ===',
      payloadPretty
    ];

    if (decoded.claims.length > 0) {
      lines.push('', '=== STANDARD CLAIMS ===');
      for (const c of decoded.claims) {
        const extra = [
          c.isoDate ? c.isoDate : '',
          c.status === 'expired'
            ? '(expired per local clock)'
            : c.status === 'not-yet-valid'
              ? '(not yet valid per local clock)'
              : ''
        ]
          .filter(Boolean)
          .join(' ');
        lines.push(`  ${c.key}: ${c.value}${extra ? ` [${extra}]` : ''}`);
      }
    }

    const report = lines.join('\n');
    return {
      summary: t('sum.jwtDecoded', { alg: decoded.alg ?? 'unknown' }),
      previewText: report,
      copyableItems: [payloadPretty, headerPretty],
      outputs: []
    };
  }
};
