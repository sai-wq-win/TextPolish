import { createStructuredDocxBlob, type StructuredDocBlock } from '../utils/docx-writer';
import { renderStructuredPdf, type PdfBlock } from '../utils/document-pdf';
import { escapeHtml, readTextFromFile, uint8ToBlob } from '../utils/format';
import { FieldValidationError } from '../utils/pdf-utils';
import type { Tool } from './types';

export interface ResumeData {
  mode: 'chronological' | 'academic-cv';
  pageSize: 'letter' | 'a4';
  fullName: string;
  headline: string;
  summary: string;
  experience: string;
  education: string;
  skills: string;
}

const DEFAULT_EXPERIENCE = [
  'Senior Research Engineer | Horizon Lab | 2022 - Present',
  '- Reduced PDF ingestion latency by 38% by streaming client-side workers across 4 locales',
  '- Authored internal reproducibility standards adopted by 14 engineers',
  '',
  'Software Analyst | Meridian Systems | 2019 - 2022',
  '- Built automated QA regression checks covering 120+ edge-case input fixtures'
].join('\n');

const DEFAULT_EDUCATION = [
  'M.S. in Computer Science | State University | 2019',
  '- Thesis: Client-side document sanitization under strict Content Security Policy'
].join('\n');

function parseSectionEntries(raw: string): Array<{ header?: string; lines: string[] }> {
  const blocks: Array<{ header?: string; lines: string[] }> = [];
  let current: { header?: string; lines: string[] } = { lines: [] };

  for (const rawLine of raw.replace(/\r\n?/g, '\n').split('\n')) {
    const line = rawLine.trim();
    if (!line) {
      if (current.header || current.lines.length > 0) {
        blocks.push(current);
        current = { lines: [] };
      }
      continue;
    }
    if (/^[-*\u2022]\s+/.test(line)) {
      current.lines.push(line.replace(/^[-*\u2022]\s+/, '').trim());
    } else if (!current.header && current.lines.length === 0) {
      current.header = line;
    } else {
      current.lines.push(line);
    }
  }
  if (current.header || current.lines.length > 0) blocks.push(current);
  return blocks;
}

export function buildResumeBlocks(data: ResumeData): {
  pdfBlocks: PdfBlock[];
  docxBlocks: StructuredDocBlock[];
  markdown: string;
} {
  const pdfBlocks: PdfBlock[] = [];
  const docxBlocks: StructuredDocBlock[] = [];
  const md: string[] = [];

  const expTitle = data.mode === 'academic-cv' ? 'Appointments & Experience' : 'Experience';
  const sumTitle = data.mode === 'academic-cv' ? 'Research & Teaching Profile' : 'Summary';
  const skillsTitle = data.mode === 'academic-cv' ? 'Methods, Languages & Tools' : 'Skills';

  pdfBlocks.push({ kind: 'title', text: data.fullName });
  docxBlocks.push({ kind: 'title', text: data.fullName });
  md.push(`# ${data.fullName}`);

  if (data.headline.trim()) {
    pdfBlocks.push({ kind: 'subtitle', text: data.headline.trim() });
    docxBlocks.push({ kind: 'subtitle', text: data.headline.trim() });
    md.push(data.headline.trim());
  }
  md.push('');

  if (data.summary.trim()) {
    pdfBlocks.push({ kind: 'heading', text: sumTitle }, { kind: 'paragraph', text: data.summary.trim() });
    docxBlocks.push({ kind: 'heading', text: sumTitle }, { kind: 'paragraph', text: data.summary.trim() });
    md.push(`## ${sumTitle}`, data.summary.trim(), '');
  }

  const pushEntries = (title: string, raw: string) => {
    const entries = parseSectionEntries(raw);
    if (entries.length === 0) return;
    pdfBlocks.push({ kind: 'heading', text: title });
    docxBlocks.push({ kind: 'heading', text: title });
    md.push(`## ${title}`);
    for (const entry of entries) {
      if (entry.header) {
        pdfBlocks.push({ kind: 'subheading', text: entry.header });
        docxBlocks.push({ kind: 'subheading', text: entry.header });
        md.push(`### ${entry.header}`);
      }
      for (const item of entry.lines) {
        pdfBlocks.push({ kind: 'bullet', text: item });
        docxBlocks.push({ kind: 'bullet', text: item });
        md.push(`- ${item}`);
      }
      md.push('');
    }
  };

  pushEntries(expTitle, data.experience);
  pushEntries('Education', data.education);

  if (data.skills.trim()) {
    pdfBlocks.push({ kind: 'heading', text: skillsTitle }, { kind: 'paragraph', text: data.skills.trim() });
    docxBlocks.push({ kind: 'heading', text: skillsTitle }, { kind: 'paragraph', text: data.skills.trim() });
    md.push(`## ${skillsTitle}`, data.skills.trim(), '');
  }

  return { pdfBlocks, docxBlocks, markdown: md.join('\n').trim() + '\n' };
}

