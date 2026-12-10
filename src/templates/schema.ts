import { normalizeAudienceId, type ToolAudience } from '../tools/metadata';
import { createStructuredDocxBlob, type StructuredDocBlock } from '../utils/docx-writer';
import { renderStructuredPdf, type PdfBlock } from '../utils/document-pdf';
import { escapeHtml } from '../utils/format';

export const TEMPLATE_SCHEMA_VERSION = '1.0.0';
export const CUSTOM_TEMPLATES_STORAGE_KEY = 'textpolish-custom-templates';

export type TemplateCategory = 'academic' | 'career' | 'research' | 'analysis' | 'business';

export interface TemplateFieldDef {
  key: string;
  label: string;
  defaultValue: string;
  multiline?: boolean;
  required?: boolean;
}

export interface TemplateAttribution {
  author: string;
  license: string;
  sourceUrl?: string;
}

export interface DocumentTemplate {
  schemaVersion: string;
  id: string;
  version: string;
  title: string;
  summary: string;
  category: TemplateCategory;
  audiences: ToolAudience[];
  attribution: TemplateAttribution;
  fields: TemplateFieldDef[];
  bodyTemplate: string;
}

const SEMVER_RE = /^\d+\.\d+\.\d+$/;
const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,60}$/;
const FIELD_KEY_RE = /^[a-zA-Z][a-zA-Z0-9_]{0,40}$/;
const ALLOWED_CATEGORIES: TemplateCategory[] = ['academic', 'career', 'research', 'analysis', 'business'];

export function validateDocumentTemplate(raw: unknown): DocumentTemplate {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Template blueprint must be a JSON object.');
  }
  const obj = raw as Record<string, unknown>;

  if (
    Object.prototype.hasOwnProperty.call(obj, '__proto__') ||
    Object.prototype.hasOwnProperty.call(obj, 'constructor') ||
    Object.prototype.hasOwnProperty.call(obj, 'prototype')
  ) {
    throw new Error('Rejected unsafe prototype keys in template JSON.');
  }

  const schemaVersion = String(obj.schemaVersion ?? TEMPLATE_SCHEMA_VERSION).trim();
  const id = String(obj.id ?? '').trim();
  const version = String(obj.version ?? '').trim();
  const title = String(obj.title ?? '').trim();
  const summary = String(obj.summary ?? '').trim();
  const category = String(obj.category ?? 'academic').trim() as TemplateCategory;
  const bodyTemplate = String(obj.bodyTemplate ?? '');

  if (!SEMVER_RE.test(schemaVersion)) throw new Error('Invalid schemaVersion (expected X.Y.Z).');
  if (!SLUG_RE.test(id)) throw new Error('Invalid template id (lowercase alphanumeric and hyphens only).');
  if (!SEMVER_RE.test(version)) throw new Error('Invalid template version (expected X.Y.Z).');
  if (!title || title.length > 140) throw new Error('Template title must be 1–140 characters.');
  if (!summary || summary.length > 400) throw new Error('Template summary must be 1–400 characters.');
  if (!ALLOWED_CATEGORIES.includes(category)) throw new Error(`Unsupported category "${category}".`);
  if (!bodyTemplate.trim() || bodyTemplate.length > 50_000) {
    throw new Error('Template bodyTemplate must be 1–50,000 characters.');
  }

  const rawAttr = obj.attribution;
  if (!rawAttr || typeof rawAttr !== 'object' || Array.isArray(rawAttr)) {
    throw new Error('Template attribution block is required.');
  }
  const attrObj = rawAttr as Record<string, unknown>;
  const author = String(attrObj.author ?? '').trim();
  const license = String(attrObj.license ?? '').trim();
  if (!author || !license) {
    throw new Error('Template attribution requires both author and license.');
  }
  const sourceUrl =
    typeof attrObj.sourceUrl === 'string' && /^https?:\/\//i.test(attrObj.sourceUrl)
      ? attrObj.sourceUrl
      : undefined;

  if (!Array.isArray(obj.fields) || obj.fields.length === 0 || obj.fields.length > 20) {
    throw new Error('Template must define 1–20 schema fields.');
  }
  const fields: TemplateFieldDef[] = obj.fields.map(item => {
    if (!item || typeof item !== 'object') throw new Error('Invalid field definition.');
    const f = item as Record<string, unknown>;
    const key = String(f.key ?? '').trim();
    const label = String(f.label ?? key).trim();
    if (!FIELD_KEY_RE.test(key)) throw new Error(`Invalid field key "${key}".`);
    return {
      key,
      label: label.slice(0, 80),
      defaultValue: String(f.defaultValue ?? '').slice(0, 8000),
      multiline: Boolean(f.multiline),
      required: Boolean(f.required)
    };
  });

  const audiences = Array.isArray(obj.audiences)
    ? Array.from(
        new Set(
          obj.audiences
            .map(a => (typeof a === 'string' ? normalizeAudienceId(a) : null))
            .filter((a): a is ToolAudience => a !== null)
        )
      )
    : ['students' as ToolAudience];

  return {
    schemaVersion,
    id,
    version,
    title,
    summary,
    category,
    audiences: audiences.length > 0 ? audiences : ['students'],
    attribution: { author, license, ...(sourceUrl ? { sourceUrl } : {}) },
    fields,
    bodyTemplate
  };
}

