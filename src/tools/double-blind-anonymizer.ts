import { t } from '../i18n';
import { readTextFromFile } from '../utils/format';
import { hasBacktrackingRisk } from '../utils/regex-exec';
import type { Tool } from './types';
import { UserInputError, createAbortError } from '../utils/pdf-utils';

interface AnonymizationRule {
  pattern: RegExp;
  replacement: string;
  description: string;
  maxMatchLength?: number;
  contextFilter?: (match: string, index: number, fullText: string) => boolean;
}

// Section headings that should anchor acknowledgments/funding removal
const ACKNOWLEDGMENT_HEADINGS = [
  'acknowledgments',
  'acknowledgement',
  'funding',
  'funding information',
  'financial support',
  'grant support'
  // 'support' removed - too generic, causes over-redaction
];

// Technical terms that should not be masked
const TECHNICAL_TERMS = new Set([
  'nasa', 'esa', 'cern', 'who', 'fda', 'nih', 'nsf', 'eu', 'uk', 'usa', 'dna', 'rna',
  'pcr', 'elisa', 'hplc', 'gc-ms', 'lc-ms', 'nmr', 'xrd', 'xps', 'sem', 'tem',
  'afm', 'stm', 'ftir', 'uv-vis', 'nir', 'epr', 'mri', 'ct', 'pet', 'eeg', 'meg',
  'anova', 'manova', 't-test', 'chi-square', 'regression', 'correlation', 'p-value',
  'confidence', 'interval', 'standard', 'deviation', 'mean', 'median', 'mode',
  'significant', 'ns', 'nd', 'na', 'etc', 'et al', 'ie', 'eg', 'fig', 'figure',
  'table', 'eq', 'equation', 'ref', 'reference', 'sec', 'section', 'chap', 'chapter'
]);

// Common sentence starters that are not author names
const SENTENCE_STARTERS = new Set([
  'this', 'that', 'these', 'those', 'we', 'the', 'in', 'on', 'at', 'by', 'for',
  'with', 'from', 'to', 'of', 'and', 'or', 'but', 'if', 'then', 'else', 'when',
  'where', 'how', 'why', 'what', 'who', 'which', 'that', 'as', 'is', 'was', 'were',
  'has', 'have', 'had', 'did', 'do', 'does', 'will', 'would', 'could', 'should',
  'may', 'might', 'must', 'can', 'shall', 'our', 'their', 'its', 'his', 'her',
  'this', 'these', 'those', 'such', 'each', 'every', 'all', 'some', 'any', 'no',
  'we', 'they', 'it', 'he', 'she', 'you', 'i'
]);

