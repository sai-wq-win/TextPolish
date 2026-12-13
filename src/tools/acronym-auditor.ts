import { t } from '../i18n';
import { readTextFromFile } from '../utils/format';
import type { Tool } from './types';

interface AcronymFinding {
  acronym: string;
  firstOccurrence: number; // character index
  definition: string | null;
  issueType: 'undefined' | 'unused' | 'redefined' | 'inconsistent-case' | 'inconsistent-plural' | 'defined-after-use' | 'multiple-definitions';
  severity: 'error' | 'warning' | 'info';
  suggestedAction: string;
  occurrences: number[];
  definitions: Array<{ text: string; position: number }>;
}

interface AcronymState {
  acronym: string;
  firstUse: number | null; // First use OUTSIDE of definitions
  definitions: Array<{ text: string; position: number }>;
  allOccurrences: number[]; // All occurrences including inside definitions
  occurrencesOutsideDefs: number[]; // Occurrences outside definitions
  definitionRanges: Array<{ start: number; end: number }>; // Ranges of definition text
  ignored: boolean;
}

const COMMON_FALSE_POSITIVES = new Set([
  'A', 'I', 'OK', 'USA', 'UK', 'EU', 'UN', 'NASA', 'FBI', 'CIA', 'DNA', 'RNA', 'HIV',
  'CPU', 'GPU', 'RAM', 'ROM', 'USB', 'HTML', 'CSS', 'JS', 'API', 'URL', 'HTTP', 'HTTPS',
  'SQL', 'XML', 'JSON', 'YAML', 'TOML', 'CSV', 'TSV', 'PDF', 'DOC', 'DOCX', 'XLS', 'XLSX',
  'PNG', 'JPG', 'JPEG', 'GIF', 'SVG', 'MP3', 'MP4', 'AVI', 'MOV', 'ZIP', 'TAR', 'GZ',
  'MD', 'TXT', 'LOG', 'TMP', 'TEMP', 'CACHE', 'CONFIG', 'DEFAULT', 'EXAMPLE', 'TEST',
  'MIN', 'MAX', 'AVG', 'SUM', 'COUNT', 'ID', 'UUID', 'GUID', 'SHA', 'MD5', 'AES', 'RSA',
  'GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'HEAD', 'OPTIONS', 'CRUD', 'REST', 'SOAP',
  'TCP', 'UDP', 'IP', 'DNS', 'DHCP', 'SSH', 'TLS', 'SSL', 'HTTPS', 'FTP', 'SFTP',
  'AI', 'ML', 'DL', 'NN', 'CNN', 'RNN', 'LSTM', 'GRU', 'BERT', 'GPT', 'NLP', 'CV',
  'AR', 'VR', 'MR', 'XR', 'IoT', 'IIoT', 'SaaS', 'PaaS', 'IaaS', 'DevOps', 'CI', 'CD',
  'QA', 'QC', 'R&D', 'HR', 'IT', 'PR', 'CEO', 'CTO', 'CFO', 'COO', 'VP', 'SVP', 'EVP'
]);

const UNITS = new Set([
  'KG', 'G', 'MG', 'UG', 'LB', 'OZ', 'KM', 'M', 'CM', 'MM', 'UM', 'NM',
  'S', 'MS', 'US', 'NS', 'HZ', 'KHZ', 'MHZ', 'GHZ', 'V', 'MV', 'KV',
  'A', 'MA', 'UA', 'W', 'MW', 'KW', 'J', 'KJ', 'CAL', 'KCAL', 'EV', 'KEV', 'MEV', 'GEV',
  'PA', 'KPA', 'MPA', 'BAR', 'ATM', 'PSI', 'L', 'ML', 'UL', 'M3', 'CM3', 'MM3',
  'C', 'F', 'K', 'R', 'MOL', 'MMOL', 'UMOL', 'NMOL', 'PMOL'
]);