export function compileTemplateMarkdown(
  template: DocumentTemplate,
  overrides: Record<string, string>
): string {
  const valueMap = new Map<string, string>();
  for (const field of template.fields) {
    const val = overrides[field.key] !== undefined ? overrides[field.key] : field.defaultValue;
    valueMap.set(field.key, val.trim() || field.defaultValue);
  }

  // Single-pass token replacement prevents substituted text from re-expanding template tokens.
  return template.bodyTemplate.replace(/\{\{([a-zA-Z][a-zA-Z0-9_]{0,40})\}\}/g, (_m, key: string) => {
    return valueMap.get(key) ?? '';
  });
}

export function parseCompiledMarkdownBlocks(compiled: string): {
  pdfBlocks: PdfBlock[];
  docxBlocks: StructuredDocBlock[];
  htmlBody: string;
} {
  const pdfBlocks: PdfBlock[] = [];
  const docxBlocks: StructuredDocBlock[] = [];
  const htmlParts: string[] = [];

  for (const rawLine of compiled.replace(/\r\n?/g, '\n').split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line.startsWith('# ')) {
      const text = line.slice(2).trim();
      pdfBlocks.push({ kind: 'title', text });
      docxBlocks.push({ kind: 'title', text });
      htmlParts.push(`<h3>${escapeHtml(text)}</h3>`);
    } else if (line.startsWith('## ')) {
      const text = line.slice(3).trim();
      pdfBlocks.push({ kind: 'heading', text });
      docxBlocks.push({ kind: 'heading', text });
      htmlParts.push(`<h4>${escapeHtml(text)}</h4>`);
    } else if (line.startsWith('### ')) {
      const text = line.slice(4).trim();
      pdfBlocks.push({ kind: 'subheading', text });
      docxBlocks.push({ kind: 'subheading', text });
      htmlParts.push(`<p class="cv-role">${escapeHtml(text)}</p>`);
    } else if (/^[-*\u2022]\s+/.test(line)) {
      const text = line.replace(/^[-*\u2022]\s+/, '').trim();
      pdfBlocks.push({ kind: 'bullet', text });
      docxBlocks.push({ kind: 'bullet', text });
      htmlParts.push(`<p>• ${escapeHtml(text)}</p>`);
    } else if (line === '---') {
      pdfBlocks.push({ kind: 'divider' });
    } else {
      pdfBlocks.push({ kind: 'paragraph', text: line });
      docxBlocks.push({ kind: 'paragraph', text: line });
      htmlParts.push(`<p>${escapeHtml(line)}</p>`);
    }
  }

  return { pdfBlocks, docxBlocks, htmlBody: htmlParts.join('\n') };
}

export async function exportCompiledTemplate(
  template: DocumentTemplate,
  compiledMarkdown: string,
  format: 'pdf' | 'docx' | 'md' | 'json',
  onProgress?: (msg: string) => void
): Promise<{ fileName: string; blob: Blob; warnings?: string[] }> {
  const stem = `${template.id}-v${template.version}`;
  if (format === 'json') {
    return {
      fileName: `${stem}.template.json`,
      blob: new Blob([JSON.stringify(template, null, 2)], { type: 'application/json;charset=utf-8' })
    };
  }
  if (format === 'md') {
    return {
      fileName: `${stem}.md`,
      blob: new Blob([compiledMarkdown], { type: 'text/markdown;charset=utf-8' })
    };
  }

  const parsed = parseCompiledMarkdownBlocks(compiledMarkdown);
  if (format === 'docx') {
    const blob = await createStructuredDocxBlob({ blocks: parsed.docxBlocks });
    return { fileName: `${stem}.docx`, blob };
  }

  const pdf = await renderStructuredPdf(parsed.pdfBlocks, {
    fontFamily: template.category === 'academic' || template.category === 'research' ? 'serif' : 'sans',
    showPageNumbers: true,
    footerText: `${template.title} · v${template.version}`,
    onProgress
  });
  return {
    fileName: `${stem}.pdf`,
    blob: new Blob([pdf.bytes.slice().buffer], { type: 'application/pdf' }),
    warnings: pdf.hadUnsupportedUnicode
      ? ['Some non-Latin characters were substituted for WinAnsi PDF fonts; export DOCX or MD for full Unicode preservation.']
      : undefined
  };
}

let memoryCustomTemplates: DocumentTemplate[] = [];

export function readCustomTemplates(): DocumentTemplate[] {
  try {
    if (typeof localStorage === 'undefined' || typeof localStorage.getItem !== 'function') {
      return [...memoryCustomTemplates];
    }
    const raw = localStorage.getItem(CUSTOM_TEMPLATES_STORAGE_KEY);
    if (!raw) return [...memoryCustomTemplates];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const valid: DocumentTemplate[] = [];
    for (const item of parsed.slice(0, 25)) {
      try {
        valid.push(validateDocumentTemplate(item));
      } catch {
        // Skip invalid entries cleanly
      }
    }
    return valid;
  } catch {
    return [...memoryCustomTemplates];
  }
}

export function saveCustomTemplates(templates: DocumentTemplate[]): void {
  memoryCustomTemplates = templates.slice(0, 25);
  try {
    if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
      localStorage.setItem(CUSTOM_TEMPLATES_STORAGE_KEY, JSON.stringify(memoryCustomTemplates));
    }
  } catch {
    // Keep session memory fallback when storage access is restricted
  }
}
