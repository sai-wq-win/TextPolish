import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { BUILTIN_TEMPLATES } from './builtin';
import {
  TEMPLATE_SCHEMA_VERSION,
  compileTemplateMarkdown,
  exportCompiledTemplate,
  validateDocumentTemplate
} from './schema';
import { templateStudioTool } from '../tools/template-studio';

describe('Chunk 5 Reusable Structured Template Engine', () => {
  it('validates schema semver, attribution, and rejects unsafe prototype keys', () => {
    for (const tpl of BUILTIN_TEMPLATES) {
      expect(() => validateDocumentTemplate(tpl)).not.toThrow();
    }

    const polluted = JSON.parse('{"schemaVersion":"1.0.0","id":"bad-tpl","version":"1.0.0","title":"Bad","summary":"Desc","category":"academic","attribution":{"author":"A","license":"MIT"},"fields":[{"key":"title","label":"T","defaultValue":"X"}],"bodyTemplate":"# {{title}}","constructor":{"prototype":{"polluted":true}}}');
    expect(() => validateDocumentTemplate(polluted)).toThrow(/prototype/i);

    expect(() =>
      validateDocumentTemplate({
        schemaVersion: 'bad',
        id: 'ok-id',
        version: '1.0.0',
        title: 'Test',
        summary: 'Summary',
        category: 'academic',
        attribution: { author: 'A', license: 'MIT' },
        fields: [{ key: 'title', label: 'T', defaultValue: 'V' }],
        bodyTemplate: '# {{title}}'
      })
    ).toThrow(/schemaVersion/i);
  });

  it('prevents nested token re-evaluation and compiles clean exports across PDF/DOCX/MD/JSON', async () => {
    const imrad = BUILTIN_TEMPLATES[0];
    const compiled = compileTemplateMarkdown(imrad, {
      title: 'Literal {{summary}} Stay Untouched',
      author: 'Dr. Rivera'
    });
    expect(compiled).toContain('# Literal {{summary}} Stay Untouched');

    const pdfExp = await exportCompiledTemplate(imrad, compiled, 'pdf');
    expect(pdfExp.fileName).toMatch(/\.pdf$/);
    expect(pdfExp.warnings).toBeUndefined();
    const pdfDoc = await PDFDocument.load(await pdfExp.blob.arrayBuffer());
    expect(pdfDoc.getPageCount()).toBeGreaterThanOrEqual(1);

    const cjkPdf = await exportCompiledTemplate(imrad, '# 中文标题\n\n正文内容。', 'pdf');
    expect(cjkPdf.warnings?.join(' ')).toMatch(/non-Latin characters were substituted/i);

    const docxExp = await exportCompiledTemplate(imrad, compiled, 'docx');
    expect(docxExp.fileName).toMatch(/\.docx$/);
    expect(docxExp.blob.size).toBeGreaterThan(500);

    const jsonExp = await exportCompiledTemplate(imrad, compiled, 'json');
    expect(jsonExp.fileName).toMatch(/\.template\.json$/);
    const reparsed = validateDocumentTemplate(JSON.parse(await jsonExp.blob.text()));
    expect(reparsed.id).toBe(imrad.id);
  });

  it('imports custom community template blueprints locally, persists, and compiles overrides safely', async () => {
    const customBlueprint = {
      schemaVersion: TEMPLATE_SCHEMA_VERSION,
      id: 'lab-reading-notes',
      version: '1.0.0',
      title: 'Lab Reading Seminar Notes',
      summary: 'Weekly paper discussion summary.',
      category: 'academic',
      audiences: ['researchers', 'scholars'],
      attribution: { author: 'Community Contributor', license: 'CC-BY-4.0' },
      fields: [
        { key: 'title', label: 'Paper Title', defaultValue: 'Paper Notes' },
        { key: 'author', label: 'Presenter', defaultValue: 'Student' },
        { key: 'summary', label: 'Takeaway', defaultValue: 'Main theorem holds.' }
      ],
      bodyTemplate: '# {{title}}\nPresenter: {{author}}\n## Summary\n{{summary}}'
    };

    const importedRes = await templateStudioTool.run([], {
      values: {
        action: 'import-blueprint',
        customJson: JSON.stringify(customBlueprint)
      }
    });
    expect(importedRes.summary).toContain('Lab Reading Seminar Notes');
    expect(importedRes.outputs[0].name).toBe('lab-reading-notes-v1.0.0.template.json');

    const rendered = await templateStudioTool.run([], {
      values: {
        action: 'render',
        templateId: 'latest-custom',
        docTitle: 'Seminar <script>alert(1)</script>',
        exportFormat: 'md'
      }
    });
    expect(rendered.outputs[0].name).toBe('lab-reading-notes-v1.0.0.md');
    expect(rendered.previewHtml).not.toContain('<script>');
    expect(rendered.previewHtml).toContain('&lt;script&gt;');
  });
});