const CHEMICAL_ELEMENTS = new Set([
  'H', 'HE', 'LI', 'BE', 'B', 'C', 'N', 'O', 'F', 'NE', 'NA', 'MG', 'AL', 'SI', 'P', 'S', 'CL', 'AR',
  'K', 'CA', 'SC', 'TI', 'V', 'CR', 'MN', 'FE', 'CO', 'NI', 'CU', 'ZN', 'GA', 'GE', 'AS', 'SE', 'BR', 'KR',
  'RB', 'SR', 'Y', 'ZR', 'NB', 'MO', 'TC', 'RU', 'RH', 'PD', 'AG', 'CD', 'IN', 'SN', 'SB', 'TE', 'I', 'XE',
  'CS', 'BA', 'LA', 'CE', 'PR', 'ND', 'PM', 'SM', 'EU', 'GD', 'TB', 'DY', 'HO', 'ER', 'TM', 'YB', 'LU',
  'HF', 'TA', 'W', 'RE', 'OS', 'IR', 'PT', 'AU', 'HG', 'TL', 'PB', 'BI', 'PO', 'AT', 'RN', 'FR', 'RA',
  'AC', 'TH', 'PA', 'U', 'NP', 'PU', 'AM', 'CM', 'BK', 'CF', 'ES', 'FM', 'MD', 'NO', 'LR', 'RF', 'DB',
  'SG', 'BH', 'HS', 'MT', 'DS', 'RG', 'CN', 'NH', 'FL', 'MC', 'LV', 'TS', 'OG'
]);

function isLikelyAcronym(word: string): boolean {
  // Must be 2+ uppercase letters, possibly with numbers
  if (!/^[A-Z]{2,}[A-Z0-9]*$/.test(word)) return false;
  if (word.length > 10) return false;
  if (COMMON_FALSE_POSITIVES.has(word)) return false;
  if (UNITS.has(word)) return false;
  if (CHEMICAL_ELEMENTS.has(word)) return false;
  return true;
}

function isPositionInRange(pos: number, ranges: Array<{ start: number; end: number }>): boolean {
  return ranges.some(r => pos >= r.start && pos < r.end);
}

function extractPotentialAcronyms(text: string): Map<string, AcronymState> {
  const acronyms = new Map<string, AcronymState>();

  // Find all potential acronyms with their positions
  const wordsWithPositions: Array<{ word: string; start: number; end: number }> = [];
  const wordRegex = /\b([A-Z][A-Z0-9]{1,9})\b/g;
  let match;
  while ((match = wordRegex.exec(text)) !== null) {
    wordsWithPositions.push({
      word: match[1],
      start: match.index,
      end: match.index + match[0].length
    });
  }

  // Look for parenthetical definitions: "Full Name (ACRONYM)"
  const defRegex = /([A-Za-z][A-Za-z0-9\s\-]{2,})\s*\(([A-Z]{2,}[A-Z0-9]*)\)/g;
  const definitions = new Map<string, Array<{ text: string; position: number; range: { start: number; end: number } }>>();

  while ((match = defRegex.exec(text)) !== null) {
    const fullForm = match[1].trim();
    const acronym = match[2].toUpperCase();
    if (isLikelyAcronym(acronym)) {
      if (!definitions.has(acronym)) definitions.set(acronym, []);
      definitions.get(acronym)!.push({ 
        text: fullForm, 
        position: match.index,
        range: { start: match.index, end: match.index + match[0].length }
      });
    }
  }

  // Also look for reverse: "ACRONYM (Full Name)"
  const reverseDefRegex = /([A-Z]{2,}[A-Z0-9]*)\s*\(([A-Za-z][A-Za-z0-9\s\-]{2,})\)/g;
  while ((match = reverseDefRegex.exec(text)) !== null) {
    const acronym = match[1].toUpperCase();
    const fullForm = match[2].trim();
    if (isLikelyAcronym(acronym)) {
      if (!definitions.has(acronym)) definitions.set(acronym, []);
      definitions.get(acronym)!.push({ 
        text: fullForm, 
        position: match.index,
        range: { start: match.index, end: match.index + match[0].length }
      });
    }
  }

  // Collect all definition ranges for later exclusion
  const allDefRanges: Array<{ start: number; end: number }> = [];
  for (const defs of definitions.values()) {
    for (const def of defs) {
      allDefRanges.push(def.range);
    }
  }

  // Build state for each acronym
  for (const { word, start } of wordsWithPositions) {
    const upper = word.toUpperCase();
    if (!isLikelyAcronym(upper)) continue;

    if (!acronyms.has(upper)) {
      acronyms.set(upper, {
        acronym: upper,
        firstUse: null,
        definitions: definitions.get(upper)?.map(d => ({ text: d.text, position: d.position })) ?? [],
        allOccurrences: [],
        occurrencesOutsideDefs: [],
        definitionRanges: definitions.get(upper)?.map(d => d.range) ?? [],
        ignored: false
      });
    }
    const state = acronyms.get(upper)!;
    state.allOccurrences.push(start);
    
    // Check if this occurrence is inside a definition
    const inDefinition = isPositionInRange(start, allDefRanges);
    if (!inDefinition) {
      state.occurrencesOutsideDefs.push(start);
      if (state.firstUse === null || start < state.firstUse) {
        state.firstUse = start;
      }
    }
  }

  return acronyms;
}

