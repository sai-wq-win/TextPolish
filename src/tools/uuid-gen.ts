import { t } from '../i18n';
import { FieldValidationError } from '../utils/pdf-utils';
import type { Tool } from './types';

export const MIN_UUID_COUNT = 1;
export const MAX_UUID_COUNT = 100;

export function generateUuidV4Fallback(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  // Set RFC 4122 version 4 (0100) and variant (10xx) bits
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function generateUuidV4(): string {
  if (typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return generateUuidV4Fallback();
}

export function generateUuidBatch(opts: {
  count: number;
  uppercase: boolean;
  hyphens: boolean;
}): string[] {
  if (!Number.isInteger(opts.count) || opts.count < MIN_UUID_COUNT || opts.count > MAX_UUID_COUNT) {
    throw new FieldValidationError(
      'count',
      t('err.uuidCountRange', { min: MIN_UUID_COUNT, max: MAX_UUID_COUNT })
    );
  }

  const results: string[] = [];
  for (let i = 0; i < opts.count; i++) {
    let id = generateUuidV4();
    if (!opts.hyphens) {
      id = id.replace(/-/g, '');
    }
    if (opts.uppercase) {
      id = id.toUpperCase();
    }
    results.push(id);
  }
  return results;
}

export const uuidGenTool: Tool = {
  id: 'uuid-gen',
  name: 'UUID Generator',
  accepts: [],
  needs: 0,
  allowEmptyFiles: true,
  allowRegenerate: true,
  allowClear: true,
  desc: 'Generate batches of random UUID v4 identifiers locally',
  icon: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9h10M7 15h6"/>',
  optionFields: [
    {
      type: 'number',
      key: 'count',
      label: 'Number of UUIDs (1–100)',
      defaultValue: '5',
      min: MIN_UUID_COUNT
    },
    {
      type: 'checkbox',
      key: 'uppercase',
      label: 'Uppercase hexadecimal',
      defaultValue: false
    },
    {
      type: 'checkbox',
      key: 'hyphens',
      label: 'Include hyphens (8-4-4-4-12)',
      defaultValue: true
    }
  ],

  async run(_files, options) {
    const count = Number(String(options.values.count ?? '5').trim());
    const uppercase = Boolean(options.values.uppercase);
    const hyphens = Boolean(options.values.hyphens);

    const uuids = generateUuidBatch({ count, uppercase, hyphens });
    const outputText = uuids.join('\n');
    const previewLines = [
      t('prev.uuidHeader'),
      t('prev.uuidNote'),
      '',
      ...uuids
    ];

    return {
      summary: t('sum.uuidGenerated', { count: uuids.length }),
      previewText: previewLines.join('\n'),
      copyableItems: uuids,
      outputs: [
        {
          name: 'uuids.txt',
          blob: new Blob([outputText], { type: 'text/plain;charset=utf-8' })
        }
      ]
    };
  }
};