const DEFAULT_RULES: AnonymizationRule[] = [
  // Email addresses
  { pattern: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g, replacement: '[EMAIL]', description: 'Email addresses', maxMatchLength: 100 },
  // ORCID IDs
  { pattern: /\b\d{4}-\d{4}-\d{4}-\d{3}[\dX]\b/g, replacement: '[ORCID]', description: 'ORCID IDs', maxMatchLength: 20 },
  // URLs
  { pattern: /\bhttps?:\/\/[^\s]{0,200}/g, replacement: '[URL]', description: 'URLs', maxMatchLength: 250 },
  // DOIs
  { pattern: /\b10\.\d{4,9}\/[-._;()/:A-Z0-9]{0,100}\b/gi, replacement: '[DOI]', description: 'DOIs', maxMatchLength: 150 },
  // Grant numbers (common patterns) - require explicit grant/award/contract number after keyword
  { pattern: /\b(?:Grant|Award|Contract)[:\s#]*([A-Z0-9\-\/]{1,50})/gi, replacement: '[GRANT]', description: 'Grant numbers', maxMatchLength: 80 },
  // Institutional affiliations (lines starting with university/institute/department) - only at line start
  { pattern: /^(?:University|Institute|Department|School|College|Laboratory|Lab|Center|Centre|Hospital|Clinic|Foundation|Academy|Corporation|Inc\.|LLC|Ltd\.|Co\.)[^\n]{0,200}/gmi, replacement: '[AFFILIATION]', description: 'Institutional affiliations', maxMatchLength: 250 },
  // Addresses (street, city, state, zip patterns) - run BEFORE author names to prevent "Main St" being masked as name
  // Match lines that look like addresses: start with number, have street name with letters, end with street suffix
  { pattern: /^\d+\s+[A-Za-z][A-Za-z\s]*(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Drive|Dr|Lane|Ln|Court|Ct|Place|Pl|Way|Circle|Cir)\b.*$/gmi, replacement: '[ADDRESS]', description: 'Street addresses', maxMatchLength: 200 },
  // Phone numbers
  { pattern: /\b(?:\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b/g, replacement: '[PHONE]', description: 'Phone numbers', maxMatchLength: 20 },
  // LaTeX \author command
  { pattern: /\\author\s*\{[^}]{0,500}\}/g, replacement: '[AUTHOR]', description: 'LaTeX author command', maxMatchLength: 500 },
  // LaTeX \affil command
  { pattern: /\\affil\s*\{[^}]{0,500}\}/g, replacement: '[AFFILIATION]', description: 'LaTeX affiliation command', maxMatchLength: 500 },
  // LaTeX \thanks command
  { pattern: /\\thanks\s*\{[^}]{0,500}\}/g, replacement: '[GRANT]', description: 'LaTeX thanks command', maxMatchLength: 500 },
  // Author names in byline context (first ~2000 chars, short lines without sentence punctuation)
  // Excludes lines that look like affiliations or addresses
  { 
    pattern: /\b([A-Z][a-z]+(?:\s+[A-Z]\.)?(?:\s+[A-Z][a-z]+)+)\b/g, 
    replacement: '[AUTHOR]', 
    description: 'Author names (byline)',
    maxMatchLength: 100,
    contextFilter: (match, index, fullText) => {
      // Only apply in first 2000 characters
      if (index > 2000) return false;
      
      // Check if in LaTeX author/affil context
      const beforeText = fullText.slice(Math.max(0, index - 100), index);
      if (/\\author|\\affil|\\thanks/i.test(beforeText)) return true;
      
      // Check if on a short line without sentence-ending punctuation (likely byline)
      const lineStart = fullText.lastIndexOf('\n', index) + 1;
      const lineEnd = fullText.indexOf('\n', index);
      const line = fullText.slice(lineStart, lineEnd === -1 ? undefined : lineEnd);
      const trimmedLine = line.trim();
      
      // Byline heuristic: short line (< 200 chars), no sentence punctuation, 
      // 2-6 capitalized words
      if (trimmedLine.length < 200 && !/[.!?]/.test(trimmedLine)) {
        const capitalizedWords = trimmedLine.match(/\b[A-Z][a-z]+\b/g) || [];
        if (capitalizedWords.length >= 2 && capitalizedWords.length <= 6) {
          // Exclude lines that look like affiliations
          const affiliationKeywords = ['university', 'institute', 'department', 'school', 'college', 
            'laboratory', 'lab', 'center', 'centre', 'hospital', 'clinic', 'foundation', 
            'academy', 'corporation', 'inc', 'llc', 'ltd', 'co'];
          const lowerLine = trimmedLine.toLowerCase();
          if (affiliationKeywords.some(kw => lowerLine.includes(kw))) return false;
          
          // Exclude lines that look like addresses (start with number + street)
          if (/^\d+\s+[A-Za-z]/.test(trimmedLine)) return false;
          
          // Also exclude if the matched text itself contains affiliation keywords
          const lowerMatch = match.toLowerCase();
          if (affiliationKeywords.some(kw => lowerMatch.includes(kw))) return false;
          
          return true;
        }
      }
      
      return false;
    }
  },
];

function shouldPreserveAsAuthorName(match: string): boolean {
  const words = match.trim().split(/\s+/);
  // Single word that's a section heading
  if (words.length === 1) {
    const lower = words[0].toLowerCase();
    if (ACKNOWLEDGMENT_HEADINGS.includes(lower)) return true;
    if (TECHNICAL_TERMS.has(lower)) return true;
  }
  // Check if first word is a sentence starter
  if (words.length > 0 && SENTENCE_STARTERS.has(words[0].toLowerCase())) return true;
  // Check if it's all caps (acronym)
  if (match === match.toUpperCase() && match.length >= 2) return true;
  // Check if it contains numbers (likely technical)
  if (/\d/.test(match)) return true;
  // Check for common academic title patterns
  if (/^(Dr|Prof|Mr|Ms|Mrs)\./i.test(match)) return true;
  // Check if last word is a street suffix (e.g., "Main St", "Broadway Ave")
  const streetSuffixes = new Set(['street', 'st', 'avenue', 'ave', 'road', 'rd', 'boulevard', 'blvd', 'drive', 'dr', 'lane', 'ln', 'court', 'ct', 'place', 'pl', 'way', 'circle', 'cir']);
  if (words.length > 0 && streetSuffixes.has(words[words.length - 1].toLowerCase())) return true;
  // Check if it looks like an affiliation (contains university, institute, etc.)
  const affiliationKeywords = ['university', 'institute', 'department', 'school', 'college', 
    'laboratory', 'lab', 'center', 'centre', 'hospital', 'clinic', 'foundation', 
    'academy', 'corporation', 'inc', 'llc', 'ltd', 'co'];
  const lowerMatch = match.toLowerCase();
  if (affiliationKeywords.some(kw => lowerMatch.includes(kw))) return true;
  return false;
}

