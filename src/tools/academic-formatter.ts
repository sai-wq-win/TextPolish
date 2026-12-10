import { createStructuredDocxBlob, type StructuredDocBlock } from '../utils/docx-writer';
import { renderStructuredPdf, type PdfBlock } from '../utils/document-pdf';
import { escapeHtml, readTextFromFile, uint8ToBlob } from '../utils/format';
import { FieldValidationError } from '../utils/pdf-utils';
import type { Tool } from './types';

export interface AcademicHeading {
  level: 1 | 2 | 3;
  title: string;
  sectionNumber: string;
}

export interface AcademicDocumentInput {
  preset: 'thesis' | 'journal-paper' | 'course-essay';
  pageSize: 'letter' | 'a4';
  marginPreset: 'standard' | 'thesis-binding' | 'wide';
  lineSpacing: '1.15' | '1.5' | '2.0';
  includeToc: boolean;
  includePageNumbers: boolean;
  docTitle: string;
  docAuthor: string;
  manuscriptText: string;
}

const DEFAULT_MANUSCRIPT = [
  '# Abstract',
  'This study investigates offline-first client architectures for reproducible manuscript preparation without external server dependencies.',
  '',
  '# Introduction',
  'Academic writing workflows frequently involve sensitive peer-review drafts and datasets.',
  '## Research Questions',
  '- Can browser sandboxes verify structural and bibliographic integrity locally?',
  '- How do deterministic layout rules preserve compatibility across DOCX and PDF?',
  '',
  '# Methodology',
  'All parsing and formatting run within strict Content Security Policy isolation.',
  '',
  '# Results',
  'Across test corpora, zero external network requests occurred during document assembly.',
  '',
  '# Discussion',
  'Local pipelines prevent inadvertent manuscript exposure before blind review.',
  '',
  '# References',
  'Smith, J. (2024). Local-First Tools in Scholarship. Privacy Review.'
].join('\n');

