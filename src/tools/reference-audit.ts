import { parseBibTeX, type BibEntry } from '../utils/bibtex-parser';
import { escapeHtml, extOf, normalizeDoi, readTextFromFile } from '../utils/format';
import { FieldValidationError } from '../utils/pdf-utils';
import type { Tool } from './types';

export interface ReferenceAuditResult {
  bibCount: number;
  citedKeysInText: string[];
  matchedKeys: string[];
  missingInBib: string[];
  uncitedInManuscript: string[];
  validDois: Array<{ key: string; doi: string }>;
  invalidDois: Array<{ key: string; rawDoi: string }>;
  missingCoreFields: Array<{ key: string; missing: string[] }>;
}

const VALID_DOI_RE = /^10\.\d{4,9}\/[^\s"<>]+$/;

export function extractInlineCitationKeys(text: string): string[] {
  const keys = new Set<string>();

  // Match Pandoc / Markdown [@key; @key2] and LaTeX \cite{a,b} / \citep{...} / \citet{...}
  // The boundary guard keeps e-mail addresses (e.g. jose@example.com) from being read as citations
  // without rejecting legitimate citations after quotes, brackets, punctuation or Pandoc's `-@key`.
  for (const m of text.matchAll(/(?:^|[^A-Za-z0-9._%+])@([A-Za-z][A-Za-z0-9_.:-]*)/g)) {
    const k = m[1];
    if (!/^(?:article|book|inproceedings|misc|phdthesis|mastersthesis|incollection|techreport|unpublished|string|preamble|comment)$/i.test(k)) {
      keys.add(k);
    }
  }
  for (const m of text.matchAll(/\\cite[a-z*]*\{([^}]+)\}/gi)) {
    for (const part of m[1].split(',')) {
      const k = part.trim();
      if (k) keys.add(k);
    }
  }

  return Array.from(keys).sort();
}

export function auditManuscriptAndBib(
  manuscriptText: string,
  bibText: string
): ReferenceAuditResult {
  const citedKeysInText = extractInlineCitationKeys(manuscriptText);
  const entries: BibEntry[] = bibText.trim() ? parseBibTeX(bibText) : [];

  const bibKeyMap = new Map<string, BibEntry>();
  for (const entry of entries) {
    bibKeyMap.set(entry.key, entry);
  }

  const matchedKeys: string[] = [];
  const missingInBib: string[] = [];
  for (const key of citedKeysInText) {
    if (bibKeyMap.has(key)) matchedKeys.push(key);
    else missingInBib.push(key);
  }

  const citedSet = new Set(citedKeysInText);
  const uncitedInManuscript =
    citedKeysInText.length > 0
      ? entries.map(e => e.key).filter(k => !citedSet.has(k))
      : [];

  const validDois: Array<{ key: string; doi: string }> = [];
  const invalidDois: Array<{ key: string; rawDoi: string }> = [];
  const missingCoreFields: Array<{ key: string; missing: string[] }> = [];

  for (const entry of entries) {
    const missing: string[] = [];
    if (!entry.fields.get('author') && !entry.fields.get('editor')) missing.push('author/editor');
    if (!entry.fields.get('title')) missing.push('title');
    if (!entry.fields.get('year') && !entry.fields.get('date')) missing.push('year');
    if (missing.length > 0) missingCoreFields.push({ key: entry.key, missing });

    const doiVal = entry.fields.get('doi');
    if (doiVal) {
      const norm = normalizeDoi(doiVal);
      if (VALID_DOI_RE.test(norm)) {
        validDois.push({ key: entry.key, doi: norm });
      } else {
        invalidDois.push({ key: entry.key, rawDoi: doiVal });
      }
    }
  }

  return {
    bibCount: entries.length,
    citedKeysInText,
    matchedKeys,
    missingInBib,
    uncitedInManuscript,
    validDois,
    invalidDois,
    missingCoreFields
  };
}