function analyzeAcronyms(acronyms: Map<string, AcronymState>, text: string, options: { checkPlurals: boolean; checkCaseConsistency: boolean }): AcronymFinding[] {
  const findings: AcronymFinding[] = [];

  for (const [acronym, state] of acronyms) {
    if (state.ignored) continue;

    // Check for undefined acronyms (used outside definitions but never defined)
    if (state.definitions.length === 0 && state.occurrencesOutsideDefs.length > 0) {
      findings.push({
        acronym,
        firstOccurrence: state.firstUse!,
        definition: null,
        issueType: 'undefined',
        severity: 'error',
        suggestedAction: t('acronym.action.define'),
        occurrences: state.occurrencesOutsideDefs,
        definitions: []
      });
    }

    // Check for unused definitions (defined but never used outside definitions)
    if (state.definitions.length > 0 && state.occurrencesOutsideDefs.length === 0) {
      for (const def of state.definitions) {
        findings.push({
          acronym,
          firstOccurrence: def.position,
          definition: def.text,
          issueType: 'unused',
          severity: 'warning',
          suggestedAction: t('acronym.action.removeOrUse'),
          occurrences: [],
          definitions: state.definitions
        });
      }
    }

    // Check for multiple definitions
    if (state.definitions.length > 1) {
      // Check for truly conflicting definitions (different text, not just case)
      const uniqueDefs = new Set(state.definitions.map(d => d.text.toLowerCase()));
      if (uniqueDefs.size > 1) {
        findings.push({
          acronym,
          firstOccurrence: state.firstUse ?? state.definitions[0].position,
          definition: state.definitions[0].text,
          issueType: 'redefined',
          severity: 'error',
          suggestedAction: t('acronym.action.consolidate'),
          occurrences: state.occurrencesOutsideDefs,
          definitions: state.definitions
        });
      } else if (options.checkCaseConsistency) {
        // Same text but different capitalization - only flag if option enabled
        const uniqueOriginal = new Set(state.definitions.map(d => d.text));
        if (uniqueOriginal.size > 1) {
          findings.push({
            acronym,
            firstOccurrence: state.firstUse ?? state.definitions[0].position,
            definition: state.definitions[0].text,
            issueType: 'inconsistent-case',
            severity: 'info',
            suggestedAction: t('acronym.action.standardize'),
            occurrences: state.occurrencesOutsideDefs,
            definitions: state.definitions
          });
        }
      }
    }

    // Check for defined after first use (outside definitions)
    if (state.definitions.length > 0 && state.firstUse !== null) {
      const earliestDef = Math.min(...state.definitions.map(d => d.position));
      if (earliestDef > state.firstUse) {
        findings.push({
          acronym,
          firstOccurrence: state.firstUse,
          definition: state.definitions[0].text,
          issueType: 'defined-after-use',
          severity: 'warning',
          suggestedAction: t('acronym.action.moveDefinition'),
          occurrences: state.occurrencesOutsideDefs,
          definitions: state.definitions
        });
      }
    }

    // Check for inconsistent capitalization in definitions (only if truly different, not just case)
    if (options.checkCaseConsistency && state.definitions.length > 1) {
      const uniqueOriginal = new Set(state.definitions.map(d => d.text));
      if (uniqueOriginal.size > 1) {
        const uniqueLower = new Set(state.definitions.map(d => d.text.toLowerCase()));
        if (uniqueLower.size > 1) {
          // Already caught as redefined
        } else {
          // Same text, different capitalization only
          findings.push({
            acronym,
            firstOccurrence: state.firstUse ?? state.definitions[0].position,
            definition: state.definitions[0].text,
            issueType: 'inconsistent-case',
            severity: 'info',
            suggestedAction: t('acronym.action.standardize'),
            occurrences: state.occurrencesOutsideDefs,
            definitions: state.definitions
          });
        }
      }
    }

    // Check for plural forms
    if (options.checkPlurals) {
      // Check if plural form (acronym + 's') appears in the text
      const pluralForm = acronym + 's';
      const pluralRegex = new RegExp(`\\b${pluralForm}\\b`, 'g');
      const pluralMatches = text.match(pluralRegex);
      const hasPlural = pluralMatches && pluralMatches.length > 0;
      
      // Also check if singular form appears (outside definitions)
      const hasSingular = state.occurrencesOutsideDefs.length > 0;
      
      // Flag if both singular (outside definitions) and plural forms exist
      if (hasPlural && hasSingular) {
        findings.push({
          acronym,
          firstOccurrence: state.firstUse!,
          definition: state.definitions[0]?.text ?? null,
          issueType: 'inconsistent-plural',
          severity: 'info',
          suggestedAction: t('acronym.action.checkPlural'),
          occurrences: state.occurrencesOutsideDefs,
          definitions: state.definitions
        });
      }
    }
  }

  return findings.sort((a, b) => a.firstOccurrence - b.firstOccurrence);
}

