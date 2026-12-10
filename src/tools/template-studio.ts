import { BUILTIN_TEMPLATES } from '../templates/builtin';
import {
  compileTemplateMarkdown,
  exportCompiledTemplate,
  parseCompiledMarkdownBlocks,
  readCustomTemplates,
  saveCustomTemplates,
  validateDocumentTemplate,
  type DocumentTemplate
} from '../templates/schema';
import type { Tool } from '../tools/types';
import { escapeHtml, readTextBlob } from '../utils/format';
import { FieldValidationError, throwIfAborted } from '../utils/pdf-utils';

export function getAllAvailableTemplates(): DocumentTemplate[] {
  const custom = readCustomTemplates();
  const byId = new Map<string, DocumentTemplate>();
  for (const tpl of BUILTIN_TEMPLATES) byId.set(tpl.id, tpl);
  for (const tpl of custom) byId.set(tpl.id, tpl);
  return Array.from(byId.values());
}

export const templateStudioTool: Tool = {
  id: 'template-studio',
  name: 'Template studio',
  accepts: ['.json', '.txt', '.md'],
  needs: 1,
  maxFiles: 1,
  allowEmptyFiles: true,
  desc: 'Generate academic, career, analysis & business docs from versioned blueprints',
  icon: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  optionFields: [
    {
      type: 'select',
      key: 'action',
      label: 'Template action',
      defaultValue: 'render',
      choices: [
        { value: 'render', label: 'Compile template & export document' },
        { value: 'import-blueprint', label: 'Import custom .json template blueprint locally' },
        { value: 'clear-custom', label: 'Clear imported custom templates' }
      ]
    },
    {
      type: 'select',
      key: 'templateId',
      label: 'Template blueprint',
      defaultValue: 'imrad-manuscript',
      choices: [
        ...BUILTIN_TEMPLATES.map(t => ({
          value: t.id,
          label: `${t.title} (v${t.version} · ${t.category})`
        })),
        { value: 'latest-custom', label: 'Latest imported custom template' }
      ]
    },
    {
      type: 'text',
      key: 'docTitle',
      label: 'Title override (leave blank for blueprint default)',
      defaultValue: '',
      placeholder: 'Leave blank to use template default'
    },
    {
      type: 'text',
      key: 'authorName',
      label: 'Author / Attribution override',
      defaultValue: '',
      placeholder: 'Leave blank for template default'
    },
    {
      type: 'textarea',
      key: 'summaryField',
      label: 'Summary / Abstract override',
      defaultValue: '',
      placeholder: 'Optional opening summary paragraph'
    },
    {
      type: 'textarea',
      key: 'primaryBody',
      label: 'Primary section override (or blueprint sections)',
      defaultValue: '',
      placeholder: 'Optional section lines (- for bullets)'
    },
    {
      type: 'textarea',
      key: 'customJson',
      label: 'Custom blueprint JSON (used when importing without a .json file)',
      defaultValue: '',
      placeholder: '{"schemaVersion":"1.0.0","id":"lab-note","version":"1.0.0",...}'
    },
    {
      type: 'select',
      key: 'exportFormat',
      label: 'Output format',
      defaultValue: 'pdf',
      choices: [
        { value: 'pdf', label: 'PDF document (.pdf)' },
        { value: 'docx', label: 'Word document (.docx)' },
        { value: 'md', label: 'Markdown (.md)' },
        { value: 'json', label: 'Shareable blueprint (.template.json)' }
      ]
    }
  ],

  async run(files, options) {
    throwIfAborted(options.signal);
    const action = String(options.values.action ?? 'render');

    if (action === 'clear-custom') {
      saveCustomTemplates([]);
      return {
        summary: 'Cleared imported custom templates from local storage.',
        previewText: 'All imported custom templates were removed. Built-in templates remain available.',
        previewHtml: '<p class="studio-disclaimer">Cleared custom templates from local storage.</p>',
        outputs: []
      };
    }

    if (action === 'import-blueprint') {
      let rawJson = String(options.values.customJson ?? '').trim();
      if (files.length > 0 && !rawJson) {
        rawJson = await readTextBlob(files[0], options.signal);
        throwIfAborted(options.signal);
      }
      if (!rawJson) {
        throw new FieldValidationError(
          'customJson',
          'Select a .json blueprint file or paste valid blueprint JSON above.'
        );
      }

      let validated: DocumentTemplate;
      try {
        validated = validateDocumentTemplate(JSON.parse(rawJson));
      } catch (err) {
        throw new FieldValidationError(
          'customJson',
          err instanceof Error ? err.message : 'Invalid template JSON.'
        );
      }

      const existing = readCustomTemplates().filter(t => t.id !== validated.id);
      existing.unshift(validated);
      throwIfAborted(options.signal);
      saveCustomTemplates(existing);

      const compiled = compileTemplateMarkdown(validated, {});
      const previewHtml = `
        <div class="studio-preview">
          <p class="studio-disclaimer">Saved custom template "${escapeHtml(validated.title)}" (v${escapeHtml(validated.version)} · License: ${escapeHtml(validated.attribution.license)} · Author: ${escapeHtml(validated.attribution.author)}).</p>
          <div class="studio-sheet">${parseCompiledMarkdownBlocks(compiled).htmlBody}</div>
        </div>
      `;

      return {
        summary: `Imported "${validated.title}" (v${validated.version}) locally.`,
        previewText: compiled,
        previewHtml,
        outputs: [
          {
            name: `${validated.id}-v${validated.version}.template.json`,
            blob: new Blob([JSON.stringify(validated, null, 2)], {
              type: 'application/json;charset=utf-8'
            })
          }
        ]
      };
    }

    const templateChoice = String(options.values.templateId ?? 'imrad-manuscript');
    const customList = readCustomTemplates();
    let template: DocumentTemplate | undefined;

    if (files.length > 0 && files[0].name.toLowerCase().endsWith('.json')) {
      try {
        template = validateDocumentTemplate(JSON.parse(await readTextBlob(files[0], options.signal)));
        throwIfAborted(options.signal);
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') throw err;
        throw new FieldValidationError(
          'templateId',
          err instanceof Error ? err.message : 'Invalid uploaded template JSON.'
        );
      }
    } else if (templateChoice === 'latest-custom') {
      template = customList[0];
      if (!template) {
        throw new FieldValidationError(
          'templateId',
          'No custom template imported yet. Switch action to "Import custom .json template blueprint" first.'
        );
      }
    } else {
      template =
        customList.find(t => t.id === templateChoice) ??
        BUILTIN_TEMPLATES.find(t => t.id === templateChoice) ??
        BUILTIN_TEMPLATES[0];
    }

    const overrides: Record<string, string> = {};
    const titleOv = String(options.values.docTitle ?? '').trim();
    const authorOv = String(options.values.authorName ?? '').trim();
    const summaryOv = String(options.values.summaryField ?? '').trim();
    const primaryOv = String(options.values.primaryBody ?? '').trim();

    if (titleOv) overrides.title = titleOv;
    if (authorOv) overrides.author = authorOv;
    if (summaryOv) overrides.summary = summaryOv;
    if (primaryOv) overrides.primaryBody = primaryOv;

    if (files.length > 0 && !files[0].name.toLowerCase().endsWith('.json') && !primaryOv) {
      overrides.primaryBody = (await readTextBlob(files[0], options.signal)).slice(0, 6000);
      throwIfAborted(options.signal);
    }

    const compiledMd = compileTemplateMarkdown(template, overrides);
    const fmtRaw = String(options.values.exportFormat ?? 'pdf');
    const exportFormat =
      fmtRaw === 'docx' || fmtRaw === 'md' || fmtRaw === 'json' ? fmtRaw : 'pdf';

    const exported = await exportCompiledTemplate(
      template,
      compiledMd,
      exportFormat,
      options.onProgress
    );
    throwIfAborted(options.signal);

    const parsedBlocks = parseCompiledMarkdownBlocks(compiledMd);
    const previewHtml = `
      <div class="studio-preview">
        <p class="studio-disclaimer"><strong>${escapeHtml(template.title)}</strong> · v${escapeHtml(template.version)} · Schema ${escapeHtml(template.schemaVersion)} · License: ${escapeHtml(template.attribution.license)} · By ${escapeHtml(template.attribution.author)}</p>
        <div class="studio-sheet">${parsedBlocks.htmlBody}</div>
      </div>
    `;

    return {
      summary: `Compiled "${template.title}" (v${template.version}) to ${exportFormat.toUpperCase()}.${exported.warnings?.length ? ` ${exported.warnings.join(' ')}` : ''}`,
      previewText: compiledMd,
      previewHtml,
      outputs: [{ name: exported.fileName, blob: exported.blob }]
    };
  }
};
