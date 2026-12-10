import { createStructuredDocxBlob, type StructuredDocBlock } from '../utils/docx-writer';
import { renderStructuredPdf, type PdfBlock } from '../utils/document-pdf';
import { escapeHtml, readTextFromFile, uint8ToBlob } from '../utils/format';
import { FieldValidationError } from '../utils/pdf-utils';
import type { Tool } from './types';

export interface CoverLetterInput {
  applicantName: string;
  contactLine: string;
  company: string;
  targetRole: string;
  hiringManager: string;
  tone: 'concise' | 'academic' | 'executive';
  highlights: string;
}

export function composeCoverLetterParagraphs(input: CoverLetterInput): string[] {
  const salutation = input.hiringManager.trim()
    ? `Dear ${input.hiringManager.trim()},`
    : 'Dear Hiring Committee,';

  const openerByTone: Record<CoverLetterInput['tone'], string> = {
    concise: `I am writing to apply for the ${input.targetRole} position at ${input.company}. With direct experience delivering measurable outcomes and dependable technical work, I am keen to contribute immediately to your team.`,
    academic: `Please accept my application for the ${input.targetRole} position at ${input.company}. My research record, methodological rigour, and collaborative mentorship align closely with the priorities of your group.`,
    executive: `I am pleased to submit my candidacy for the ${input.targetRole} role at ${input.company}. Across complex cross-functional programs, I have paired strategic clarity with disciplined execution.`
  };

  const closingByTone: Record<CoverLetterInput['tone'], string> = {
    concise: `Thank you for reviewing my application. I welcome the opportunity to discuss how my background fits the ${input.targetRole} role at ${input.company}.`,
    academic: `Thank you for your consideration. Supporting materials and references are enclosed, and I welcome the chance to discuss my scholarship and fit with ${input.company}.`,
    executive: `Thank you for your time and consideration. I look forward to discussing how I can support ${input.company}'s upcoming priorities.`
  };

  const highlightLines = input.highlights
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map(l => l.replace(/^[-*\u2022]\s+/, '').trim())
    .filter(Boolean);

  const paragraphs: string[] = [
    salutation,
    openerByTone[input.tone]
  ];

  if (highlightLines.length > 0) {
    paragraphs.push(
      `Selected evidence of relevant fit for ${input.targetRole}:`,
      ...highlightLines.map(line => `- ${line}`)
    );
  }

  paragraphs.push(
    closingByTone[input.tone],
    'Sincerely,',
    input.applicantName
  );

  return paragraphs;
}

