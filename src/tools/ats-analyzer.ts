import { countWordsInString, escapeHtml, extOf, readTextFromFile } from '../utils/format';
import { FieldValidationError } from '../utils/pdf-utils';
import { extractPdfTextPages } from './pdf-to-text';
import type { Tool } from './types';

export interface AtsCheckItem {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface AtsAuditReport {
  wordCount: number;
  lineCount: number;
  bulletCount: number;
  quantifiedBulletCount: number;
  matchedSections: string[];
  missingSections: string[];
  checks: AtsCheckItem[];
  jdKeywordsTotal: number;
  jdMatched: string[];
  jdMissing: string[];
  jdMatchPct: number | null;
  warnings: string[];
}

const EMAIL_RE = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i;
const PHONE_OR_LINK_RE = /(?:\+?\d[\d\s().-]{7,}\d|linkedin\.com\/in\/|github\.com\/|orcid\.org\/)/i;
const METRIC_RE = /(?:\$\s?\d|\d+(?:\.\d+)?%|\b\d+[kKmMbB+]\b|\b\d+\s*(?:years?|yrs?|months?|users?|clients?|papers?|projects?|teams?|x)\b)/i;
const WEAK_PHRASES_RE = /\b(?:responsible for|helped with|worked on|duties included|assisted with|tasked with)\b/gi;

const SECTION_PATTERNS: Array<{ name: string; re: RegExp }> = [
  { name: 'Summary / Profile', re: /^(?:#{1,3}\s*)?(?:summary|profile|objective|about)\b[:\s-]*$/im },
  { name: 'Experience', re: /^(?:#{1,3}\s*)?(?:experience|work experience|employment|professional experience|career history)\b[:\s-]*$/im },
  { name: 'Education', re: /^(?:#{1,3}\s*)?(?:education|academic background|degrees|qualifications)\b[:\s-]*$/im },
  { name: 'Skills', re: /^(?:#{1,3}\s*)?(?:skills|technical skills|core competencies|technologies|tools)\b[:\s-]*$/im },
  { name: 'Projects / Publications', re: /^(?:#{1,3}\s*)?(?:projects|publications|selected works|certifications)\b[:\s-]*$/im }
];

const STOPWORDS = new Set([
  'about', 'above', 'after', 'again', 'against', 'all', 'also', 'always', 'among', 'and', 'any', 'are', 'around',
  'because', 'been', 'before', 'being', 'below', 'between', 'both', 'build', 'building', 'but', 'can', 'candidate',
  'role', 'roles', 'team', 'teams', 'work', 'working', 'years', 'year', 'with', 'without', 'will', 'your', 'you',
  'their', 'them', 'they', 'this', 'that', 'these', 'those', 'from', 'for', 'have', 'has', 'had', 'into', 'more',
  'most', 'must', 'need', 'our', 'out', 'over', 'such', 'than', 'the', 'through', 'under', 'using', 'very',
  'well', 'what', 'when', 'where', 'which', 'while', 'who', 'within', 'including', 'ability', 'strong', 'excellent',
  'preferred', 'required', 'requirements', 'responsibilities', 'qualifications', 'experience', 'company', 'looking',
  'join', 'help', 'support', 'ensure', 'across', 'including', 'plus', 'etc', 'other', 'related', 'relevant'
]);

export function extractJobKeywords(jobDescription: string, limit = 28): string[] {
  const cleaned = jobDescription.replace(/[^\p{L}\p{N}+#./\s-]/gu, ' ').toLowerCase();
  const tokens = cleaned.split(/\s+/).map(s => s.replace(/^[-./]+|[-./]+$/g, '')).filter(Boolean);
  const freq = new Map<string, number>();

  for (const tok of tokens) {
    if (tok.length < 2) continue;
    if (/^\d+$/.test(tok)) continue;
    if (STOPWORDS.has(tok)) continue;
    if (tok.length <= 2 && !/^(go|js|ts|ai|ml|qa|ui|ux|ci|cd|r|c\+\+|c#)$/i.test(tok)) continue;
    freq.set(tok, (freq.get(tok) ?? 0) + 1);
  }

  return Array.from(freq.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([word]) => word);
}

export function analyzeResumeForAts(
  resumeText: string,
  jobDescription = '',
  pdfMeta?: { pageCount: number; extractedCharCount: number }
): AtsAuditReport {
  const normalized = resumeText.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  const lines = normalized ? normalized.split('\n').map(l => l.trim()).filter(Boolean) : [];
  const wordCount = countWordsInString(normalized);
  const bulletLines = lines.filter(l => /^(?:[-*\u2022]|\d+[.)])\s+/.test(l));
  const quantifiedBulletCount = bulletLines.filter(l => METRIC_RE.test(l)).length;
  const warnings: string[] = [];

  const matchedSections: string[] = [];
  const missingSections: string[] = [];
  for (const sec of SECTION_PATTERNS) {
    if (sec.re.test(normalized)) matchedSections.push(sec.name);
    else missingSections.push(sec.name);
  }

  const hasEmail = EMAIL_RE.test(normalized);
  const hasPhoneOrLink = PHONE_OR_LINK_RE.test(normalized);
  const hasCoreSections =
    matchedSections.includes('Experience') &&
    matchedSections.includes('Education') &&
    matchedSections.includes('Skills');

  const weakMatches = normalized.match(WEAK_PHRASES_RE) ?? [];
  if (weakMatches.length > 0) {
    warnings.push(
      `Found ${weakMatches.length} passive phrase(s) (${Array.from(new Set(weakMatches.map(w => w.toLowerCase()))).slice(0, 4).join(', ')}). Replace with active achievement verbs.`
    );
  }

  const suspiciousColumns = lines.filter(l => /\S\s{6,}\S/.test(l)).length;
  if (suspiciousColumns >= 4) {
    warnings.push(
      `Detected ${suspiciousColumns} lines with wide internal gaps, which often indicate multi-column PDF layouts that ATS parsers can scramble.`
    );
  }

  if (pdfMeta) {
    if (pdfMeta.extractedCharCount === 0) {
      warnings.push(
        `Uploaded PDF (${pdfMeta.pageCount} page(s)) has no selectable embedded text layer. Scanned/image PDFs cannot be parsed reliably without OCR or a text-based PDF.`
      );
    } else if (pdfMeta.pageCount > 2) {
      warnings.push(
        `PDF is ${pdfMeta.pageCount} pages long. For industry roles, 1-2 pages is typical unless preparing an academic CV.`
      );
    }
  }

  const checks: AtsCheckItem[] = [
    {
      id: 'extractable',
      label: 'Extractable plain text',
      passed: Boolean(normalized.length >= 80 && (!pdfMeta || pdfMeta.extractedCharCount > 0)),
      detail: pdfMeta
        ? `Extracted ${pdfMeta.extractedCharCount} characters across ${pdfMeta.pageCount} PDF page(s).`
        : `${wordCount} words across ${lines.length} non-empty lines.`
    },
    {
      id: 'contact',
      label: 'Contact & profile links',
      passed: hasEmail && hasPhoneOrLink,
      detail: `Email ${hasEmail ? 'detected' : 'missing'}; phone or profile URL ${hasPhoneOrLink ? 'detected' : 'missing'}.`
    },
    {
      id: 'sections',
      label: 'Standard ATS section headings',
      passed: hasCoreSections,
      detail:
        matchedSections.length > 0
          ? `Found: ${matchedSections.join(', ')}.`
          : 'No standard section headings detected (e.g. Experience, Education, Skills).'
    },
    {
      id: 'length',
      label: 'Word-count range (250–1100 words)',
      passed: wordCount >= 250 && wordCount <= 1100,
      detail: `${wordCount} words (${wordCount < 250 ? 'short — consider adding concrete impact' : wordCount > 1100 ? 'long for a standard resume; fine for an academic CV' : 'balanced length'}).`
    },
    {
      id: 'metrics',
      label: 'Quantified bullet points',
      passed: quantifiedBulletCount >= 2,
      detail: `${quantifiedBulletCount} of ${bulletLines.length} bullet lines include measurable numbers, percentages, or scale.`
    },
    {
      id: 'columns',
      label: 'Single-column parse safety',
      passed: suspiciousColumns < 4,
      detail:
        suspiciousColumns < 4
          ? 'Text order appears linear without wide column splits.'
          : `${suspiciousColumns} lines have wide multi-column spacing.`
    }
  ];

  const jdKeywords = extractJobKeywords(jobDescription);
  const resumeLower = normalized.toLowerCase();
  const jdMatched: string[] = [];
  const jdMissing: string[] = [];
  for (const kw of jdKeywords) {
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const hit = /[^\w]/.test(kw)
      ? resumeLower.includes(kw)
      : new RegExp(`\\b${escaped}\\b`, 'i').test(normalized);
    if (hit) jdMatched.push(kw);
    else jdMissing.push(kw);
  }

  const jdMatchPct =
    jdKeywords.length > 0 ? Math.round((jdMatched.length / jdKeywords.length) * 100) : null;

  return {
    wordCount,
    lineCount: lines.length,
    bulletCount: bulletLines.length,
    quantifiedBulletCount,
    matchedSections,
    missingSections,
    checks,
    jdKeywordsTotal: jdKeywords.length,
    jdMatched,
    jdMissing,
    jdMatchPct,
    warnings
  };
}

export const atsAnalyzerTool: Tool = {
  id: 'ats-analyzer',
  name: 'ATS resume analyzer',
  accepts: ['.txt', '.md', '.docx', '.pdf'],
  needs: 1,
  maxFiles: 1,
  allowEmptyFiles: true,
  desc: 'Rule-based resume structure, parseability, and keyword audit',
  icon: '<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
  optionFields: [
    {
      type: 'textarea',
      key: 'resumeText',
      label: 'Resume text (used when no file is selected)',
      defaultValue: '',
      placeholder: 'Paste plain resume text or select a .pdf, .docx, .md, or .txt file in the workspace.'
    },
    {
      type: 'textarea',
      key: 'jobDescription',
      label: 'Job description (optional keyword comparison)',
      defaultValue: '',
      placeholder: 'Paste a target role description to see exact matched and missing terms.'
    },
    {
      type: 'select',
      key: 'format',
      label: 'Output format',
      defaultValue: 'md',
      choices: [
        { value: 'md', label: 'Markdown (.md)' },
        { value: 'txt', label: 'Plain text (.txt)' }
      ]
    }
  ],

  async run(files, options) {
    let resumeText = String(options.values.resumeText ?? '').trim();
    let pdfMeta: { pageCount: number; extractedCharCount: number } | undefined;
    let sourceName = 'pasted-resume';

    if (files.length > 0) {
      const file = files[0];
      sourceName = file.name.replace(/\.[^.]+$/, '') || 'resume';
      if (!resumeText) {
        if (extOf(file.name) === '.pdf') {
          const extracted = await extractPdfTextPages(file, options);
          resumeText = extracted.pages.join('\n\n');
          pdfMeta = {
            pageCount: extracted.pageCount,
            extractedCharCount: extracted.extractedCharCount
          };
        } else {
          resumeText = await readTextFromFile(file, options.onProgress, options.signal);
        }
      }
    }

    if (!resumeText && !pdfMeta) {
      throw new FieldValidationError(
        'resumeText',
        'Add a .pdf, .docx, .md, or .txt resume in the workspace, or paste resume text above.'
      );
    }

    const jdText = String(options.values.jobDescription ?? '');
    const audit = analyzeResumeForAts(resumeText, jdText, pdfMeta);
    const passedCount = audit.checks.filter(c => c.passed).length;
    const fmt = options.values.format === 'txt' ? 'txt' : 'md';

    const reportLines: string[] = [
      '# Local ATS & Structure Resume Audit',
      '',
      'Method note: Deterministic rule-based local checks (parseability, contact signals, section headings, quantified bullets, and optional JD keyword overlap). Does not simulate proprietary employer software.',
      '',
      `Checks passed: ${passedCount} / ${audit.checks.length}`,
      `Word count: ${audit.wordCount} | Bullet lines: ${audit.bulletCount} (${audit.quantifiedBulletCount} quantified)`,
      ''
    ];

    reportLines.push('## Rule Checklist');
    for (const chk of audit.checks) {
      reportLines.push(`- [${chk.passed ? 'PASS' : 'CHECK'}] ${chk.label}: ${chk.detail}`);
    }

    if (audit.jdKeywordsTotal > 0) {
      reportLines.push(
        '',
        `## Job Description Keyword Overlap (${audit.jdMatchPct}% — ${audit.jdMatched.length}/${audit.jdKeywordsTotal})`,
        `Matched: ${audit.jdMatched.length > 0 ? audit.jdMatched.join(', ') : 'none'}`,
        `Missing: ${audit.jdMissing.length > 0 ? audit.jdMissing.join(', ') : 'none'}`
      );
    }

    if (audit.warnings.length > 0) {
      reportLines.push('', '## Warnings');
      for (const w of audit.warnings) reportLines.push(`- ${w}`);
    }

    const reportText = reportLines.join('\n');
    const htmlItems = audit.checks
      .map(
        chk =>
          `<div class="studio-check ${chk.passed ? 'is-pass' : 'is-warn'}"><strong>${chk.passed ? 'PASS' : 'CHECK'}: ${escapeHtml(chk.label)}</strong><span>${escapeHtml(chk.detail)}</span></div>`
      )
      .join('');

    const jdBlock =
      audit.jdKeywordsTotal > 0
        ? `<div class="studio-block"><strong>JD Keyword Overlap (${audit.jdMatchPct}%):</strong><p><em>Matched:</em> ${escapeHtml(audit.jdMatched.join(', ') || 'none')}</p><p><em>Missing:</em> ${escapeHtml(audit.jdMissing.join(', ') || 'none')}</p></div>`
        : '';

    const warnBlock =
      audit.warnings.length > 0
        ? `<div class="studio-block"><strong>Notes to review:</strong><ul>${audit.warnings.map(w => `<li>${escapeHtml(w)}</li>`).join('')}</ul></div>`
        : '';

    const previewHtml = `
      <div class="studio-preview">
        <p class="studio-disclaimer">Deterministic local audit: verifies text extractability, standard headings, quantified metrics, and exact JD keyword matches.</p>
        <div class="studio-check-list">${htmlItems}</div>
        ${jdBlock}
        ${warnBlock}
      </div>
    `;

    const summary =
      audit.jdMatchPct !== null
        ? `${passedCount}/${audit.checks.length} ATS checks passed · ${audit.jdMatchPct}% JD term match`
        : `${passedCount}/${audit.checks.length} ATS checks passed · ${audit.wordCount} words`;

    return {
      summary,
      previewText: reportText,
      previewHtml,
      outputs: [
        {
          name: `${sourceName}-ats-audit.${fmt}`,
          blob: new Blob([reportText], {
            type: fmt === 'md' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8'
          })
        }
      ]
    };
  }
};
