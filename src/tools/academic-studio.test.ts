import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import {
  academicFormatterTool,
  compileAcademicDocument,
  extractOutlineHeadings
} from './academic-formatter';
import { citationFormatterTool } from './citation-formatter';
import { auditManuscriptAndBib, extractInlineCitationKeys, referenceAuditTool } from './reference-audit';
import { analyzeResearchStructure, researchAuditTool } from './research-audit';

describe('Chunk 4 Academic Formatting & Research Utilities', () => {
  it('compiles outline headings, TOC, and multi-page thesis PDF + DOCX cleanly', async () => {
    const md = [
      '# Abstract',
      'Concise study abstract.',
      '# Introduction',
      'Opening context.',
      '## Hypothesis',
      'Clear statement.',
      '# Discussion',
      'Interpretation.'
    ].join('\n');

    const outline = extractOutlineHeadings(md);
    expect(outline.map(h => h.sectionNumber)).toEqual(['1.', '2.', '2.1', '3.']);

    const compiled = compileAcademicDocument({
      preset: 'thesis',
      pageSize: 'a4',
      marginPreset: 'thesis-binding',
      lineSpacing: '1.5',
      includeToc: true,
      includePageNumbers: true,
      docTitle: 'Local Verification Study',
      docAuthor: 'Dr. Patel',
      manuscriptText: md
    });
    expect(compiled.markdown).toContain('## Table of Contents');

    const pdfRes = await academicFormatterTool.run([], {
      values: {
        preset: 'thesis',
        pageSize: 'a4',
        marginPreset: 'thesis-binding',
        lineSpacing: '1.5',
        includeToc: true,
        includePageNumbers: true,
        docTitle: 'Local Verification Study',
        docAuthor: 'Dr. Patel',
        manuscriptText: md,
        exportFormat: 'pdf'
      }
    });
    expect(pdfRes.outputs[0].name).toMatch(/-formatted\.pdf$/);
    const pdfDoc = await PDFDocument.load(await pdfRes.outputs[0].blob.arrayBuffer());
    // Thesis preset inserts a page break after TOC
    expect(pdfDoc.getPageCount()).toBeGreaterThanOrEqual(2);

    const docxRes = await academicFormatterTool.run([], {
      values: {
        preset: 'journal-paper',
        pageSize: 'letter',
        marginPreset: 'standard',
        lineSpacing: '2.0',
        includeToc: false,
        includePageNumbers: true,
        docTitle: 'Journal Draft',
        docAuthor: 'Author',
        manuscriptText: md,
        exportFormat: 'docx'
      }
    });
    expect(docxRes.outputs[0].name).toBe('journal-draft-formatted.docx');
    expect(docxRes.outputs[0].blob.size).toBeGreaterThan(500);
  });

  it('flags non-WinAnsi characters when exporting a PDF instead of dropping them silently', async () => {
    const res = await academicFormatterTool.run([], {
      values: {
        preset: 'journal-paper',
        pageSize: 'letter',
        marginPreset: 'standard',
        lineSpacing: '2.0',
        includeToc: false,
        includePageNumbers: true,
        docTitle: 'Москва исследование',
        docAuthor: 'Автор',
        manuscriptText: '# Abstract\nРезюме исследования.',
        exportFormat: 'pdf'
      }
    });
    expect(res.outputs[0].name).toMatch(/-formatted\.pdf$/);
    expect(res.summary).toMatch(/non-Latin characters were substituted/i);
  });

  it('audits inline citations against BibTeX entries and validates DOIs', async () => {
    const ms = 'Prior work [@smith2024] and \\citep{doe2025, unknown2026} establish baselines.';
    expect(extractInlineCitationKeys(ms)).toEqual(['doe2025', 'smith2024', 'unknown2026']);
    // E-mail addresses must not be mistaken for inline citations.
    expect(extractInlineCitationKeys('Contact jose@example.com or first.last@lab.org for details.')).toEqual([]);
    expect(extractInlineCitationKeys('See (@smith2024; @doe2025).')).toEqual(['doe2025', 'smith2024']);
    // Citations immediately after quotes, punctuation, or Pandoc's author-suppressing -@ stay valid.
    expect(extractInlineCitationKeys('As noted "@smith2024" and -@doe2025')).toEqual(['doe2025', 'smith2024']);

    const bib = [
      '@article{smith2024, author={Smith, Jane}, title={Local Systems}, journal={SecRev}, year={2024}, doi={https://doi.org/10.1000/abc.12}}',
      '@article{doe2025, author={Doe, A}, title={Metrics}, year={2025}, doi={not-a-doi}}',
      '@misc{extra2022, title={Uncited Note}, year={2022}}'
    ].join('\n\n');

    const res = auditManuscriptAndBib(ms, bib);
    expect(res.matchedKeys).toEqual(['doe2025', 'smith2024']);
    expect(res.missingInBib).toEqual(['unknown2026']);
    expect(res.uncitedInManuscript).toEqual(['extra2022']);
    expect(res.validDois).toEqual([{ key: 'smith2024', doi: '10.1000/abc.12' }]);
    expect(res.invalidDois).toEqual([{ key: 'doe2025', rawDoi: 'not-a-doi' }]);
    expect(res.missingCoreFields).toEqual([{ key: 'extra2022', missing: ['author/editor'] }]);

    const toolRes = await referenceAuditTool.run([], {
      values: { manuscriptText: ms, bibText: bib, format: 'md' }
    });
    expect(toolRes.summary).toContain('3 .bib entries');
    expect(toolRes.summary).toContain('1 missing keys');
  });

  it('detects IMRaD sections, abstract limits, heading jumps, and Figure/Table numbering gaps', async () => {
    const draft = [
      '# Abstract',
      'One two three four five six seven eight nine ten eleven.',
      '# Introduction',
      'See Table 1 and Table 3, plus Fig. 2.',
      '### Sub-claim without H2',
      '# Methods',
      'Method details.',
      '# Results',
      'Empirical measurements.',
      '# Discussion',
      'Conclusions.',
      '# References',
      'Ref.'
    ].join('\n');

    const report = analyzeResearchStructure(draft, 5);
    expect(report.abstractWordCount).toBe(11);
    expect(report.abstractWithinLimit).toBe(false);
    expect(report.presentImradSections).toHaveLength(6);
    expect(report.tableGaps).toEqual([2]);
    expect(report.figureGaps).toEqual([1]);
    expect(report.headingLevelSkips).toHaveLength(1);

    const toolOut = await researchAuditTool.run([], {
      values: { abstractLimit: '250', manuscriptText: draft, format: 'txt' }
    });
    expect(toolOut.outputs[0].name).toBe('research-structure-audit.txt');
  });

  it('supports CSL-JSON export in Citation Formatter', async () => {
    const out = await citationFormatterTool.run([], {
      values: {
        style: 'apa',
        format: 'json',
        pastedRefs: '@article{k2024, author={Kim, S}, title={Offline Tools}, journal={Rev}, year={2024}}'
      }
    });
    expect(out.outputs[0].name).toBe('references-apa.csl.json');
    const parsed = JSON.parse(await out.outputs[0].blob.text()) as Array<{ id: string }>;
    expect(parsed[0].id).toBe('k2024');
  });
});