export function extractOutlineHeadings(markdown: string): AcademicHeading[] {
  const headings: AcademicHeading[] = [];
  let h1 = 0;
  let h2 = 0;
  let h3 = 0;

  for (const rawLine of markdown.replace(/\r\n?/g, '\n').split('\n')) {
    const m = rawLine.match(/^(#{1,3})\s+(.+)$/);
    if (!m) continue;
    const level = m[1].length as 1 | 2 | 3;
    const title = m[2].trim();
    if (!title) continue;
    if (level === 1) {
      h1++;
      h2 = 0;
      h3 = 0;
      headings.push({ level, title, sectionNumber: `${h1}.` });
    } else if (level === 2) {
      if (h1 === 0) h1 = 1;
      h2++;
      h3 = 0;
      headings.push({ level, title, sectionNumber: `${h1}.${h2}` });
    } else {
      if (h1 === 0) h1 = 1;
      if (h2 === 0) h2 = 1;
      h3++;
      headings.push({ level, title, sectionNumber: `${h1}.${h2}.${h3}` });
    }
  }
  return headings;
}

export function resolveAcademicMargins(
  preset: AcademicDocumentInput['marginPreset']
): { pt: { top: number; right: number; bottom: number; left: number }; twips: { top: number; right: number; bottom: number; left: number } } {
  if (preset === 'thesis-binding') {
    return {
      pt: { top: 72, right: 72, bottom: 72, left: 108 }, // 1.5in left binding edge
      twips: { top: 1440, right: 1440, bottom: 1440, left: 2160 }
    };
  }
  if (preset === 'wide') {
    return {
      pt: { top: 90, right: 90, bottom: 90, left: 90 }, // 1.25in margins
      twips: { top: 1800, right: 1800, bottom: 1800, left: 1800 }
    };
  }
  return {
    pt: { top: 72, right: 72, bottom: 72, left: 72 }, // 1in standard margins
    twips: { top: 1440, right: 1440, bottom: 1440, left: 1440 }
  };
}

export function compileAcademicDocument(input: AcademicDocumentInput): {
  headings: AcademicHeading[];
  pdfBlocks: PdfBlock[];
  docxBlocks: StructuredDocBlock[];
  markdown: string;
} {
  const headings = extractOutlineHeadings(input.manuscriptText);
  const pdfBlocks: PdfBlock[] = [];
  const docxBlocks: StructuredDocBlock[] = [];
  const mdLines: string[] = [];

  const subtitleLabel =
    input.preset === 'thesis'
      ? 'Thesis / Dissertation Manuscript'
      : input.preset === 'journal-paper'
        ? 'Journal Manuscript Draft'
        : 'Academic Essay';

  const authorLine = [input.docAuthor.trim(), subtitleLabel].filter(Boolean).join(' · ');

  pdfBlocks.push({ kind: 'title', text: input.docTitle });
  docxBlocks.push({ kind: 'title', text: input.docTitle });
  mdLines.push(`# ${input.docTitle}`);

  if (authorLine) {
    pdfBlocks.push({ kind: 'subtitle', text: authorLine });
    docxBlocks.push({ kind: 'subtitle', text: authorLine });
    mdLines.push(`_${authorLine}_`);
  }
  mdLines.push('');

  if (input.includeToc && headings.length > 0) {
    pdfBlocks.push({ kind: 'heading', text: 'Table of Contents' });
    docxBlocks.push({ kind: 'heading', text: 'Table of Contents' });
    mdLines.push('## Table of Contents');

    for (const h of headings) {
      const indent = h.level === 1 ? '' : h.level === 2 ? '  ' : '    ';
      const entry = `${indent}${h.sectionNumber} ${h.title}`;
      pdfBlocks.push({ kind: 'paragraph', text: entry });
      docxBlocks.push({ kind: 'paragraph', text: entry });
      mdLines.push(`- ${h.sectionNumber} ${h.title}`);
    }

    if (input.preset === 'thesis') {
      pdfBlocks.push({ kind: 'pageBreak' });
      docxBlocks.push({ kind: 'pageBreak' });
    } else {
      pdfBlocks.push({ kind: 'spacer', pt: 8 });
    }
    mdLines.push('');
  }

  let hIdx = 0;
  for (const rawLine of input.manuscriptText.replace(/\r\n?/g, '\n').split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;

    const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const heading = headings[hIdx++];
      const numberedTitle = heading ? `${heading.sectionNumber} ${heading.title}` : headingMatch[2].trim();
      if (level === 1) {
        pdfBlocks.push({ kind: 'heading', text: numberedTitle });
        docxBlocks.push({ kind: 'heading', text: numberedTitle });
        mdLines.push(`## ${numberedTitle}`);
      } else {
        pdfBlocks.push({ kind: 'subheading', text: numberedTitle });
        docxBlocks.push({ kind: 'subheading', text: numberedTitle });
        mdLines.push(`### ${numberedTitle}`);
      }
      continue;
    }

    if (/^[-*\u2022]\s+/.test(line)) {
      const item = line.replace(/^[-*\u2022]\s+/, '').trim();
      pdfBlocks.push({ kind: 'bullet', text: item });
      docxBlocks.push({ kind: 'bullet', text: item });
      mdLines.push(`- ${item}`);
      continue;
    }

    pdfBlocks.push({ kind: 'paragraph', text: line });
    docxBlocks.push({ kind: 'paragraph', text: line });
    mdLines.push(line, '');
  }

  return { headings, pdfBlocks, docxBlocks, markdown: mdLines.join('\n').trim() + '\n' };
}

export const academicFormatterTool: Tool = {
  id: 'academic-formatter',
  name: 'Academic formatting studio',
  accepts: ['.txt', '.md', '.docx'],
  needs: 1,
  maxFiles: 1,
  allowEmptyFiles: true,
  desc: 'Format theses, papers & essays with margins, TOC, and page numbering',
  icon: '<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/><line x1="8" x2="16" y1="7" y2="7"/><line x1="8" x2="14" y1="11" y2="11"/>',
  optionFields: [
    {
      type: 'select',
      key: 'preset',
      label: 'Document preset',
      defaultValue: 'thesis',
      choices: [
        { value: 'thesis', label: 'Thesis / Dissertation (TOC + title break)' },
        { value: 'journal-paper', label: 'Journal Manuscript Draft' },
        { value: 'course-essay', label: 'Course / Seminar Essay' }
      ]
    },
    {
      type: 'select',
      key: 'pageSize',
      label: 'Page size',
      defaultValue: 'a4',
      choices: [
        { value: 'a4', label: 'A4 (210 × 297 mm)' },
        { value: 'letter', label: 'US Letter (8.5 × 11 in)' }
      ]
    },
    {
      type: 'select',
      key: 'marginPreset',
      label: 'Page margins',
      defaultValue: 'thesis-binding',
      choices: [
        { value: 'thesis-binding', label: 'Thesis binding (1.5 in left, 1 in others)' },
        { value: 'standard', label: 'Standard (1.0 in all sides)' },
        { value: 'wide', label: 'Wide editorial (1.25 in all sides)' }
      ]
    },
    {
      type: 'select',
      key: 'lineSpacing',
      label: 'Line spacing',
      defaultValue: '1.5',
      choices: [
        { value: '1.15', label: '1.15× Compact' },
        { value: '1.5', label: '1.5× Standard Academic' },
        { value: '2.0', label: '2.0× Double-spaced' }
      ]
    },
    {
      type: 'checkbox',
      key: 'includeToc',
      label: 'Include Table of Contents from # headings',
      defaultValue: true
    },
    {
      type: 'checkbox',
      key: 'includePageNumbers',
      label: 'Include page numbers in footer',
      defaultValue: true
    },
    {
      type: 'text',
      key: 'docTitle',
      label: 'Document title',
      defaultValue: 'Client-Side Reproducibility in Academic Publishing',
      placeholder: 'Enter manuscript or thesis title'
    },
    {
      type: 'text',
      key: 'docAuthor',
      label: 'Author / Department',
      defaultValue: 'Department of Computer Science',
      placeholder: 'Author name and affiliation'
    },
    {
      type: 'textarea',
      key: 'manuscriptText',
      label: 'Manuscript text (Markdown # headings; reads selected file when empty)',
      defaultValue: DEFAULT_MANUSCRIPT,
      placeholder: '# Abstract\n...\n# Introduction\n...'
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
    const docTitle = String(options.values.docTitle ?? '').trim();
    if (!docTitle) {
      throw new FieldValidationError('docTitle', 'Enter a document title.');
    }

    let manuscriptText = String(options.values.manuscriptText ?? '');
    if (files.length > 0) {
      const fileText = await readTextFromFile(files[0], options.onProgress, options.signal);
      if (fileText.trim()) {
        manuscriptText = fileText;
      }
    }
    if (!manuscriptText.trim()) {
      throw new FieldValidationError('manuscriptText', 'Add manuscript content or select a text/DOCX file.');
    }

    const presetRaw = String(options.values.preset ?? 'thesis');
    const preset: AcademicDocumentInput['preset'] =
      presetRaw === 'journal-paper' || presetRaw === 'course-essay' ? presetRaw : 'thesis';
    const pageSize = options.values.pageSize === 'letter' ? 'letter' : 'a4';
    const marginRaw = String(options.values.marginPreset ?? 'thesis-binding');
    const marginPreset: AcademicDocumentInput['marginPreset'] =
      marginRaw === 'standard' || marginRaw === 'wide' ? marginRaw : 'thesis-binding';
    const spacingRaw = String(options.values.lineSpacing ?? '1.5');
    const lineSpacing: AcademicDocumentInput['lineSpacing'] =
      spacingRaw === '1.15' || spacingRaw === '2.0' ? spacingRaw : '1.5';

    const includeToc = Boolean(options.values.includeToc);
    const includePageNumbers = Boolean(options.values.includePageNumbers);
    const docAuthor = String(options.values.docAuthor ?? '');
    const exportFormat =
      options.values.exportFormat === 'docx'
        ? 'docx'
        : options.values.exportFormat === 'md'
          ? 'md'
          : 'pdf';

    const compiled = compileAcademicDocument({
      preset,
      pageSize,
      marginPreset,
      lineSpacing,
      includeToc,
      includePageNumbers,
      docTitle,
      docAuthor,
      manuscriptText
    });

    const margins = resolveAcademicMargins(marginPreset);
    const stem = docTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'manuscript';

    const tocPreview =
      includeToc && compiled.headings.length > 0
        ? `<div class="studio-block"><strong>Table of Contents (${compiled.headings.length} headings)</strong><ul>${compiled.headings
            .map(h => `<li>${escapeHtml(h.sectionNumber)} ${escapeHtml(h.title)}</li>`)
            .join('')}</ul></div>`
        : '';

    const previewHtml = `
      <div class="studio-sheet">
        <div class="cv-head">
          <h3>${escapeHtml(docTitle)}</h3>
          ${docAuthor ? `<p class="cv-sub">${escapeHtml(docAuthor)} · ${escapeHtml(preset)} · ${lineSpacing}× spacing</p>` : ''}
        </div>
        ${tocPreview}
        <p class="studio-disclaimer">${compiled.headings.length} numbered headings compiled · ${pageSize.toUpperCase()} · ${marginPreset} margins · page numbering ${includePageNumbers ? 'enabled' : 'disabled'}.</p>
      </div>
    `;

    if (exportFormat === 'docx') {
      const lineSpacingTwips = lineSpacing === '2.0' ? 480 : lineSpacing === '1.5' ? 360 : 276;
      const blob = await createStructuredDocxBlob({
        blocks: compiled.docxBlocks,
        marginTwips: margins.twips,
        pageWidthTwips: pageSize === 'a4' ? 11906 : 12240,
        pageHeightTwips: pageSize === 'a4' ? 16838 : 15840,
        lineSpacingTwips
      });
      return {
        summary: `Formatted ${preset} (${compiled.headings.length} headings) as DOCX.`,
        previewText: compiled.markdown,
        previewHtml,
        outputs: [{ name: `${stem}-formatted.docx`, blob }]
      };
    }

    if (exportFormat === 'md') {
      return {
        summary: `Compiled ${compiled.headings.length} numbered sections into Markdown.`,
        previewText: compiled.markdown,
        previewHtml,
        outputs: [
          {
            name: `${stem}-formatted.md`,
            blob: new Blob([compiled.markdown], { type: 'text/markdown;charset=utf-8' })
          }
        ]
      };
    }

    const pdf = await renderStructuredPdf(compiled.pdfBlocks, {
      pageSize,
      fontFamily: 'serif',
      margins: margins.pt,
      lineHeightMultiplier: Number(lineSpacing) * 1.12,
      headerText: docTitle.slice(0, 65),
      showPageNumbers: includePageNumbers,
      onProgress: options.onProgress
    });

    const unicodeNote = pdf.hadUnsupportedUnicode
      ? ' Some non-Latin characters were substituted for WinAnsi PDF fonts; export DOCX or MD for full Unicode preservation.'
      : '';

    return {
      summary: `Formatted ${pdf.pageCount}-page ${preset} PDF (${compiled.headings.length} TOC entries).${unicodeNote}`,
      previewText: compiled.markdown,
      previewHtml,
      outputs: [
        {
          name: `${stem}-formatted.pdf`,
          blob: uint8ToBlob(pdf.bytes, 'application/pdf')
        }
      ]
    };
  }
};