export const coverLetterStudioTool: Tool = {
  id: 'cover-letter-studio',
  name: 'Cover letter studio',
  accepts: ['.txt', '.md', '.docx'],
  needs: 1,
  maxFiles: 1,
  allowEmptyFiles: true,
  desc: 'Compose structured cover letters and export clean PDF, DOCX, or TXT',
  icon: '<rect x="3" y="5" width="18" height="14" rx="2"/><polyline points="3 7 12 13 21 7"/>',
  optionFields: [
    {
      type: 'text',
      key: 'applicantName',
      label: 'Your name',
      defaultValue: 'Jordan Rivera',
      placeholder: 'Full name'
    },
    {
      type: 'text',
      key: 'contactLine',
      label: 'Contact line',
      defaultValue: 'Seattle, WA · jordan.rivera@example.edu',
      placeholder: 'City · Email · Phone'
    },
    {
      type: 'text',
      key: 'company',
      label: 'Organization / University',
      defaultValue: 'Open Research Institute',
      placeholder: 'Target organization'
    },
    {
      type: 'text',
      key: 'targetRole',
      label: 'Target role',
      defaultValue: 'Research Software Engineer',
      placeholder: 'Role title'
    },
    {
      type: 'text',
      key: 'hiringManager',
      label: 'Recipient / Committee (optional)',
      defaultValue: '',
      placeholder: 'Leave blank for Dear Hiring Committee'
    },
    {
      type: 'select',
      key: 'tone',
      label: 'Letter tone',
      defaultValue: 'concise',
      choices: [
        { value: 'concise', label: 'Concise & direct' },
        { value: 'academic', label: 'Academic & scholarly' },
        { value: 'executive', label: 'Leadership & strategic' }
      ]
    },
    {
      type: 'textarea',
      key: 'highlights',
      label: 'Key achievements / evidence (one per line)',
      defaultValue:
        'Built zero-network browser tools serving multilingual academic workflows with strict privacy guarantees.\nLed accessibility remediation reaching WCAG 2.1 AA across desktop and mobile viewports.',
      placeholder: 'One concrete accomplishment per line'
    },
    {
      type: 'select',
      key: 'exportFormat',
      label: 'Output format',
      defaultValue: 'pdf',
      choices: [
        { value: 'pdf', label: 'PDF document (.pdf)' },
        { value: 'docx', label: 'Word document (.docx)' },
        { value: 'txt', label: 'Plain text (.txt)' }
      ]
    }
  ],

  async run(files, options) {
    const applicantName = String(options.values.applicantName ?? '').trim();
    const company = String(options.values.company ?? '').trim();
    const targetRole = String(options.values.targetRole ?? '').trim();

    if (!applicantName) throw new FieldValidationError('applicantName', 'Enter your name.');
    if (!company) throw new FieldValidationError('company', 'Enter the target organization.');
    if (!targetRole) throw new FieldValidationError('targetRole', 'Enter the target role.');

    let highlights = String(options.values.highlights ?? '');
    if (files.length > 0 && !highlights.trim()) {
      highlights = (await readTextFromFile(files[0], options.onProgress, options.signal)).slice(0, 1200);
    }

    const toneRaw = String(options.values.tone ?? 'concise');
    const tone: CoverLetterInput['tone'] =
      toneRaw === 'academic' || toneRaw === 'executive' ? toneRaw : 'concise';
    const contactLine = String(options.values.contactLine ?? '').trim();
    const paragraphs = composeCoverLetterParagraphs({
      applicantName,
      contactLine,
      company,
      targetRole,
      hiringManager: String(options.values.hiringManager ?? ''),
      tone,
      highlights
    });

    const headerLines = [applicantName, contactLine, `Application: ${targetRole} — ${company}`].filter(Boolean);
    const plainText = `${headerLines.join('\n')}\n\n${paragraphs.join('\n\n')}\n`;

    const pdfBlocks: PdfBlock[] = [
      { kind: 'title', text: applicantName },
      ...(contactLine ? [{ kind: 'subtitle' as const, text: contactLine }] : []),
      { kind: 'divider' },
      { kind: 'paragraph', text: `${company} — ${targetRole}` },
      { kind: 'spacer', pt: 6 },
      ...paragraphs.map(p =>
        p.startsWith('- ')
          ? ({ kind: 'bullet', text: p.slice(2) } satisfies PdfBlock)
          : ({ kind: 'paragraph', text: p } satisfies PdfBlock)
      )
    ];

    const docxBlocks: StructuredDocBlock[] = [
      { kind: 'title', text: applicantName },
      ...(contactLine ? [{ kind: 'subtitle' as const, text: contactLine }] : []),
      { kind: 'subheading', text: `${company} — ${targetRole}` },
      ...paragraphs.map(p =>
        p.startsWith('- ')
          ? ({ kind: 'bullet', text: p.slice(2) } satisfies StructuredDocBlock)
          : ({ kind: 'paragraph', text: p } satisfies StructuredDocBlock)
      )
    ];

    const previewHtml = `
      <div class="studio-sheet">
        <div class="cv-head">
          <h3>${escapeHtml(applicantName)}</h3>
          ${contactLine ? `<p class="cv-sub">${escapeHtml(contactLine)}</p>` : ''}
        </div>
        <p class="cv-role">${escapeHtml(company)} — ${escapeHtml(targetRole)}</p>
        ${paragraphs
          .map(p =>
            p.startsWith('- ')
              ? `<ul><li>${escapeHtml(p.slice(2))}</li></ul>`
              : `<p>${escapeHtml(p)}</p>`
          )
          .join('')}
      </div>
    `;

    const stem = `${company}-${targetRole}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'cover-letter';

    const exportFormat =
      options.values.exportFormat === 'docx'
        ? 'docx'
        : options.values.exportFormat === 'txt'
          ? 'txt'
          : 'pdf';

    if (exportFormat === 'docx') {
      const blob = await createStructuredDocxBlob({ blocks: docxBlocks });
      return {
        summary: `Cover letter (.docx) prepared for ${targetRole} at ${company}.`,
        previewText: plainText,
        previewHtml,
        outputs: [{ name: `cover-letter-${stem}.docx`, blob }]
      };
    }

    if (exportFormat === 'txt') {
      return {
        summary: `Cover letter (.txt) prepared for ${targetRole} at ${company}.`,
        previewText: plainText,
        previewHtml,
        outputs: [
          {
            name: `cover-letter-${stem}.txt`,
            blob: new Blob([plainText], { type: 'text/plain;charset=utf-8' })
          }
        ]
      };
    }

    const pdf = await renderStructuredPdf(pdfBlocks, {
      fontFamily: tone === 'academic' ? 'serif' : 'sans',
      onProgress: options.onProgress
    });

    const unicodeNote = pdf.hadUnsupportedUnicode
      ? ' Some non-Latin characters were substituted for WinAnsi PDF fonts; export TXT for full Unicode preservation.'
      : '';

    return {
      summary: `Cover letter PDF (${pdf.pageCount} page) prepared for ${targetRole} at ${company}.${unicodeNote}`,
      previewText: plainText,
      previewHtml,
      outputs: [
        {
          name: `cover-letter-${stem}.pdf`,
          blob: uint8ToBlob(pdf.bytes, 'application/pdf')
        }
      ]
    };
  }
};