function removeAcknowledgmentSections(text: string): { text: string; count: number } {
  // Collect all matches first with their positions
  const matches: Array<{ start: number; end: number; heading: string }> = [];
  
  for (const heading of ACKNOWLEDGMENT_HEADINGS) {
    const headingRegex = new RegExp(
      `(^|\\n)\\s*${heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[:\n]([\\s\\S]*?)(?=\\n\\s*(?:References|Bibliography|Abstract|Introduction|Methods|Results|Discussion|Conclusion|Appendix|Supplementary|$))`,
      'gi'
    );
    let match;
    while ((match = headingRegex.exec(text)) !== null) {
      const start = match.index!;
      const end = start + match[0].length;
      matches.push({ start, end, heading });
      // Prevent infinite loop on zero-width matches
      if (match.index === headingRegex.lastIndex) {
        headingRegex.lastIndex++;
      }
    }
  }
  
  // Sort matches by start position (descending) so we can replace from end to start
  matches.sort((a, b) => b.start - a.start);
  
  let result = text;
  let count = 0;
  
  for (const match of matches) {
    const before = result.slice(0, match.start);
    const after = result.slice(match.end);
    result = before + '\n[ACKNOWLEDGMENTS REMOVED]\n' + after;
    count++;
  }
  
  return { text: result, count };
}

