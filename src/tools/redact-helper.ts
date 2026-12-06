import { t } from '../i18n';
import { extOf, readTextFromFile } from '../utils/format';
import type { Tool } from './types';

export interface RedactOptions {
  emails: boolean;
  phones: boolean;
  ids: boolean;
}

export interface RedactResult {
  maskedText: string;
  emailCount: number;
  phoneCount: number;
  idCount: number;
  samples: string[];
}

const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
// Avoid lookbehind so Safari <16.4 never throws a parse-time SyntaxError.
// Match +intl (2-4 groups, 7-15 digits), (area) number, or 3-group local numbers; skip 4x4 ORCID-like chains via suffix guard.
const PHONE_RE =
  /(^|[^\w+])((?:\+\d{1,3}(?:[\s.-]?\(?\d{1,5}\)?){2,4})|(?:\(\d{2,5}\)[\s.-]?\d{3,4}[\s.-]?\d{3,4})|(?:\d{2,4}[\s.-]\d{3,4}[\s.-]\d{4}))(?![\w-])/g;
// Avoid lookbehind and avoid corrupting DOI path numbers (e.g. 10.1000/12345678) or hyphenated ORCIDs (0000-0002-...).
const ID_RE =
  /(^|[^/\w.-])(\d{3}-\d{2}-\d{4}|[A-Z]{2,4}[- ]?\d{5,10}|\d{8,12})(?![\w-])/g;

function maskSampleValue(kind: 'EMAIL' | 'PHONE' | 'ID', raw: string): string {
  if (kind === 'EMAIL') {
    const at = raw.indexOf('@');
    if (at <= 0) return '[EMAIL] ***';
    const local = raw.slice(0, at);
    const domain = raw.slice(at + 1);
    return `[EMAIL] ${local[0]}***@${domain}`;
  }
  const tail = raw.slice(-Math.min(3, raw.length));
  return `[${kind}] ***${tail}`;
}

export function redactText(text: string, opts: RedactOptions): RedactResult {
  let masked = text;
  const samples: string[] = [];
  let emailCount = 0;
  let phoneCount = 0;
  let idCount = 0;

  if (opts.emails) {
    masked = masked.replace(EMAIL_RE, match => {
      emailCount++;
      if (samples.length < 15) samples.push(maskSampleValue('EMAIL', match));
      return '[REDACTED-EMAIL]';
    });
  }

  if (opts.phones) {
    masked = masked.replace(PHONE_RE, (full, lead: string, match: string) => {
      const digitsOnly = match.replace(/\D/g, '');
      // Guard against matching 4-4-4 numeric segments inside ORCIDs/long serials or numbers < 7 digits
      if (digitsOnly.length < 7 || digitsOnly.length > 15 || /^\d{4}-\d{4}-\d{4}$/.test(match)) {
        return full;
      }
      phoneCount++;
      if (samples.length < 15) samples.push(maskSampleValue('PHONE', match));
      return `${lead}[REDACTED-PHONE]`;
    });
  }

  if (opts.ids) {
    masked = masked.replace(ID_RE, (_full, lead: string, match: string) => {
      idCount++;
      if (samples.length < 15) samples.push(maskSampleValue('ID', match));
      return `${lead}[REDACTED-ID]`;
    });
  }

  return { maskedText: masked, emailCount, phoneCount, idCount, samples };
}

export const redactHelperTool: Tool = {
  id: 'redact-helper',
  name: 'Redact helper',
  accepts: ['.txt', '.md', '.docx'],
  needs: 1,
  desc: 'Mask emails, phones & ID patterns locally',
  icon: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  optionFields: [
    { type: 'checkbox', key: 'emails', label: 'Mask email addresses', defaultValue: true },
    { type: 'checkbox', key: 'phones', label: 'Mask phone numbers', defaultValue: true },
    { type: 'checkbox', key: 'ids', label: 'Mask ID-like numbers (SSN, student IDs)', defaultValue: true }
  ],

  async run(files, options) {
    const opts: RedactOptions = {
      emails: Boolean(options.values.emails),
      phones: Boolean(options.values.phones),
      ids: Boolean(options.values.ids)
    };
    if (!opts.emails && !opts.phones && !opts.ids) {
      throw new Error(t('err.noRedactSelected'));
    }

    const hasDocx = files.some(f => extOf(f.name) === '.docx');
    const parts: string[] = [];
    for (const file of files) {
      const raw = await readTextFromFile(file, options.onProgress);
      parts.push(files.length > 1 ? `--- ${file.name} ---\n${raw}` : raw);
    }

    const res = redactText(parts.join('\n\n'), opts);
    const total = res.emailCount + res.phoneCount + res.idCount;
    const baseName = files.length === 1 ? files[0].name.replace(/\.[^.]+$/, '') : 'redacted-files';

    const preview = [
      t('note.redactDisclaimer'),
      ...(hasDocx ? [t('note.redactDocxPlain')] : []),
      '----------------------------------------',
      `Emails masked: ${res.emailCount}`,
      `Phones masked: ${res.phoneCount}`,
      `IDs masked:    ${res.idCount}`,
      ...(res.samples.length > 0 ? ['', 'Sample matches found (masked):', ...res.samples] : ['', 'No matching patterns found.']),
      '',
      '=== MASKED EXCERPT ===',
      res.maskedText.length > 900 ? `${res.maskedText.slice(0, 900)}…` : res.maskedText
    ].join('\n');

    return {
      summary: t('sum.redact', {
        total,
        emails: res.emailCount,
        phones: res.phoneCount,
        ids: res.idCount
      }),
      previewText: preview,
      outputs: [
        {
          name: `${baseName}-redacted.txt`,
          blob: new Blob([res.maskedText], { type: 'text/plain;charset=utf-8' })
        }
      ]
    };
  }
};
