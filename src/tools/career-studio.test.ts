import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { atsAnalyzerTool, analyzeResumeForAts, extractJobKeywords } from './ats-analyzer';
import {
  applicationTrackerTool,
  exportApplicationsCsv,
  parseImportedApplications,
  sanitizeCsvCell
} from './application-tracker';
import { composeCoverLetterParagraphs, coverLetterStudioTool } from './cover-letter-studio';
import { buildResumeBlocks, resumeStudioTool } from './resume-studio';
import { renderStructuredPdf } from '../utils/document-pdf';
import { createStructuredDocxBlob } from '../utils/docx-writer';

describe('Career Studio suite', () => {
  it('ATS Analyzer runs deterministic rule checks and JD keyword matching without fabricating predictions', async () => {
    const sampleResume = [
      'Jordan Rivera',
      'jordan@example.edu | github.com/jrivera',
      '',
      'Summary',
      'Senior software engineer building privacy-preserving web applications.',
      '',
      'Experience',
      '- Built TypeScript PDF tooling reducing load time by 42% for 10k monthly users',
      '- Maintained CI regression checks and automated test suites across 3 browsers',
      '',
      'Education',
      'M.S. Computer Science, State University',
      '',
      'Skills',
      'TypeScript, Accessibility, CI/CD, Playwright, Vitest'
    ].join('\n');

    const jd = 'Seeking a TypeScript engineer with Playwright testing experience, accessibility skills, and GraphQL API knowledge.';
    const report = analyzeResumeForAts(sampleResume, jd);

    expect(report.wordCount).toBeGreaterThan(35);
    expect(report.quantifiedBulletCount).toBe(1);
    expect(report.matchedSections).toContain('Experience');
    expect(report.matchedSections).toContain('Education');
    expect(report.matchedSections).toContain('Skills');
    expect(report.jdMatched).toContain('typescript');
    expect(report.jdMatched).toContain('playwright');
    expect(report.jdMissing).toContain('graphql');
    expect(report.jdMatchPct).toBeGreaterThan(0);

    const kws = extractJobKeywords(jd);
    expect(kws).toContain('typescript');

    const res = await atsAnalyzerTool.run([], {
      values: {
        resumeText: sampleResume,
        jobDescription: jd,
        format: 'md'
      }
    });
    expect(res.outputs).toHaveLength(1);
    expect(res.previewText).toContain('Does not simulate proprietary employer software');
    expect(res.previewHtml).toContain('studio-check');
  });

  it('Resume Studio generates valid PDF, DOCX, and Markdown outputs and neutralizes non-WinAnsi safely', async () => {
    const built = buildResumeBlocks({
      mode: 'academic-cv',
      pageSize: 'a4',
      fullName: 'Dr. Jordan Rivera — PhD',
      headline: 'Seattle · jordan@example.edu',
      summary: 'Researching offline-first software.',
      experience: 'Assistant Professor | Tech Univ | 2021-Present\n- Supervised 6 thesis students',
      education: 'PhD Computer Science | 2020',
      skills: 'Formal Methods, TypeScript'
    });
    expect(built.markdown).toContain('## Appointments & Experience');

    const pdfOut = await renderStructuredPdf(built.pdfBlocks, {
      pageSize: 'a4',
      fontFamily: 'serif',
      showPageNumbers: true
    });
    const parsedPdf = await PDFDocument.load(pdfOut.bytes);
    expect(parsedPdf.getPageCount()).toBeGreaterThanOrEqual(1);

    const docxBlob = await createStructuredDocxBlob({ blocks: built.docxBlocks });
    expect(docxBlob.size).toBeGreaterThan(500);

    const toolRes = await resumeStudioTool.run([], {
      values: {
        layoutMode: 'chronological',
        pageSize: 'letter',
        fullName: 'Jordan <script>alert(1)</script>',
        headline: 'jordan@example.edu',
        summary: 'Product engineer',
        experience: 'Engineer | Acme | 2024\n- Shipped fast releases',
        education: 'B.S. CS',
        skills: 'TypeScript',
        exportFormat: 'pdf'
      }
    });
    expect(toolRes.outputs[0].name).toMatch(/\.pdf$/);
    expect(toolRes.previewHtml).not.toContain('<script>');
    expect(toolRes.previewHtml).toContain('&lt;script&gt;');
  });

  it('Cover Letter Studio composes tone-specific paragraphs and validates required fields', async () => {
    const paras = composeCoverLetterParagraphs({
      applicantName: 'Jordan Rivera',
      contactLine: 'jordan@example.edu',
      company: 'Horizon Lab',
      targetRole: 'Research Engineer',
      hiringManager: '',
      tone: 'academic',
      highlights: '- Published two privacy benchmarks\n- Built open-source tooling'
    });
    expect(paras[0]).toBe('Dear Hiring Committee,');
    expect(paras.join('\n')).toContain('scholarship and fit');

    await expect(
      coverLetterStudioTool.run([], {
        values: {
          applicantName: 'Jordan',
          contactLine: '',
          company: '',
          targetRole: 'Engineer',
          hiringManager: '',
          tone: 'concise',
          highlights: '',
          exportFormat: 'txt'
        }
      })
    ).rejects.toThrow(/target organization/i);

    const res = await coverLetterStudioTool.run([], {
      values: {
        applicantName: 'Jordan Rivera',
        contactLine: 'jordan@example.edu',
        company: 'Horizon Lab',
        targetRole: 'Research Engineer',
        hiringManager: 'Dr. Patel',
        tone: 'concise',
        highlights: 'Shipped 100% offline tooling',
        exportFormat: 'txt'
      }
    });
    expect(res.outputs[0].name).toBe('cover-letter-horizon-lab-research-engineer.txt');
    const txt = await res.outputs[0].blob.text();
    expect(txt).toContain('Dear Dr. Patel,');
  });

  it('Cover Letter PDF warns instead of silently dropping non-WinAnsi characters', async () => {
    const res = await coverLetterStudioTool.run([], {
      values: {
        applicantName: '张伟',
        contactLine: 'zhang@example.cn',
        company: 'Horizon Lab',
        targetRole: 'Research Engineer',
        hiringManager: '',
        tone: 'concise',
        highlights: 'Shipped offline tooling',
        exportFormat: 'pdf'
      }
    });
    expect(res.outputs[0].name).toMatch(/\.pdf$/);
    expect(res.summary).toMatch(/non-Latin characters were substituted/i);
  });

  it('Application Tracker protects CSV exports against formula injection and parses JSON/CSV safely', async () => {
    expect(sanitizeCsvCell('=CMD("calc")')).toBe('"\'=CMD(""calc"")"');
    expect(sanitizeCsvCell('+1-555-0100')).toBe('"\'+1-555-0100"');
    expect(sanitizeCsvCell('Normal Note')).toBe('"Normal Note"');

    const csv = exportApplicationsCsv([
      {
        id: '1',
        company: 'Horizon',
        role: 'Engineer',
        status: 'Applied',
        deadline: '2026-12-30',
        notes: '=HYPERLINK("bad")',
        updatedAt: '2026-12-07'
      }
    ]);
    expect(csv).toContain('"\'=HYPERLINK(""bad"")"');

    const imported = parseImportedApplications('Company,Role,Status,Deadline,Notes\nApex,Analyst,Interviewing,2026-12-15,Round 2');
    expect(imported).toHaveLength(1);
    expect(imported[0].company).toBe('Apex');
    expect(imported[0].status).toBe('Interviewing');

    const emptyView = await applicationTrackerTool.run([], {
      values: { action: 'view', exportFormat: 'csv' }
    });
    expect(emptyView.outputs).toHaveLength(0);
  });

  it('Application Tracker round-trips its own CSV export without a phantom header row', () => {
    const csv = exportApplicationsCsv([
      {
        id: 'app-1',
        company: 'Horizon Lab',
        role: 'Research Engineer',
        status: 'Interviewing',
        deadline: '2026-12-20',
        notes: 'Round 2',
        updatedAt: '2026-12-10'
      }
    ]);
    const imported = parseImportedApplications(csv);
    expect(imported).toHaveLength(1);
    expect(imported[0]).toMatchObject({
      id: 'app-1',
      company: 'Horizon Lab',
      role: 'Research Engineer',
      status: 'Interviewing',
      deadline: '2026-12-20',
      notes: 'Round 2'
    });
  });

  it('imports a UTF-16 CSV export without mojibake or NUL characters', async () => {
    const csv = 'Company,Role,Status,Deadline,Notes\nAcmé Labs,Ingénieur,Applied,2026-12-31,Résumé round 1';
    const bytes = new Uint8Array(2 + csv.length * 2);
    bytes[0] = 0xff;
    bytes[1] = 0xfe;
    for (let i = 0; i < csv.length; i++) {
      const code = csv.charCodeAt(i);
      bytes[2 + i * 2] = code & 0xff;
      bytes[3 + i * 2] = code >> 8;
    }

    const result = await applicationTrackerTool.run(
      [new File([bytes], 'applications.csv', { type: 'text/csv' })],
      { values: { action: 'import', exportFormat: 'csv' } }
    );
    expect(result.previewHtml).toContain('Acmé Labs');
    expect(result.previewHtml).toContain('Ingénieur');
    expect(result.previewHtml).not.toContain('\u0000');
    expect(result.previewHtml).not.toContain('\uFFFD');

    await applicationTrackerTool.run([], { values: { action: 'clear', exportFormat: 'csv' } });
  });
});

