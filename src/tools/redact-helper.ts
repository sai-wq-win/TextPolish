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

// Unicode-aware: the project supports Japanese, Chinese, Korean and Arabic, so addresses such as
// jose@example.es with accents or jane@例え.jp must be caught. No lookbehind (Safari < 16.4).
const EMAIL_RE = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.\p{L}{2,}/gu;
// "+CC" followed by any grouping (+91 98765 43210, +44 20 7946 0958, +33 1 42 68 55 00).
const PHONE_INTL_RE = /\+\d[\d\s().-]{7,17}\d/g;
// National formats need separators between groups so plain years and counts are not matched.
// Includes the 5+5 mobile format (98765 43210).
const PHONE_NATIONAL_RE =
  /(^|[^\w])((?:\(\d{1,4}\)|\d{1,4})[\s.-]\d{3,4}[\s.-]\d{3,4}|\d{5}[\s.-]\d{5})(?![\w-])/g;
// 13–19 digits with optional single space/hyphen separators: payment-card-like numbers.
// Lead boundary (no lookbehind) keeps DOI paths such as 10.1000/1234567890123456 out of scope.
const CARD_RE = /(^|[^/\w.-])(\d(?:[ -]?\d){12,18})(?![\w-])/g;
// ORCID/ISNI iDs start with 000x; payment cards never do, so dashed 4-4-4-4 cards are still masked.
const ORCID_RE = /^000\d-\d{4}-\d{4}-\d{3}[\dX]$/;
const IBAN_RE = /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,3})?\b/gi;
// Protects DOIs/ORCIDs and academic prefixes (FIG 12345, ISO 27001, NY 10001) from false positives.
const ID_RE =
  /(^|[^/\w.-])(\d{3}-\d{2}-\d{4}|(?:ID|STU|EMP|SID|UID|REF|SSN|TIN|MRN|PAT)[- :\u00A0]?\d{5,10}|[A-Z]{2,4}-\d{5,10}|\d{8,12})(?![\w-])/g;
const NON_ID_PREFIX_RE = /^(?:FIG|TBL|TAB|EQ|SEC|CH|ISO|IEC|RFC|IEEE|DOI|ISBN|ISSN|PMID|VOL|NO|APP|PART)-/i;

function maskSampleValue(kind: 'EMAIL' | 'PHONE' | 'ID', raw: string): string {
  if (kind === 'EMAIL') {
    const at = raw.indexOf('@');
    if (at <= 0) return '[EMAIL] ***';
    return `[EMAIL] ${raw[0]}***@***.***`;
  }
  const digitCount = raw.replace(/\D/g, '').length;
  return `[${kind}] [masked, ${digitCount || raw.length} ${digitCount ? 'digits' : 'chars'}]`;
}

/** 7–15 digits (ITU E.164 maximum) and not an ORCID-style 4-4-4 group. */
function plausiblePhone(match: string): boolean {
  const digits = match.replace(/\D/g, '').length;
  return digits >= 7 && digits <= 15 && !/^\d{4}-\d{4}-\d{4}$/.test(match);
}

type Kind = 'email' | 'phone' | 'id';
interface Hit {
  start: number;
  end: number;
  kind: Kind;
}

// Digit blocks whose characters are one UTF-16 unit each, so folding keeps every offset aligned
// with the original text: Arabic-Indic, Persian, Devanagari, Odia and fullwidth digits.
const DIGIT_BLOCK_STARTS = [0x0660, 0x06f0, 0x0966, 0x0b66, 0xff10];
function foldDigits(text: string): string {
  return text.replace(/[\u0660-\u0669\u06F0-\u06F9\u0966-\u096F\u0B66-\u0B6F\uFF10-\uFF19]/g, ch => {
    const code = ch.charCodeAt(0);
    const base = DIGIT_BLOCK_STARTS.filter(b => b <= code).pop() as number;
    return String(code - base);
  }).replace(/\uFF0B/g, '+')
    .replace(/[\uFF0D\u2010-\u2013]/g, '-')
    .replace(/[\u3000\u00A0]/g, ' ');
}