export const resumeStudioTool: Tool = {
  id: 'resume-studio',
  name: 'Resume / CV studio',
  accepts: ['.txt', '.md', '.docx'],
  needs: 1,
  maxFiles: 1,
  allowEmptyFiles: true,
  desc: 'Build a clean single-column resume or academic CV and export PDF or DOCX',
  icon: '<rect x="5" y="2" width="14" height="20" rx="2"/><line x1="9" x2="15" y1="7" y2="7"/><line x1="9" x2="15" y1="11" y2="11"/><line x1="9" x2="13" y1="15" y2="15"/>',
  optionFields: [
    {
      type: 'select',
      key: 'layoutMode',
      label: 'Document layout',
      defaultValue: 'chronological',
      choices: [
        { value: 'chronological', label: 'Chronological resume' },
        { value: 'academic-cv', label: 'Academic CV' }
      ]
    },
    {
      type: 'select',
      key: 'pageSize',
      label: 'Page size',
      defaultValue: 'letter',
      choices: [
        { value: 'letter', label: 'US Letter (8.5 × 11 in)' },
        { value: 'a4', label: 'A4 (210 × 297 mm)' }
      ]
    },
    {
      type: 'text',
      key: 'fullName',
      label: 'Full name',
      defaultValue: 'Jordan Rivera',
      placeholder: 'e.g. Jordan Rivera'
    },
    {
      type: 'text',
      key: 'headline',
      label: 'Contact & links line',
      defaultValue: 'Seattle, WA · jordan.rivera@example.edu · github.com/jrivera',
      placeholder: 'City · Email · Website or ORCID'
    },
    {
      type: 'textarea',
      key: 'summary',
      label: 'Summary / Research profile',
      defaultValue:
        'Focused engineer and researcher specializing in privacy-preserving browser tools, accessible web interfaces, and automated verification.',
      placeholder: '2-3 concise sentences framing your background.'
    },
    {
      type: 'textarea',
      key: 'experience',
      label: 'Experience / Appointments (blank line between roles, - for bullets)',
      defaultValue: DEFAULT_EXPERIENCE,
      placeholder: 'Role | Organization | Dates\n- Measurable bullet point'
    },
    {
      type: 'textarea',
      key: 'education',
      label: 'Education',
      defaultValue: DEFAULT_EDUCATION,
      placeholder: 'Degree | Institution | Year'
    },
    {
      type: 'textarea',
      key: 'skills',
      label: 'Skills / Methods',
      defaultValue: 'TypeScript, Python, Accessibility (WCAG 2.1 AA), PDF/DOCX processing, Statistical Analysis',
      placeholder: 'Comma-separated or grouped skills'
    },
    {
      type: 'select',
      key: 'exportFormat',
      label: 'Output format',
      defaultValue: 'pdf',
      choices: [
        { value: 'pdf', label: 'PDF document (.pdf)' },
        { value: 'docx', label: 'Word document (.docx)' },
        { value: 'md', label: 'Markdown (.md)' }
      ]
    }
  ],

  async run(files, options) {
    const fullName = String(options.values.fullName ?? '').trim();
    if (!fullName) {
      throw new FieldValidationError('fullName', 'Enter your full name to generate the resume preview and export.');
    }

    let summary = String(options.values.summary ?? '');
    if (files.length > 0 && !summary.trim()) {
      summary = (await readTextFromFile(files[0], options.onProgress, options.signal)).slice(0, 600);
    }

    const mode = options.values.layoutMode === 'academic-cv' ? 'academic-cv' : 'chronological';
    const pageSize = options.values.pageSize === 'a4' ? 'a4' : 'letter';
    const exportFormat =
      options.values.exportFormat === 'docx'
        ? 'docx'
        : options.values.exportFormat === 'md'
          ? 'md'
          : 'pdf';

    const data: ResumeData = {
      mode,
      pageSize,
      fullName,
      headline: String(options.values.headline ?? ''),
      summary,
      experience: String(options.values.experience ?? ''),
      education: String(options.values.education ?? ''),
      skills: String(options.values.skills ?? '')
    };

    const built = buildResumeBlocks(data);
    const stem = fullName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'resume';
    const suffix = mode === 'academic-cv' ? 'cv' : 'resume';

    const renderSectionPreview = (heading: string, raw: string) => {
      const entries = parseSectionEntries(raw);
      if (entries.length === 0) return '';
      return `<section class="cv-sec"><h4>${escapeHtml(heading)}</h4>${entries
        .map(
          e =>
            `${e.header ? `<div class="cv-role">${escapeHtml(e.header)}</div>` : ''}${
              e.lines.length
                ? `<ul>${e.lines.map(l => `<li>${escapeHtml(l)}</li>`).join('')}</ul>`
                : ''
            }`
        )
        .join('')}</section>`;
    };

    const previewHtml = `
      <div class="studio-sheet">
        <div class="cv-head">
          <h3>${escapeHtml(data.fullName)}</h3>
          ${data.headline ? `<p class="cv-sub">${escapeHtml(data.headline)}</p>` : ''}
        </div>
        ${data.summary.trim() ? `<section class="cv-sec"><h4>${mode === 'academic-cv' ? 'Profile' : 'Summary'}</h4><p>${escapeHtml(data.summary.trim())}</p></section>` : ''}
        ${renderSectionPreview(mode === 'academic-cv' ? 'Appointments & Experience' : 'Experience', data.experience)}
        ${renderSectionPreview('Education', data.education)}
        ${data.skills.trim() ? `<section class="cv-sec"><h4>${mode === 'academic-cv' ? 'Methods & Skills' : 'Skills'}</h4><p>${escapeHtml(data.skills.trim())}</p></section>` : ''}
      </div>
    `;

    if (exportFormat === 'docx') {
      const blob = await createStructuredDocxBlob({
        blocks: built.docxBlocks,
        pageWidthTwips: pageSize === 'a4' ? 11906 : 12240,
        pageHeightTwips: pageSize === 'a4' ? 16838 : 15840
      });
      return {
        summary: `Prepared ${mode === 'academic-cv' ? 'Academic CV' : 'Resume'} (.docx) for ${fullName}.`,
        previewText: built.markdown,
        previewHtml,
        outputs: [{ name: `${stem}-${suffix}.docx`, blob }]
      };
    }

    if (exportFormat === 'md') {
      return {
        summary: `Prepared ${mode === 'academic-cv' ? 'Academic CV' : 'Resume'} (.md) for ${fullName}.`,
        previewText: built.markdown,
        previewHtml,
        outputs: [
          {
            name: `${stem}-${suffix}.md`,
            blob: new Blob([built.markdown], { type: 'text/markdown;charset=utf-8' })
          }
        ]
      };
    }

    const pdf = await renderStructuredPdf(built.pdfBlocks, {
      pageSize,
      fontFamily: mode === 'academic-cv' ? 'serif' : 'sans',
      showPageNumbers: mode === 'academic-cv',
      onProgress: options.onProgress
    });

    const unicodeNote = pdf.hadUnsupportedUnicode
      ? ' (Some non-Latin characters were substituted for WinAnsi PDF fonts; export DOCX or MD for full Unicode preservation.)'
      : '';

    return {
      summary: `Built ${pdf.pageCount}-page ${mode === 'academic-cv' ? 'Academic CV' : 'Resume'} PDF for ${fullName}.${unicodeNote}`,
      previewText: built.markdown,
      previewHtml,
      outputs: [
        {
          name: `${stem}-${suffix}.pdf`,
          blob: uint8ToBlob(pdf.bytes, 'application/pdf')
        }
      ]
    };
  }
};