function applyAnonymization(text: string, rules: AnonymizationRule[], customPatterns: string[]): { text: string; counts: Record<string, number> } {
  let result = text;
  const counts: Record<string, number> = {};

  // Apply default rules
  for (const rule of rules) {
    const matches: string[] = [];
    let match;
    // Use a safe exec loop with length limit
    const safePattern = new RegExp(rule.pattern.source, rule.pattern.flags);
    while ((match = safePattern.exec(result)) !== null) {
      const matchedText = match[0];
      // Apply length limit to prevent catastrophic matches
      if (rule.maxMatchLength && matchedText.length > rule.maxMatchLength) {
        continue;
      }
      // Apply context filter if provided
      if (rule.contextFilter && !rule.contextFilter(matchedText, match.index, result)) {
        continue;
      }
      // For author names, filter out false positives
      if (rule.description === 'Author names (byline)') {
        if (!shouldPreserveAsAuthorName(matchedText)) {
          matches.push(matchedText);
        }
      } else {
        matches.push(matchedText);
      }
      // Prevent infinite loop on zero-width matches
      if (match.index === safePattern.lastIndex) {
        safePattern.lastIndex++;
      }
    }
    
    if (matches.length > 0) {
      counts[rule.description] = (counts[rule.description] || 0) + matches.length;
      // Replace matches (use a function to avoid re-processing replaced text)
      for (const matchedText of matches) {
        // Escape special regex chars in the matched text for literal replacement
        const escaped = matchedText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        result = result.replace(new RegExp(escaped), rule.replacement);
      }
    }
  }

  // Apply custom patterns with safety limits
  for (const pattern of customPatterns) {
    try {
      // Reject patterns with catastrophic backtracking risk (nested quantifiers, etc.)
      if (hasBacktrackingRisk(pattern)) {
        counts[`Custom (rejected — backtracking risk): ${pattern}`] = (counts[`Custom (rejected — backtracking risk): ${pattern}`] || 0) + 1;
        continue;
      }
      // Additional safety: reject patterns with alternation + quantifier that can cause
      // exponential backtracking (e.g., (a|aa)+, (a|a?)+)
      if (/\((?:[^()\\]|\\.)*\|(?:[^()\\]|\\.)*\)[+*?]/.test(pattern)) {
        counts[`Custom (rejected — backtracking risk): ${pattern}`] = (counts[`Custom (rejected — backtracking risk): ${pattern}`] || 0) + 1;
        continue;
      }
      // Additional safety: reject patterns with unbounded repetitions on groups
      // that could cause exponential backtracking on certain inputs
      if (/(\((?:[^()\\]|\\.)*\)[+*?]{2,})|(\[[^\]]*\]\+?\*)/.test(pattern)) {
        counts[`Custom (rejected — unsafe quantifier): ${pattern}`] = (counts[`Custom (rejected — unsafe quantifier): ${pattern}`] || 0) + 1;
        continue;
      }
      const regex = new RegExp(pattern, 'gi');
      const matches: Array<{ text: string; index: number }> = [];
      let match: RegExpExecArray | null;
      // Collect matches with indices (up to 100)
      regex.lastIndex = 0;
      while ((match = regex.exec(result)) !== null && matches.length < 100) {
        matches.push({ text: match[0], index: match.index });
        if (match[0].length === 0) {
          regex.lastIndex++;
        }
      }
      if (matches.length > 0) {
        counts[`Custom: ${pattern}`] = (counts[`Custom: ${pattern}`] || 0) + matches.length;
        // Replace from end to start to preserve indices
        for (let i = matches.length - 1; i >= 0; i--) {
          const m = matches[i];
          const before = result.slice(0, m.index);
          const after = result.slice(m.index + m.text.length);
          result = before + '[REDACTED]' + after;
        }
      }
    } catch {
      // Invalid regex, skip
      counts[`Custom (invalid): ${pattern}`] = (counts[`Custom (invalid): ${pattern}`] || 0) + 1;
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
  lines.push('');
  lines.push('LIMITATION: Complete anonymization cannot be guaranteed. Contextual information,');
  lines.push('writing style, self-citations, and unique methodological details may still reveal identity.');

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
      label: 'Mask author-like names in byline context',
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
      label: 'Remove acknowledgments/funding sections (by heading)',
      defaultValue: true
    },
    {
      type: 'textarea',
      key: 'customPatterns',
      label: 'Custom regex patterns (one per line, max 100 matches each; nested quantifiers rejected)',
      defaultValue: '',
      placeholder: 'PROJ-\\d+\nCONF-\\d{4}'
    },
    {
      type: 'textarea',
      key: 'textInput',
      label: 'Manuscript text (optional if file selected)',
      defaultValue: '',
      placeholder: 'Paste manuscript text here...'
    }
  ],

  async run(files, opts) {
    if (opts.signal?.aborted) {
      throw createAbortError();
    }

    const maskNames = opts.values.maskNames !== false;
    const maskEmails = opts.values.maskEmails !== false;
    const maskOrcids = opts.values.maskOrcids !== false;
    const maskUrls = opts.values.maskUrls !== false;
    const maskDois = opts.values.maskDois !== false;
    const maskGrants = opts.values.maskGrants !== false;
    const maskAffiliations = opts.values.maskAffiliations !== false;
    const maskAddresses = opts.values.maskAddresses !== false;
    const maskPhones = opts.values.maskPhones !== false;
    const removeAcknowledgments = opts.values.removeAcknowledgments !== false;
    const customPatternsText = String(opts.values.customPatterns ?? '');
    const textInput = String(opts.values.textInput ?? '');

    const rawParts: string[] = [];
    for (const file of files) {
      if (opts.signal?.aborted) throw createAbortError();
      rawParts.push(await readTextFromFile(file, opts.onProgress, opts.signal));
    }
    if (files.length === 0 && textInput.trim().length > 0) {
      rawParts.push(textInput);
    }

    const combined = rawParts.join('\n\n');
    if (!combined.trim()) {
      throw new UserInputError(t('err.anonNoText'));
    }

    const activeRules = DEFAULT_RULES.filter(r => {
      if (r.description === 'Author names (byline)') return maskNames;
      if (r.description === 'Email addresses') return maskEmails;
      if (r.description === 'ORCID IDs') return maskOrcids;
      if (r.description === 'URLs') return maskUrls;
      if (r.description === 'DOIs') return maskDois;
      if (r.description === 'Grant numbers') return maskGrants;
      if (r.description === 'Institutional affiliations') return maskAffiliations;
      if (r.description === 'Street addresses') return maskAddresses;
      if (r.description === 'Phone numbers') return maskPhones;
      if (r.description === 'LaTeX author command') return maskNames;
      if (r.description === 'LaTeX affiliation command') return maskAffiliations;
      if (r.description === 'LaTeX thanks command') return maskGrants;
      return false;
    });

    const customPatterns = customPatternsText.split('\n').map(p => p.trim()).filter(Boolean);

    // First, remove acknowledgment sections if enabled
    let processedText = combined;
    let ackCount = 0;
    if (removeAcknowledgments) {
      const { text, count } = removeAcknowledgmentSections(processedText);
      processedText = text;
      ackCount = count;
    }

    // Then apply anonymization
    const { text: anonymized, counts } = applyAnonymization(processedText, activeRules, customPatterns);
    
    if (ackCount > 0) {
      counts['Acknowledgments section'] = ackCount;
    }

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