function collect(
  re: RegExp,
  text: string,
  kind: Kind,
  hits: Hit[],
  lead = false,
  accept: (match: string) => boolean = () => true
): void {
  re.lastIndex = 0;
  for (const m of text.matchAll(re)) {
    const full = m[0];
    const offset = m.index ?? 0;
    const start = lead ? offset + (m[1]?.length ?? 0) : offset;
    const end = offset + full.length;
    if (!accept(text.slice(start, end))) continue;
    // A "+" glued to a preceding word character is not a country-code prefix.
    if (kind === 'phone' && text[start] === '+' && start > 0 && /[\p{L}\p{N}]/u.test(text[start - 1])) continue;
    hits.push({ start, end, kind });
  }
}

export function redactText(text: string, opts: RedactOptions): RedactResult {
  const folded = foldDigits(text);
  const hits: Hit[] = [];
  if (opts.emails) collect(EMAIL_RE, folded, 'email', hits);
  if (opts.phones) collect(PHONE_INTL_RE, folded, 'phone', hits, false, plausiblePhone);
  if (opts.ids) {
    // IBAN before card: an IBAN's digit tail would otherwise be claimed as a card number.
    collect(IBAN_RE, folded, 'id', hits);
    collect(CARD_RE, folded, 'id', hits, true, match => !ORCID_RE.test(match));
  }
  if (opts.phones) collect(PHONE_NATIONAL_RE, folded, 'phone', hits, true, plausiblePhone);
  if (opts.ids) collect(ID_RE, folded, 'id', hits, true, match => !NON_ID_PREFIX_RE.test(match));

  // Earlier (higher-priority) hits win; anything overlapping an accepted hit is dropped so no
  // fragment of a longer number is left behind with a different label.
  const accepted: Hit[] = [];
  for (const hit of hits) {
    if (!accepted.some(a => hit.start < a.end && a.start < hit.end)) accepted.push(hit);
  }
  accepted.sort((a, b) => a.start - b.start);

  const samples: string[] = [];
  let emailCount = 0;
  let phoneCount = 0;
  let idCount = 0;
  let masked = '';
  let cursor = 0;
  for (const hit of accepted) {
    masked += text.slice(cursor, hit.start);
    if (hit.kind === 'email') { emailCount++; masked += '[REDACTED-EMAIL]'; }
    else if (hit.kind === 'phone') { phoneCount++; masked += '[REDACTED-PHONE]'; }
    else { idCount++; masked += '[REDACTED-ID]'; }
    if (samples.length < 15) samples.push(maskSampleValue(hit.kind.toUpperCase() as 'EMAIL' | 'PHONE' | 'ID', folded.slice(hit.start, hit.end)));
    cursor = hit.end;
  }
  masked += text.slice(cursor);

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
      const raw = await readTextFromFile(file, options.onProgress, options.signal);
      parts.push(files.length > 1 ? `--- ${file.name} ---\n${raw}` : raw);
    }

    const res = redactText(parts.join('\n\n'), opts);
    const total = res.emailCount + res.phoneCount + res.idCount;
    const baseName = files.length === 1 ? files[0].name.replace(/\.[^.]+$/, '') : 'redacted-files';

    const preview = [
      t('note.redactDisclaimer'),
      ...(hasDocx ? [t('note.redactDocxPlain')] : []),
      '----------------------------------------',
      t('prev.redactEmails', { count: res.emailCount }),
      t('prev.redactPhones', { count: res.phoneCount }),
      t('prev.redactIds', { count: res.idCount }),
      ...(res.samples.length > 0 ? ['', t('prev.redactSamples'), ...res.samples] : ['', t('prev.redactNone')]),
      '',
      t('prev.redactExcerpt'),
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
