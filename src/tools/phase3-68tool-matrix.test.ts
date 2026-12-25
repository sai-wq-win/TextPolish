import { describe, expect, it, vi } from 'vitest';
import { pathToFileURL } from 'node:url';
import { PDFDocument } from 'pdf-lib';

vi.mock('pdfjs-dist', async () => await import('pdfjs-dist/legacy/build/pdf.mjs'));
vi.mock('pdfjs-dist/build/pdf.worker.min.mjs?url', () => ({
  default: pathToFileURL(process.cwd() + '/node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs').href
}));

import { TOOLS } from './registry';
import { ORIGIN_CATALOGUE, ORIGIN_STUDIOS } from '../ui/origin-dashboard';
import { SUPPORTED_LOCALES } from '../i18n';
import { getOptionChoiceLabel, getOptionLabel, getOptionPlaceholder } from '../i18n/tool-i18n';
import type { Tool } from './types';

function makePngFile(name = 'sample.png'): File {
  // Valid 1x1 transparent PNG bytes
  const b64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const bytes = Uint8Array.from(Buffer.from(b64, 'base64'));
  return new File([bytes], name, { type: 'image/png' });
}

async function makePdfFile(name = 'sample.pdf', pageCount = 3): Promise<File> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i++) {
    const page = doc.addPage([300, 400]);
    page.drawText(`Sample page ${i + 1}`, { x: 40, y: 340, size: 16 });
  }
  const bytes = await doc.save();
  return new File([bytes as unknown as BlobPart], name, { type: 'application/pdf' });
}

function defaultValuesFor(tool: Tool): Record<string, string | boolean> {
  const values: Record<string, string | boolean> = {};
  for (const field of tool.optionFields ?? []) {
    values[field.key] = field.defaultValue;
  }
  return values;
}

