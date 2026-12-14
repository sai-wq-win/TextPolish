import { t } from '../i18n';
import { readTextFromFile } from '../utils/format';
import type { Tool } from './types';

interface AnonymizationRule {
  pattern: RegExp;
  replacement: string;
  description: string;
}

const DEFAULT_RULES: AnonymizationRule[] = [
  // Author names (simple heuristic - capitalized words that look like names)
  { pattern: /\b([A-Z][a-z]+(?:\s+[A-Z]\.)?(?:\s+[A-Z][a-z]+)+)/g, replacement: '[AUTHOR]', description: 'Author names' },
  // Email addresses
  { pattern: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g, replacement: '[EMAIL]', description: 'Email addresses' },
  // ORCID IDs
  { pattern: /\b\d{4}-\d{4}-\d{4}-\d{3}[\dX]\b/g, replacement: '[ORCID]', description: 'ORCID IDs' },
  // URLs
  { pattern: /\bhttps?:\/\/[^\s]+/g, replacement: '[URL]', description: 'URLs' },
  // DOIs
  { pattern: /\b10\.\d{4,9}\/[-._;()/:A-Z0-9]+\b/gi, replacement: '[DOI]', description: 'DOIs' },
  // Grant numbers (common patterns)
  { pattern: /\b(?:Grant|Award|Contract|Funding)[:\s#]*([A-Z0-9\-\/]+)/gi, replacement: '[GRANT]', description: 'Grant numbers' },
  // Institutional affiliations (lines starting with university/institute/department)
  { pattern: /^(?:University|Institute|Department|School|College|Laboratory|Lab|Center|Centre|Hospital|Clinic|Foundation|Academy|Corporation|Inc\.|LLC|Ltd\.|Co\.)[^\n]*/gmi, replacement: '[AFFILIATION]', description: 'Institutional affiliations' },
  // Addresses (street, city, state, zip patterns)
  { pattern: /\b\d+\s+[A-Za-z\s]+(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Drive|Dr|Lane|Ln|Court|Ct|Place|Pl|Way|Circle|Cir)\b[^\n]*/gi, replacement: '[ADDRESS]', description: 'Street addresses' },
  // Phone numbers
  { pattern: /\b(?:\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b/g, replacement: '[PHONE]', description: 'Phone numbers' },
  // Acknowledgments section
  { pattern: /(?:Acknowledgments?|Funding)[:\s\S]*?(?=\n\s*(?:References|Bibliography|$))/gi, replacement: '[ACKNOWLEDGMENTS REMOVED]', description: 'Acknowledgments section' },
];

function applyAnonymization(text: string, rules: AnonymizationRule[], customPatterns: string[]): { text: string; counts: Record<string, number> } {
  let result = text;
  const counts: Record<string, number> = {};

  // Apply default rules
  for (const rule of rules) {
    const matches = result.match(rule.pattern);
    if (matches) {
      counts[rule.description] = (counts[rule.description] || 0) + matches.length;
      result = result.replace(rule.pattern, rule.replacement);
    }
  }

  // Apply custom patterns
  for (const pattern of customPatterns) {
    try {
      const regex = new RegExp(pattern, 'gi');
      const matches = result.match(regex);
      if (matches) {
        counts[`Custom: ${pattern}`] = (counts[`Custom: ${pattern}`] || 0) + matches.length;
        result = result.replace(regex, '[REDACTED]');
      }
    } catch {
      // Invalid regex, skip
    }
  }

  return { text: result, counts };
}

function generateReport(counts: Record<string, number>, originalLength: number, anonymizedLength: number): string {
  const lines = [
    'Double-Blind Anonymization Report',
    '=================================',
    `Original length: ${originalLength} characters`,
    `Anonymized length: ${anonymizedLength} characters`,
    `Reduction: ${originalLength - anonymizedLength} characters`,
    '',
    'Patterns matched:',
    '-----------------'
  ];

  let total = 0;
  for (const [desc, count] of Object.entries(counts)) {
    lines.push(`  ${desc}: ${count}`);
    total += count;
  }
  lines.push(`  Total: ${total}`);
  lines.push('');
  lines.push('NOTE: This tool uses pattern matching only. Always manually review the anonymized document');
  lines.push('for remaining identifying information such as self-citations, unique methodology descriptions,');
  lines.push('dataset names, or other contextual clues that could reveal author identity.');

  return lines.join('\n');
}

export const doubleBlindAnonymizerTool: Tool = {
  id: 'double-blind-anonymizer',
  name: 'Double-Blind Manuscript Anonymizer',
  accepts: ['.txt', '.md', '.tex'],
  needs: 0,
  allowEmptyFiles: true,
  allowClear: true,
  desc: 'Anonymize manuscripts for double-blind peer review by masking author names, affiliations, emails, and other identifying information',
  icon: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/><line x1="9" y1="7" x2="9" y2="7"/>',
  optionFields: [
    {
      type: 'checkbox',
      key: 'maskNames',
      label: 'Mask author-like names',
      defaultValue: true
    },
    {
      type: 'checkbox',
      key: 'maskEmails',
      label: 'Mask email addresses',
      defaultValue: true
    },
    {
      type: 'checkbox',
      key: 'maskOrcids',
      label: 'Mask ORCID IDs',
      defaultValue: true
    },
    {
      type: 'checkbox',
      key: 'maskUrls',
      label: 'Mask URLs',
      defaultValue: true
    },
    {
      type: 'checkbox',
      key: 'maskDois',
      label: 'Mask DOIs',
      defaultValue: true
    },
    {
      type: 'checkbox',
      key: 'maskGrants',
      label: 'Mask grant/funding numbers',
      defaultValue: true
    },
    {
      type: 'checkbox',
      key: 'maskAffiliations',
      label: 'Mask institutional affiliations',
      defaultValue: true
    },
    {
      type: 'checkbox',
      key: 'maskAddresses',
      label: 'Mask street addresses',
      defaultValue: true
    },
    {
      type: 'checkbox',
      key: 'maskPhones',
      label: 'Mask phone numbers',
      defaultValue: true
    },
    {
      type: 'checkbox',
      key: 'removeAcknowledgments',
      label: 'Remove acknowledgments/funding section',
      defaultValue: true
    },
    {
      type: 'textarea',
      key: 'customPatterns',
      label: 'Custom regex patterns (one per line)',
      defaultValue: '',
      placeholder: 'Pattern 1\nPattern 2'
    },
    {
      type: 'textarea',
      key: 'textInput',
      label: 'Manuscript text (optional if file selected)',
      defaultValue: '',
      placeholder: 'Paste manuscript text here...'
    }
  ],

  async run(files, options) {
    const maskNames = Boolean(options.values.maskNames);
    const maskEmails = Boolean(options.values.maskEmails);
    const maskOrcids = Boolean(options.values.maskOrcids);
    const maskUrls = Boolean(options.values.maskUrls);
    const maskDois = Boolean(options.values.maskDois);
    const maskGrants = Boolean(options.values.maskGrants);
    const maskAffiliations = Boolean(options.values.maskAffiliations);
    const maskAddresses = Boolean(options.values.maskAddresses);
    const maskPhones = Boolean(options.values.maskPhones);
    const removeAcknowledgments = Boolean(options.values.removeAcknowledgments);
    const customPatternsText = String(options.values.customPatterns ?? '');
    const textInput = String(options.values.textInput ?? '');

    const rawParts: string[] = [];
    for (const file of files) {
      rawParts.push(await readTextFromFile(file, options.onProgress, options.signal));
    }
    if (files.length === 0 && textInput.trim().length > 0) {
      rawParts.push(textInput);
    }

    const combined = rawParts.join('\n\n');
    if (!combined.trim()) {
      throw new Error('No manuscript text provided. Paste text or select a file.');
    }

    const activeRules = DEFAULT_RULES.filter(r => {
      if (r.description === 'Author names') return maskNames;
      if (r.description === 'Email addresses') return maskEmails;
      if (r.description === 'ORCID IDs') return maskOrcids;
      if (r.description === 'URLs') return maskUrls;
      if (r.description === 'DOIs') return maskDois;
      if (r.description === 'Grant numbers') return maskGrants;
      if (r.description === 'Institutional affiliations') return maskAffiliations;
      if (r.description === 'Street addresses') return maskAddresses;
      if (r.description === 'Phone numbers') return maskPhones;
      if (r.description === 'Acknowledgments section') return removeAcknowledgments;
      return false;
    });

    const customPatterns = customPatternsText.split('\n').map(p => p.trim()).filter(Boolean);

    const { text: anonymized, counts } = applyAnonymization(combined, activeRules, customPatterns);
    const report = generateReport(counts, combined.length, anonymized.length);

    const previewLines: string[] = [
      t('prev.anonHeader'),
      t('prev.anonOriginal', { count: combined.length }),
      t('prev.anonAnonymized', { count: anonymized.length }),
      t('prev.anonPatterns', { count: Object.keys(counts).length }),
      t('prev.anonTotal', { count: Object.values(counts).reduce((a, b) => a + b, 0) }),
      '',
      t('prev.anonPreviewHeader'),
      anonymized.length > 3000 ? `${anonymized.slice(0, 3000)}\n…` : anonymized
    ];

    return {
      summary: t('sum.anonDone', { patterns: Object.keys(counts).length, total: Object.values(counts).reduce((a, b) => a + b, 0) }),
      previewText: previewLines.join('\n'),
      copyableItems: [anonymized, report],
      outputs: [
        {
          name: 'manuscript-anonymized.txt',
          blob: new Blob([anonymized], { type: 'text/plain;charset=utf-8' })
        },
        {
          name: 'anonymization-report.txt',
          blob: new Blob([report], { type: 'text/plain;charset=utf-8' })
        }
      ]
    };
  }
};