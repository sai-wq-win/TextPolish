import { afterEach, describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { templateStudioTool } from './template-studio';
import { readCustomTemplates, saveCustomTemplates } from '../templates/schema';
import { BUILTIN_TEMPLATES } from '../templates/builtin';

const validBlueprint = {
  schemaVersion: '1.0.0',
  id: 'test-template',
  version: '1.0.0',
  title: 'Test Blueprint',
  summary: 'A test template for regression coverage.',
  category: 'analysis' as const,
  audiences: ['analysts'],
  attribution: { author: 'Tester', license: 'MIT' },
  fields: [
    { key: 'title', label: 'Title', defaultValue: 'Default Title' },
    { key: 'primaryBody', label: 'Body', defaultValue: '- Default body item', multiline: true }
  ],
  bodyTemplate: '# {{title}}\n\n---\n\n## Findings\n\n{{primaryBody}}'
};

describe('template-studio tool run()', () => {
  afterEach(() => {
    saveCustomTemplates([]);
  });

  it('renders the default imrad-manuscript template to PDF', async () => {
    const res = await templateStudioTool.run([], {
      values: {
        action: 'render',
        templateId: 'imrad-manuscript',
        exportFormat: 'pdf'
      }
    });
    expect(res.outputs).toHaveLength(1);
    expect(res.outputs[0].name).toBe('imrad-manuscript-v1.1.0.pdf');
    const pdf = await PDFDocument.load(await res.outputs[0].blob.arrayBuffer());
    expect(pdf.getPageCount()).toBeGreaterThanOrEqual(1);
    expect(res.summary).toContain('IMRaD Research Paper Blueprint');
  });

  it('renders a template to Markdown with token substitution', async () => {
    const res = await templateStudioTool.run([], {
      values: {
        action: 'render',
        templateId: 'imrad-manuscript',
        docTitle: 'Custom Thesis Title',
        exportFormat: 'md'
      }
    });
    expect(res.outputs[0].name).toBe('imrad-manuscript-v1.1.0.md');
    const md = await res.outputs[0].blob.text();
    expect(md).toContain('Custom Thesis Title');
  });

  it('renders a template to DOCX with token substitution', async () => {
    const res = await templateStudioTool.run([], {
      values: {
        action: 'render',
        templateId: 'imrad-manuscript',
        docTitle: 'DOCX Test',
        exportFormat: 'docx'
      }
    });
    expect(res.outputs[0].name).toBe('imrad-manuscript-v1.1.0.docx');
    const docxText = await res.outputs[0].blob.text();
    expect(docxText.length).toBeGreaterThan(100);
  });

  it('imports a valid custom blueprint and returns it as JSON', async () => {
    const res = await templateStudioTool.run([], {
      values: {
        action: 'import-blueprint',
        customJson: JSON.stringify(validBlueprint),
        exportFormat: 'json'
      }
    });
    expect(res.outputs[0].name).toBe('test-template-v1.0.0.template.json');
    const json = JSON.parse(await res.outputs[0].blob.text());
    expect(json.id).toBe('test-template');
    expect(json.title).toBe('Test Blueprint');
    const saved = readCustomTemplates();
    expect(saved).toHaveLength(1);
    expect(saved[0].id).toBe('test-template');
  });

  it('rejects invalid template JSON', async () => {
    await expect(
      templateStudioTool.run([], {
        values: {
          action: 'import-blueprint',
          customJson: 'not valid json',
          exportFormat: 'json'
        }
      })
    ).rejects.toThrow();
  });

  it('rejects blueprint missing required fields', async () => {
    await expect(
      templateStudioTool.run([], {
        values: {
          action: 'import-blueprint',
          customJson: JSON.stringify({ id: 'bad', version: '1.0.0' }),
          exportFormat: 'json'
        }
      })
    ).rejects.toThrow();
  });

  it('clears imported custom templates', async () => {
    saveCustomTemplates([validBlueprint as any]);
    expect(readCustomTemplates()).toHaveLength(1);

    const res = await templateStudioTool.run([], {
      values: { action: 'clear-custom', exportFormat: 'pdf' }
    });
    expect(res.summary).toContain('Cleared');
    expect(readCustomTemplates()).toHaveLength(0);
  });

  it('applies field overrides when rendering', async () => {
    const res = await templateStudioTool.run([], {
      values: {
        action: 'render',
        templateId: 'imrad-manuscript',
        docTitle: 'Overridden Title',
        authorName: 'Override Author',
        summaryField: 'Overridden summary.',
        primaryBody: '- Overridden body item.',
        exportFormat: 'md'
      }
    });
    const md = await res.outputs[0].blob.text();
    expect(md).toContain('Overridden Title');
    expect(md).toContain('Override Author');
    expect(md).toContain('Overridden summary.');
    expect(md).toContain('Overridden body item.');
  });

  it('falls back to the first builtin template when an unknown templateId is given', async () => {
    const res = await templateStudioTool.run([], {
      values: {
        action: 'render',
        templateId: 'does-not-exist',
        exportFormat: 'md'
      }
    });
    expect(res.outputs[0].name).toBe(`${BUILTIN_TEMPLATES[0].id}-v${BUILTIN_TEMPLATES[0].version}.md`);
  });

  it('uses latest-custom when no custom template is imported', async () => {
    await expect(
      templateStudioTool.run([], {
        values: { action: 'render', templateId: 'latest-custom', exportFormat: 'md' }
      })
    ).rejects.toThrow(/No custom template imported/);
  });
});