function formatFinding(finding: AcronymFinding, text: string): string {
  const contextStart = Math.max(0, finding.firstOccurrence - 40);
  const contextEnd = Math.min(text.length, finding.firstOccurrence + finding.acronym.length + 40);
  const context = text.slice(contextStart, contextEnd).replace(/\n/g, ' ');

  const lines = [
    `Acronym: ${finding.acronym}`,
    `Issue: ${finding.issueType}`,
    `Severity: ${finding.severity}`,
    `First occurrence: char ${finding.firstOccurrence}`,
    `Total occurrences: ${finding.occurrences.length}`,
    `Definition: ${finding.definition ?? '(none)'}`,
    `Suggested action: ${finding.suggestedAction}`,
    `Context: …${context}…`,
    ''
  ];
  return lines.join('\n');
}

export const acronymAuditorTool: Tool = {
  id: 'acronym-auditor',
  name: 'Acronym Auditor',
  accepts: ['.txt', '.md', '.docx'],
  needs: 0,
  allowEmptyFiles: true,
  desc: 'Audit manuscript for undefined, unused, or inconsistent acronyms',
  icon: '<path d="M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/><path d="M8 8l4 4 4-4"/><path d="M12 12l-4 4-4-4"/>',
  optionFields: [
    {
      type: 'textarea',
      key: 'ignoredAcronyms',
      label: 'Acronyms to ignore (comma-separated)',
      defaultValue: '',
      placeholder: 'e.g., DNA, RNA, USA, CPU'
    },
    {
      type: 'checkbox',
      key: 'checkPlurals',
      label: 'Flag inconsistent plural forms',
      defaultValue: true
    },
    {
      type: 'checkbox',
      key: 'checkCaseConsistency',
      label: 'Flag inconsistent capitalization in definitions',
      defaultValue: true
    },
    {
      type: 'select',
      key: 'outputFormat',
      label: 'Output format',
      defaultValue: 'txt',
      choices: [
        { value: 'txt', label: 'Plain text report (.txt)' },
        { value: 'md', label: 'Markdown report (.md)' },
        { value: 'json', label: 'JSON data (.json)' }
      ]
    }
  ],

  async run(files, options) {
    const ignoredInput = String(options.values.ignoredAcronyms ?? '').trim();
    const checkPlurals = Boolean(options.values.checkPlurals);
    const checkCaseConsistency = Boolean(options.values.checkCaseConsistency);
    const outputFormat = String(options.values.outputFormat ?? 'txt');

    const ignoredAcronyms = new Set(
      ignoredInput.split(',').map(a => a.trim().toUpperCase()).filter(Boolean)
    );

    // Add common false positives to ignored set
    for (const fp of COMMON_FALSE_POSITIVES) {
      ignoredAcronyms.add(fp);
    }
    for (const u of UNITS) {
      ignoredAcronyms.add(u);
    }
    for (const el of CHEMICAL_ELEMENTS) {
      ignoredAcronyms.add(el);
    }

    const inputParts: string[] = [];
    for (const file of files) {
      inputParts.push(await readTextFromFile(file, options.onProgress, options.signal));
    }

    const combinedInput = inputParts.join('\n\n');

    if (!combinedInput.trim()) {
      throw new Error(t('err.acronymNoInput'));
    }

    const acronyms = extractPotentialAcronyms(combinedInput);

    // Remove ignored acronyms
    for (const ignored of ignoredAcronyms) {
      acronyms.delete(ignored);
    }

    const findings = analyzeAcronyms(acronyms, combinedInput, { checkPlurals, checkCaseConsistency });

    let output: string;
    let mime: string;
    let ext: string;

    if (outputFormat === 'json') {
      output = JSON.stringify(findings, null, 2);
      mime = 'application/json;charset=utf-8';
      ext = 'json';
    } else if (outputFormat === 'md') {
      const lines = [
        '# Acronym Audit Report',
        '',
        `Total acronyms checked: ${acronyms.size}`,
        `Total findings: ${findings.length}`,
        '',
        '## Findings',
        ''
      ];

      const bySeverity = { error: [] as AcronymFinding[], warning: [] as AcronymFinding[], info: [] as AcronymFinding[] };
      for (const f of findings) {
        bySeverity[f.severity].push(f);
      }

      for (const severity of ['error', 'warning', 'info'] as const) {
        if (bySeverity[severity].length > 0) {
          lines.push(`### ${severity.charAt(0).toUpperCase() + severity.slice(1)}s`);
          lines.push('');
          for (const f of bySeverity[severity]) {
            lines.push(`#### ${f.acronym} (${f.issueType})`);
            lines.push(`- **Severity**: ${f.severity}`);
            lines.push(`- **First occurrence**: character ${f.firstOccurrence}`);
            lines.push(`- **Total occurrences**: ${f.occurrences.length}`);
            lines.push(`- **Definition**: ${f.definition ?? 'None found'}`);
            lines.push(`- **Suggested action**: ${f.suggestedAction}`);
            if (f.definitions.length > 1) {
              lines.push(`- **All definitions**:`);
              for (const d of f.definitions) {
                lines.push(`  - ${d.text} (at char ${d.position})`);
              }
            }
            lines.push('');
          }
        }
      }

      output = lines.join('\n');
      mime = 'text/markdown;charset=utf-8';
      ext = 'md';
    } else {
      const lines = [
        'ACRONYM AUDIT REPORT',
        '====================',
        `Total acronyms checked: ${acronyms.size}`,
        `Total findings: ${findings.length}`,
        ''
      ];

      for (const finding of findings) {
        lines.push(formatFinding(finding, combinedInput));
      }

      output = lines.join('\n');
      mime = 'text/plain;charset=utf-8';
      ext = 'txt';
    }

    const previewLines = [
      t('prev.acronymHeader'),
      t('prev.acronymChecked', { count: acronyms.size }),
      t('prev.acronymFindings', { count: findings.length }),
      t('prev.acronymErrors', { count: findings.filter(f => f.severity === 'error').length }),
      t('prev.acronymWarnings', { count: findings.filter(f => f.severity === 'warning').length }),
      t('prev.acronymInfo', { count: findings.filter(f => f.severity === 'info').length }),
      '',
      ...findings.slice(0, 5).map(f => formatFinding(f, combinedInput)),
      findings.length > 5 ? `… and ${findings.length - 5} more findings` : ''
    ];

    return {
      summary: t('sum.acronymAudited', {
        checked: acronyms.size,
        findings: findings.length,
        errors: findings.filter(f => f.severity === 'error').length
      }),
      previewText: previewLines.join('\n'),
      outputs: [
        {
          name: `acronym-audit-report.${ext}`,
          blob: new Blob([output], { type: mime })
        }
      ]
    };
  }
};