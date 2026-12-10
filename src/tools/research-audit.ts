import { countWordsInString, escapeHtml, readTextFromFile } from '../utils/format';
import { FieldValidationError } from '../utils/pdf-utils';
import type { Tool } from './types';

export interface ResearchStructureReport {
  totalWords: number;
  abstractWordCount: number | null;
  abstractWithinLimit: boolean | null;
  presentImradSections: string[];
  missingImradSections: string[];
  tableGaps: number[];
  figureGaps: number[];
  headingLevelSkips: string[];
}

const IMRAD_DEFS: Array<{ label: string; re: RegExp }> = [
  { label: 'Abstract', re: /^(?:#{1,3}\s*)?abstract\b[:\s-]*$/im },
  { label: 'Introduction', re: /^(?:#{1,3}\s*)?(?:\d+\.?\s*)?introduction\b[:\s-]*$/im },
  { label: 'Methods', re: /^(?:#{1,3}\s*)?(?:\d+\.?\s*)?(?:methods|methodology|materials and methods)\b[:\s-]*$/im },
  { label: 'Results', re: /^(?:#{1,3}\s*)?(?:\d+\.?\s*)?(?:results|findings)\b[:\s-]*$/im },
  { label: 'Discussion', re: /^(?:#{1,3}\s*)?(?:\d+\.?\s*)?discussion\b[:\s-]*$/im },
  { label: 'Conclusion / References', re: /^(?:#{1,3}\s*)?(?:\d+\.?\s*)?(?:conclusion|references|bibliography)\b[:\s-]*$/im }
];

function extractSequentialGaps(text: string, prefixRe: RegExp): number[] {
  const nums = new Set<number>();
  for (const m of text.matchAll(prefixRe)) {
    const n = Number(m[1]);
    if (Number.isInteger(n) && n > 0 && n < 500) nums.add(n);
  }
  if (nums.size === 0) return [];
  const max = Math.max(...nums);
  const gaps: number[] = [];
  for (let i = 1; i <= max; i++) {
    if (!nums.has(i)) gaps.push(i);
  }
  return gaps;
}

export function analyzeResearchStructure(
  text: string,
  abstractMaxWords = 250
): ResearchStructureReport {
  const clean = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const totalWords = countWordsInString(clean);

  // Abstract extraction: block under # Abstract (or "Abstract") up to next blank line + heading
  let abstractWordCount: number | null = null;
  const abstractMatch = clean.match(/(?:^|\n)(?:#{1,3}\s*)?abstract\b[:\s]*\n([\s\S]*?)(?=\n(?:#{1,3}\s+|\d+\.?\s+[A-Z]|introduction\b)|$)/i);
  if (abstractMatch && abstractMatch[1].trim()) {
    abstractWordCount = countWordsInString(abstractMatch[1].trim());
  }

  const abstractWithinLimit =
    abstractWordCount !== null ? abstractWordCount <= abstractMaxWords : null;

  const presentImradSections: string[] = [];
  const missingImradSections: string[] = [];
  for (const sec of IMRAD_DEFS) {
    if (sec.re.test(clean)) presentImradSections.push(sec.label);
    else missingImradSections.push(sec.label);
  }

  const tableGaps = extractSequentialGaps(clean, /\bTable\s+(\d+)\b/gi);
  const figureGaps = extractSequentialGaps(clean, /\b(?:Figure|Fig\.)\s+(\d+)\b/gi);

  const headingLevelSkips: string[] = [];
  let prevLevel = 0;
  for (const line of clean.split('\n')) {
    const m = line.match(/^(#{1,6})\s+(.+)$/);
    if (!m) continue;
    const lvl = m[1].length;
    if (prevLevel > 0 && lvl > prevLevel + 1) {
      headingLevelSkips.push(`H${prevLevel} -> H${lvl}: "${m[2].trim()}"`);
    }
    prevLevel = lvl;
  }

  return {
    totalWords,
    abstractWordCount,
    abstractWithinLimit,
    presentImradSections,
    missingImradSections,
    tableGaps,
    figureGaps,
    headingLevelSkips
  };
}

export const researchAuditTool: Tool = {
  id: 'research-audit',
  name: 'Research structure checker',
  accepts: ['.txt', '.md', '.docx'],
  needs: 1,
  maxFiles: 1,
  allowEmptyFiles: true,
  desc: 'Check abstract length, IMRaD sections, figure/table numbering, and headings',
  icon: '<path d="M10 2v7.31"/><path d="M14 9.3V1.99"/><path d="M8.5 2h7"/><path d="M14 9.3a6.5 6.5 0 1 1-4 0"/>',
  optionFields: [
    {
      type: 'number',
      key: 'abstractLimit',
      label: 'Abstract maximum words',
      defaultValue: '250',
      placeholder: '250',
      min: 50
    },
    {
      type: 'textarea',
      key: 'manuscriptText',
      label: 'Manuscript text (used when no file is selected)',
      defaultValue: '',
      placeholder: '# Abstract\n...\n# Introduction\n...\n# Methods\n...'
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
    const limitVal = Number(options.values.abstractLimit ?? 250);
    if (!Number.isFinite(limitVal) || limitVal < 50) {
      throw new FieldValidationError('abstractLimit', 'Enter an abstract word limit of at least 50.');
    }

    let text = String(options.values.manuscriptText ?? '').trim();
    if (files.length > 0 && !text) {
      text = await readTextFromFile(files[0], options.onProgress, options.signal);
    }
    if (!text.trim()) {
      throw new FieldValidationError(
        'manuscriptText',
        'Select a .txt, .md, or .docx manuscript in the workspace, or paste draft text above.'
      );
    }

    const report = analyzeResearchStructure(text, limitVal);
    const fmt = options.values.format === 'txt' ? 'txt' : 'md';

    const lines: string[] = [
      '# Research Manuscript Structure Audit',
      '',
      `Total words: ${report.totalWords}`,
      `Abstract word count: ${report.abstractWordCount !== null ? `${report.abstractWordCount} / ${limitVal}` : 'not detected'}`,
      `IMRaD sections present: ${report.presentImradSections.join(', ') || 'none'}`,
      `Missing IMRaD sections: ${report.missingImradSections.join(', ') || 'none'}`,
      `Missing Table sequence numbers: ${report.tableGaps.length > 0 ? report.tableGaps.join(', ') : 'none'}`,
      `Missing Figure sequence numbers: ${report.figureGaps.length > 0 ? report.figureGaps.join(', ') : 'none'}`,
      `Heading hierarchy skips: ${report.headingLevelSkips.length > 0 ? report.headingLevelSkips.join('; ') : 'none'}`,
      ''
    ];
    const reportText = lines.join('\n');

    const cards = [
      {
        label: `Abstract word limit (${limitVal} words)`,
        pass: report.abstractWithinLimit === true,
        detail:
          report.abstractWordCount === null
            ? 'No # Abstract section detected.'
            : `${report.abstractWordCount} words (${report.abstractWithinLimit ? 'within limit' : 'over limit'}).`
      },
      {
        label: 'IMRaD structural sections',
        pass: report.missingImradSections.length <= 1,
        detail: `Present: ${report.presentImradSections.join(', ') || 'none'}${report.missingImradSections.length > 0 ? ` · Missing: ${report.missingImradSections.join(', ')}` : ''}`
      },
      {
        label: 'Table & Figure sequential numbering',
        pass: report.tableGaps.length === 0 && report.figureGaps.length === 0,
        detail:
          report.tableGaps.length === 0 && report.figureGaps.length === 0
            ? 'No sequence gaps in Table N / Figure N numbering.'
            : `Missing Table: [${report.tableGaps.join(', ') || '—'}], Figure: [${report.figureGaps.join(', ') || '—'}].`
      },
      {
        label: 'Markdown heading level continuity',
        pass: report.headingLevelSkips.length === 0,
        detail:
          report.headingLevelSkips.length === 0
            ? 'No heading depth jumps detected.'
            : report.headingLevelSkips.join('; ')
      }
    ];

    const previewHtml = `
      <div class="studio-preview">
        <div class="studio-check-list">
          ${cards
            .map(
              c =>
                `<div class="studio-check ${c.pass ? 'is-pass' : 'is-warn'}"><strong>${c.pass ? 'PASS' : 'CHECK'}: ${escapeHtml(c.label)}</strong><span>${escapeHtml(c.detail)}</span></div>`
            )
            .join('')}
        </div>
      </div>
    `;

    return {
      summary: `${report.presentImradSections.length}/6 IMRaD sections · ${report.tableGaps.length + report.figureGaps.length} figure/table gaps`,
      previewText: reportText,
      previewHtml,
      outputs: [
        {
          name: `research-structure-audit.${fmt}`,
          blob: new Blob([reportText], {
            type: fmt === 'md' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8'
          })
        }
      ]
    };
  }
};