describe('Phase 3: Complete 93-Tool Registry & Catalogue Audit', () => {
  it('registers exactly 93 unique tools mapped 1-to-1 into ORIGIN_CATALOGUE across 6 studios', () => {
    expect(TOOLS).toHaveLength(93);
    const regIds = new Set(TOOLS.map(t => t.id));
    expect(regIds.size).toBe(93);

    const catReal = ORIGIN_CATALOGUE.filter(e => e.kind === 'tool');
    expect(catReal).toHaveLength(93);
    const catIds = new Set(catReal.map(e => e.toolId));
    expect(catIds.size).toBe(93);

    for (const id of regIds) {
      expect(catIds.has(id), `Missing ${id} in ORIGIN_CATALOGUE`).toBe(true);
    }

    const validStudios = new Set(ORIGIN_STUDIOS.map(s => s.id));
    for (const entry of catReal) {
      expect(validStudios.has(entry.studio), `Invalid studio for ${entry.toolId}`).toBe(true);
    }

    for (const tool of TOOLS) {
      expect(tool.name.trim().length, `${tool.id} name`).toBeGreaterThan(0);
      expect(tool.desc.trim().length, `${tool.id} desc`).toBeGreaterThan(0);
      expect(tool.icon.trim().length, `${tool.id} icon`).toBeGreaterThan(0);
      expect(typeof tool.run, `${tool.id} run`).toBe('function');
    }
  });

  // Batch 1: Documents Studio (12 tools)
  it('Batch 1 (Documents — 12 tools): executes real PDF & Markdown document workflows and rejects corrupt PDFs', { timeout: 30_000 }, async () => {
    const pdf1 = await makePdfFile('doc-a.pdf', 3);
    const pdf2 = await makePdfFile('doc-b.pdf', 2);
    const corrupt = new File(['not a real pdf'], 'broken.pdf', { type: 'application/pdf' });
    const png = makePngFile('pixel.png');
    const md = new File(['# Heading\n\nHello **world**.'], 'notes.md', { type: 'text/markdown' });
    const byId = new Map(TOOLS.map(t => [t.id, t]));

    const checks: Array<[string, File[], Record<string, string | boolean>?]> = [
      ['merge-pdfs', [pdf1, pdf2]],
      ['split-pdf', [pdf1]],
      ['rotate-delete-pages', [pdf1]],
      ['images-to-pdf', [png]],
      ['remove-pdf-metadata', [pdf1]],
      ['extract-pages', [pdf1], { pageRange: '1-2' }],
      ['reorder-pages', [pdf1], { orderRange: '3,1,2' }],
      ['pdf-to-text', [pdf1]],
      ['submission-pack', [pdf1, md]],
      ['pdf-watermark', [pdf1], { text: 'DRAFT', pageRange: '1' }],
      ['pdf-organizer', [pdf1]],
      ['md-print', [md]]
    ];
    expect(checks).toHaveLength(12);

    for (const [id, files, overrides] of checks) {
      const tool = byId.get(id)!;
      const res = await tool.run(files, { values: { ...defaultValuesFor(tool), ...overrides } });
      expect(res.summary.length, `${id} summary`).toBeGreaterThan(0);
      expect(res.outputs.length + (res.previewText.length > 0 ? 1 : 0), `${id} output/preview`).toBeGreaterThan(0);
      for (const out of res.outputs) {
        expect(out.blob.size, `${id} output ${out.name} non-empty`).toBeGreaterThan(0);
      }
    }

    // Verify corrupt PDF fails gracefully across PDF tools (never silent corruption)
    for (const id of ['merge-pdfs', 'split-pdf', 'rotate-delete-pages', 'remove-pdf-metadata', 'extract-pages', 'reorder-pages', 'pdf-watermark', 'pdf-organizer']) {
      const tool = byId.get(id)!;
      const input = id === 'merge-pdfs' ? [corrupt, pdf1] : [corrupt];
      await expect(tool.run(input, { values: defaultValuesFor(tool) }), `${id} should reject corrupt PDF`).rejects.toThrow();
    }
  });

  // Batch 2: Writing Studio (24 tools)
  it('Batch 2 (Writing — 24 tools): executes every writing/academic/LaTeX tool with real outputs', async () => {
    const byId = new Map(TOOLS.map(t => [t.id, t]));
    const txt1 = new File(['Hello world. Dr. Smith measured 3.14 grams in 2024.\n\nSecond paragraph here.'], 'draft.txt', { type: 'text/plain' });
    const txt2 = new File(['Hello world. Dr. Smith measured 3.15 grams in 2025.\n\nSecond paragraph here.'], 'draft-v2.txt', { type: 'text/plain' });
    const bib = new File(['@article{smith2024,\n  author = {Smith, Alice},\n  title = {Local Tools},\n  journal = {Software},\n  year = {2024},\n  pages = {1--10}\n}'], 'refs.bib', { type: 'text/plain' });
    const csv = new File(['Name,Score\nAda,98\nAlan,99'], 'table.csv', { type: 'text/csv' });
    const md = new File(['# Title\n\n- One\n- Two\n\n[Link](https://example.com/?a=1&b=2)'], 'doc.md', { type: 'text/markdown' });

    const checks: Array<[string, File[], Record<string, string | boolean>?]> = [
      ['count-words', [txt1]],
      ['text-diff', [txt1, txt2]],
      ['clean-text', [txt1]],
      ['limit-checker', [txt1]],
      ['readability', [txt1]],
      ['citation-formatter', [bib]],
      ['reference-sorter', [txt1]],
      ['ats-analyzer', [txt1], { jobDescription: 'TypeScript privacy browser engineer' }],
      ['resume-studio', [txt1]],
      ['cover-letter-studio', [txt1]],
      ['academic-formatter', [txt1]],
      ['reference-audit', [bib, txt1]],
      ['research-audit', [txt1]],
      ['template-studio', [txt1]],
      ['latex-table-generator', [csv]],
      ['latex-escaper', [txt1]],
      ['acronym-auditor', [new File(['We use API (Application Programming Interface). The API runs locally.'], 'ms.txt', { type: 'text/plain' })]],
      ['lorem-gen', []],
      ['credit-author-generator', [], { authorsJson: JSON.stringify([{ name: 'Ada Lovelace', roles: ['Conceptualization', 'Writing - original draft'] }]) }],
      ['author-affiliation-formatter', [new File(['Ada Lovelace (MIT)'], 'authors.txt', { type: 'text/plain' })]],
      ['double-blind-anonymizer', [new File(['We thank NSF Grant 12345 and Dr. Smith at MIT.'], 'ms.txt', { type: 'text/plain' })]],
      ['case-convert', [txt1]],
      ['md-preview', [md]],
      ['line-tools', [new File(['zeta\nalpha\nalpha\nbeta'], 'lines.txt', { type: 'text/plain' })]]
    ];
    expect(checks).toHaveLength(24);

    for (const [id, files, overrides] of checks) {
      const tool = byId.get(id)!;
      const res = await tool.run(files, { values: { ...defaultValuesFor(tool), ...overrides } });
      expect(res.summary.length, `${id} summary`).toBeGreaterThan(0);
      expect(res.previewText.length + res.outputs.length, `${id} output/preview`).toBeGreaterThan(0);
    }
  });

  // Batch 3: Data, Design & Security Studios (14 + 7 + 4 = 25 tools)
  it('Batch 3 (Data 14 + Design 7 + Security 4 = 25 tools): executes every tool and validates real outputs', async () => {
    const byId = new Map(TOOLS.map(t => [t.id, t]));
    const bib = new File(['@article{a2024,\n  author={Smith, A.},\n  title={DNA Sequencing in RNA},\n  journal={Bio},\n  year={2024},\n  pages={10-20}\n}'], 'refs.bib', { type: 'text/plain' });
    const jsonFile = new File(['{"name":"Origin","local":true}'], 'data.json', { type: 'application/json' });
    const csvFile = new File(['name,role\nAda,Engineer\nAlan,Mathematician'], 'data.csv', { type: 'text/csv' });
    const yamlFile = new File(['name: Origin\nlocal: true\n'], 'config.yaml', { type: 'text/yaml' });
    const txtFile = new File(['Contact alice@example.com or 555-123-4567.'], 'secret.txt', { type: 'text/plain' });
    const cssFile = new File(['body {  color: #111;   margin: 0px;  }'], 'style.css', { type: 'text/css' });
    const jwtSample = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkFkYSJ9.signature';

    const checks: Array<[string, File[], Record<string, string | boolean>?]> = [
      // Data (14)
      ['bibtex-cleaner', [bib]],
      ['bibliography-converter', [bib]],
      ['application-tracker', [csvFile]],
      ['json-format', [jsonFile]],
      ['csv-json', [csvFile]],
      ['yaml-json', [yamlFile]],
      ['base64-tool', [], { textInput: 'Hello Origin 🚀', direction: 'encode' }],
      ['url-parser', [], { textInput: 'https://example.com/search?a=1&b=2' }],
      ['regex-lab', [], { pattern: '\\d+', textInput: 'abc 123 def 456' }],
      ['jwt-decode', [], { textInput: jwtSample }],
      ['time-epoch', [], { textInput: '0' }],
      ['duplicate-citation-finder', [bib]],
      ['title-case-brace-fixer', [bib]],
      ['page-range-fixer', [bib]],
      // Design (7)
      ['color-studio', [], { foreground: '#1d211c', background: '#f7f7f2' }],
      ['gradient-lab', []],
      ['qr-studio', [], { textInput: 'https://sai-wq-win.github.io/TextPolish/' }],
      ['shadow-lab', []],
      ['type-scale', []],
      ['unit-calc', [], { value: '16' }],
      ['code-minify', [cssFile]],
      // Security (4)
      ['redact-helper', [txtFile]],
      ['pass-forge', []],
      ['hash-gen', [txtFile]],
      ['uuid-gen', []]
    ];
    expect(checks).toHaveLength(25);

    for (const [id, files, overrides] of checks) {
      const tool = byId.get(id)!;
      if (id === 'regex-lab') {
        // Security invariant (PR #32): regex-lab MUST fail closed without a Web Worker in Node.
        await expect(tool.run(files, { values: { ...defaultValuesFor(tool), ...overrides } })).rejects.toThrow(/Worker/i);
        continue;
      }
      const res = await tool.run(files, { values: { ...defaultValuesFor(tool), ...overrides } });
      expect(res.summary.length, `${id} summary`).toBeGreaterThan(0);
      expect(res.previewText.length + res.outputs.length + (res.copyableItems?.length ?? 0), `${id} output/preview`).toBeGreaterThan(0);
    }

    // Verify JWT decoder never claims signature verification
    const jwtRes = await byId.get('jwt-decode')!.run([], { values: { ...defaultValuesFor(byId.get('jwt-decode')!), textInput: jwtSample } });
    expect(jwtRes.previewText.toLowerCase()).toMatch(/not signature verification|not verified|unverified/);

    // Verify redactor masks email address
    const redRes = await byId.get('redact-helper')!.run([txtFile], { values: defaultValuesFor(byId.get('redact-helper')!) });
    expect(redRes.previewText).not.toContain('alice@example.com');
  });

  it('contract: every registered tool accepts[] entry is "*" or lowercase dot-prefixed extension', () => {
    for (const tool of TOOLS) {
      for (const entry of tool.accepts) {
        expect(
          entry === '*' || /^\.[a-z0-9]+$/.test(entry),
          `${tool.id} has invalid accepts entry "${entry}"`
        ).toBe(true);
      }
    }
  });

  it('contract: option labels/placeholders/choices resolve via tool-i18n across all 6 non-English locales', () => {
    const nonEn = SUPPORTED_LOCALES.filter(l => l.code !== 'en');
    for (const tool of TOOLS) {
      for (const field of tool.optionFields ?? []) {
        for (const loc of nonEn) {
          const label = getOptionLabel(field.key, field.label, loc.code, tool.id);
          expect(label.trim().length, `${tool.id}.${field.key} label in ${loc.code}`).toBeGreaterThan(0);
          expect(label, `${tool.id}.${field.key} leaked raw key in ${loc.code}`).not.toMatch(/^opt\./);
          if ('placeholder' in field && field.placeholder) {
            const ph = getOptionPlaceholder(field.key, field.placeholder, loc.code, tool.id);
            expect(ph, `${tool.id}.${field.key} placeholder in ${loc.code}`).not.toMatch(/^opt\./);
          }
          if (field.type === 'select') {
            for (const c of field.choices) {
              const cl = getOptionChoiceLabel(field.key, c.value, c.label, loc.code, tool.id);
              expect(cl.trim().length, `${tool.id}.${field.key}.${c.value} in ${loc.code}`).toBeGreaterThan(0);
              expect(cl, `${tool.id}.${field.key}.${c.value} leaked raw key in ${loc.code}`).not.toMatch(/^opt\./);
            }
          }
        }
      }
    }
  });
});
