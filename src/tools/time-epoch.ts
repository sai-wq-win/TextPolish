import { t } from '../i18n';
import { readTextFromFile } from '../utils/format';
import type { Tool } from './types';
import { UserInputError } from '../utils/pdf-utils';

export type TimeEpochMode = 'epoch-to-date' | 'date-to-epoch' | 'now';
export type TimeEpochUnit = 'seconds' | 'milliseconds';

const MAX_DATE_MS = 8_640_000_000_000_000;

export interface TimeConversionResult {
  ms: number;
  seconds: number;
  iso: string;
  utc: string;
  local: string;
}

function formatTimeResult(ms: number): TimeConversionResult {
  if (!Number.isFinite(ms) || ms < -MAX_DATE_MS || ms > MAX_DATE_MS) {
    throw new UserInputError(t('err.timeOutOfRange'));
  }
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) {
    throw new UserInputError(t('err.timeInvalidDate'));
  }

  let localStr: string;
  try {
    localStr = new Intl.DateTimeFormat(undefined, {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
      timeZoneName: 'short'
    }).format(d);
  } catch {
    localStr = d.toString();
  }

  return {
    ms,
    seconds: Math.trunc(ms / 1000),
    iso: d.toISOString(),
    utc: d.toUTCString(),
    local: localStr
  };
}

/**
 * Convert an explicit Unix timestamp (in seconds or milliseconds) to date representations.
 * Fractional seconds are rounded to nearest millisecond; out-of-range values throw.
 */
export function convertEpochToDate(raw: string, unit: TimeEpochUnit): TimeConversionResult {
  const trimmed = raw.trim();
  if (!trimmed || !/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(trimmed)) {
    throw new UserInputError(t('err.timeInvalidEpoch'));
  }

  const num = Number(trimmed);
  if (!Number.isFinite(num)) {
    throw new UserInputError(t('err.timeOutOfRange'));
  }

  const ms = unit === 'seconds' ? Math.round(num * 1000) : Math.round(num);
  return formatTimeResult(ms);
}

/**
 * Validate calendar dates like YYYY-MM-DD (rejecting impossible leap days like 2023-02-29)
 * and convert a date/ISO string to Unix timestamps.
 */
export function convertDateToEpoch(raw: string): TimeConversionResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new UserInputError(t('err.timeInvalidDate'));
  }

  // Reject impossible calendar dates in ISO-like YYYY-MM-DD prefixes before Date.parse
  const isoDatePrefix = /^([+-]?\d{4,6})-(\d{2})-(\d{2})(?:[T\s]|$)/.exec(trimmed);
  if (isoDatePrefix) {
    const year = Number(isoDatePrefix[1]);
    const month = Number(isoDatePrefix[2]);
    const day = Number(isoDatePrefix[3]);
    if (month < 1 || month > 12 || day < 1 || day > 31) {
      throw new UserInputError(t('err.timeInvalidDate'));
    }
    const probe = new Date(Date.UTC(year, month - 1, day));
    if (
      probe.getUTCFullYear() !== year ||
      probe.getUTCMonth() !== month - 1 ||
      probe.getUTCDate() !== day
    ) {
      throw new UserInputError(t('err.timeInvalidDate'));
    }
  }

  const ms = Date.parse(trimmed);
  if (!Number.isFinite(ms)) {
    throw new UserInputError(t('err.timeInvalidDate'));
  }
  return formatTimeResult(ms);
}

export const timeEpochTool: Tool = {
  id: 'time-epoch',
  name: 'Unix Timestamp Converter',
  accepts: ['.txt'],
  needs: 0,
  allowEmptyFiles: true,
  allowClear: true,
  desc: 'Convert Unix seconds/milliseconds and ISO 8601 dates between UTC and local time',
  icon: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/>',
  optionFields: [
    {
      type: 'select',
      key: 'mode',
      label: 'Conversion mode',
      defaultValue: 'epoch-to-date',
      choices: [
        { value: 'epoch-to-date', label: 'Unix timestamp -> Date' },
        { value: 'date-to-epoch', label: 'Date / ISO 8601 -> Unix timestamp' },
        { value: 'now', label: 'Current timestamp (Now)' }
      ]
    },
    {
      type: 'select',
      key: 'unit',
      label: 'Timestamp unit (for Unix timestamp -> Date)',
      defaultValue: 'seconds',
      choices: [
        { value: 'seconds', label: 'Seconds (s)' },
        { value: 'milliseconds', label: 'Milliseconds (ms)' }
      ]
    },
    {
      type: 'text',
      key: 'textInput',
      label: 'Timestamp or Date/ISO 8601 string',
      defaultValue: '',
      placeholder: '1700000000 or 2024-02-29T12:00:00Z'
    }
  ],

  async run(files, options) {
    const mode = (String(options.values.mode ?? 'epoch-to-date') as TimeEpochMode) || 'epoch-to-date';
    const unit = (String(options.values.unit ?? 'seconds') as TimeEpochUnit) || 'seconds';
    const textInput = String(options.values.textInput ?? '');

    let res: TimeConversionResult;
    if (mode === 'now') {
      res = formatTimeResult(Date.now());
    } else {
      let source = '';
      if (files.length > 0) {
        source = await readTextFromFile(files[0], options.onProgress, options.signal);
      } else {
        source = textInput;
      }
      if (!source.trim()) {
        throw new UserInputError(t('err.timeNoInput'));
      }
      res = mode === 'epoch-to-date' ? convertEpochToDate(source, unit) : convertDateToEpoch(source);
    }

    const lines = [
      t('prev.timeHeader'),
      `ISO 8601 (UTC): ${res.iso}`,
      `UTC:            ${res.utc}`,
      `Local:          ${res.local}`,
      `Unix seconds:   ${res.seconds}`,
      `Unix ms:        ${res.ms}`,
      '',
      t('prev.timeNote')
    ];

    const report = lines.join('\n');
    return {
      summary: t('sum.timeConverted', { iso: res.iso }),
      previewText: report,
      copyableItems: [res.iso, String(res.seconds), String(res.ms)],
      outputs: [
        {
          name: 'timestamp-conversion.txt',
          blob: new Blob([report], { type: 'text/plain;charset=utf-8' })
        }
      ]
    };
  }
};