export const referenceAuditTool: Tool = {
  id: 'reference-audit',
  name: 'Citation & reference auditor',
  accepts: ['.txt', '.md', '.docx', '.bib'],
  needs: 1,
  allowEmptyFiles: true,
  desc: 'Cross-check manuscript citations against .bib entries and validate DOIs',
  icon: '<path d="M9 17H7A5 5 0 0 1 7 7h2"/><path d="M15 7h2a5 5 0 1 1 0 10h-2"/><line x1="8" x2="16" y1="12" y2="12"/>',
  optionFields: [
    {
      type: 'textarea',
      key: 'manuscriptText',
      label: 'Manuscript text (optional if TXT/MD/DOCX selected; uses @key or \\cite{key})',
      defaultValue: '',
      placeholder: 'As shown by [@smith2024], local tools improve confidentiality.'
    },
    {
      type: 'textarea',
      key: 'bibText',
      label: 'BibTeX entries (optional if .bib file selected)',
      defaultValue: '',
      placeholder: '@article{smith2024, author={Smith, Jane}, title={Local Tools}, year={2024}, doi={10.1000/xyz}}'
    },
    {
      type: 'select',
      key: 'format',
      label: 'Output format',
      defaultValue: 'md',
      choices: [
        { value: 'md', label: 'Markdown report (.md)' },
        { value: 'txt', label: 'Plain text report (.txt)' }
      ]
    }
  ],

  async run(files, options) {
    const msParts: string[] = [];
    const bibParts: string[] = [];

    for (const file of files) {
      if (extOf(file.name) === '.bib') {
        bibParts.push(await readTextFromFile(file, options.onProgress, options.signal));
      } else {
        msParts.push(await readTextFromFile(file, options.onProgress, options.signal));
      }
    }

    const pastedMs = String(options.values.manuscriptText ?? '').trim();
    const pastedBib = String(options.values.bibText ?? '').trim();
    if (pastedMs) msParts.push(pastedMs);
    if (pastedBib) bibParts.push(pastedBib);

    const manuscript = msParts.join('\n\n');
    const bib = bibParts.join('\n\n');

    if (!manuscript.trim() && !bib.trim()) {
      throw new FieldValidationError(
        'bibText',
        'Select a .bib and/or manuscript file, or paste content in the options above.'
      );
    }

    const audit = auditManuscriptAndBib(manuscript, bib);
    const fmt = options.values.format === 'txt' ? 'txt' : 'md';

    const reportLines: string[] = [
      '# Citation & Reference Cross-Check Report',
      '',
      `Bibliography entries parsed: ${audit.bibCount}`,
      `Inline citation keys detected in manuscript: ${audit.citedKeysInText.length}`,
      `Matched keys: ${audit.matchedKeys.length}`,
      `Missing from .bib: ${audit.missingInBib.length}`,
      `Uncited .bib entries: ${audit.uncitedInManuscript.length}`,
      `Valid normalized DOIs: ${audit.validDois.length} | Invalid DOI strings: ${audit.invalidDois.length}`,
      ''
    ];

    if (audit.missingInBib.length > 0) {
      reportLines.push('## Cited in manuscript but missing from .bib', ...audit.missingInBib.map(k => `- ${k}`), '');
    }
    if (audit.uncitedInManuscript.length > 0) {
      reportLines.push('## In .bib but uncited in manuscript', ...audit.uncitedInManuscript.map(k => `- ${k}`), '');
    }
    if (audit.invalidDois.length > 0) {
      reportLines.push(
        '## Invalid or malformed DOIs',
        ...audit.invalidDois.map(d => `- ${d.key}: "${d.rawDoi}"`),
        ''
      );
    }
    if (audit.missingCoreFields.length > 0) {
      reportLines.push(
        '## BibTeX entries missing core fields',
        ...audit.missingCoreFields.map(e => `- ${e.key}: missing ${e.missing.join(', ')}`),
        ''
      );
    }

    const reportText = reportLines.join('\n');

    const checks = [
      {
        label: 'Cited keys resolved in BibTeX',
        pass: audit.missingInBib.length === 0,
        detail:
          audit.missingInBib.length === 0
            ? `${audit.matchedKeys.length} key(s) resolved cleanly.`
            : `Missing keys: ${audit.missingInBib.join(', ')}`
      },
      {
        label: 'Uncited bibliography entries',
        pass: audit.uncitedInManuscript.length === 0,
        detail:
          audit.uncitedInManuscript.length === 0
            ? 'No uncited .bib entries flagged.'
            : `Uncited: ${audit.uncitedInManuscript.join(', ')}`
      },
      {
        label: 'DOI syntax & normalization',
        pass: audit.invalidDois.length === 0,
        detail: `${audit.validDois.length} valid DOI(s); ${audit.invalidDois.length} malformed.`
      },
      {
        label: 'Required BibTeX metadata (author/title/year)',
        pass: audit.missingCoreFields.length === 0,
        detail:
          audit.missingCoreFields.length === 0
            ? `All ${audit.bibCount} entries carry author, title, and year.`
            : `${audit.missingCoreFields.length} entry/entries missing required metadata.`
      }
    ];

    const previewHtml = `
      <div class="studio-preview">
        <div class="studio-check-list">
          ${checks
            .map(
              c =>
                `<div class="studio-check ${c.pass ? 'is-pass' : 'is-warn'}"><strong>${c.pass ? 'PASS' : 'CHECK'}: ${escapeHtml(c.label)}</strong><span>${escapeHtml(c.detail)}</span></div>`
            )
            .join('')}
        </div>
      </div>
    `;

    return {
      summary: `${audit.bibCount} .bib entries · ${audit.missingInBib.length} missing keys · ${audit.invalidDois.length} invalid DOIs`,
      previewText: reportText,
      previewHtml,
      outputs: [
        {
          name: `reference-audit-report.${fmt}`,
          blob: new Blob([reportText], {
            type: fmt === 'md' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8'
          })
        }
      ]
    };
  }
};
