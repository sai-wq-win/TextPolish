import { copyPagesSafely, FieldValidationError, loadPdfLib, loadPdfSafely, parsePageRange } from '../utils/pdf-utils';
import type { Tool } from './types';

export const reorderPagesTool: Tool = {
  id: 'reorder-pages',
  name: 'Reorder pages',
  accepts: ['.pdf'],
  needs: 1,
  maxFiles: 1,
  desc: 'Rearrange pages using a list like 3,1,2,4-6',
  icon: '<path d="m3 16 4 4 4-4"/><path d="M7 20V4"/><path d="m21 8-4-4-4 4"/><path d="M17 4v16"/>',
  optionFields: [
    {
      type: 'text',
      key: 'orderRange',
      label: 'New page order (e.g. 3, 1, 2, 4-6)',
      defaultValue: '1',
      placeholder: '3, 1, 2, 4-6'
    },
    {
      type: 'checkbox',
      key: 'allowSubset',
      label: 'Keep only listed pages (allow omitting pages)',
      defaultValue: false
    }
  ],

  async run(files, options) {
    const file = files[0];
    const src = await loadPdfSafely(file, options.onProgress);
    const totalPages = src.getPageCount();
    if (totalPages === 0) {
      throw new Error(`"${file.name}" contains 0 pages.`);
    }

    const orderInput = String(options.values.orderRange ?? '');
    const allowSubset = Boolean(options.values.allowSubset);
    const indices = parsePageRange(orderInput, totalPages, { fieldKey: 'orderRange' });

    if (!allowSubset) {
      const seen = new Set<number>();
      const duplicates = new Set<number>();
      for (const idx of indices) {
        if (seen.has(idx)) duplicates.add(idx + 1);
        seen.add(idx);
      }

      if (duplicates.size > 0) {
        throw new FieldValidationError(
          'orderRange',
          `Duplicate page number(s): ${Array.from(duplicates).join(', ')}. Each page must appear once (or enable "Keep only listed pages").`
        );
      }

      const missing: number[] = [];
      for (let i = 0; i < totalPages; i++) {
        if (!seen.has(i)) missing.push(i + 1);
      }

      if (missing.length > 0) {
        const sample = missing.slice(0, 6).join(', ') + (missing.length > 6 ? '…' : '');
        throw new FieldValidationError(
          'orderRange',
          `Missing page(s): ${sample}. List all ${totalPages} pages or enable "Keep only listed pages".`
        );
      }
    }

    options.onProgress?.(`Reordering ${indices.length} page${indices.length === 1 ? '' : 's'}…`);
    const { PDFDocument } = await loadPdfLib(options.onProgress);
    const out = await PDFDocument.create();
    const copied = await copyPagesSafely(out, src, indices, file.name);
    copied.forEach(page => out.addPage(page));

    const outBytes = await out.save();
    const baseName = file.name.replace(/\.pdf$/i, '');

    return {
      summary: `Reordered "${file.name}" into ${indices.length} page${indices.length === 1 ? '' : 's'}.`,
      previewText: [
        `Source:    ${file.name} (${totalPages} pages)`,
        `New order: ${indices.map(i => i + 1).join(', ')}`,
        `Output:    ${baseName}-reordered.pdf`
      ].join('\n'),
      outputs: [
        {
          name: `${baseName}-reordered.pdf`,
          blob: new Blob([outBytes.slice().buffer], { type: 'application/pdf' })
        }
      ]
    };
  }
};
