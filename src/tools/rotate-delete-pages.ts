import {
  copyPagesSafely,
  FieldValidationError,
  loadPdfLib,
  loadPdfSafely,
  parsePageRange,
  yieldToUI
} from '../utils/pdf-utils';
import type { Tool } from './types';

export const rotateDeletePagesTool: Tool = {
  id: 'rotate-delete-pages',
  name: 'Rotate & delete pages',
  accepts: ['.pdf'],
  needs: 1,
  maxFiles: 1,
  desc: 'Rotate pages or remove a page range',
  icon: '<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/>',
  optionFields: [
    {
      type: 'select',
      key: 'rotation',
      label: 'Rotate all pages',
      defaultValue: '90',
      choices: [
        { value: '0', label: 'No rotation (0°)' },
        { value: '90', label: 'Rotate 90° clockwise' },
        { value: '180', label: 'Rotate 180°' },
        { value: '270', label: 'Rotate 270° clockwise' }
      ]
    },
    {
      type: 'text',
      key: 'deleteRange',
      label: 'Delete pages (optional, e.g. 2, 4-5)',
      defaultValue: '',
      placeholder: 'Leave blank to keep all pages'
    }
  ],

  async run(files, options) {
    const file = files[0];
    const src = await loadPdfSafely(file, options.onProgress);
    const { PDFDocument, degrees } = await loadPdfLib(options.onProgress);

    const totalPages = src.getPageCount();
    if (totalPages === 0) {
      throw new Error(`"${file.name}" contains 0 pages.`);
    }
    const rotation = Number(options.values.rotation ?? 0) || 0;
    const deleteInput = String(options.values.deleteRange ?? '');

    const toDelete = new Set(
      parsePageRange(deleteInput, totalPages, { allowEmpty: true, fieldKey: 'deleteRange' })
    );

    const keepIndices: number[] = [];
    for (let i = 0; i < totalPages; i++) {
      if (!toDelete.has(i)) keepIndices.push(i);
    }

    if (keepIndices.length === 0) {
      throw new FieldValidationError(
        'deleteRange',
        'You cannot delete every page. Leave at least 1 page in the PDF.'
      );
    }

    options.onProgress?.(`Updating ${keepIndices.length} page${keepIndices.length === 1 ? '' : 's'}…`);
    const out = await PDFDocument.create();
    const copied = await copyPagesSafely(out, src, keepIndices, file.name);

    for (let i = 0; i < copied.length; i++) {
      const page = copied[i];
      if (rotation !== 0) {
        const current = page.getRotation().angle;
        const normalized = (((current + rotation) % 360) + 360) % 360;
        page.setRotation(degrees(normalized));
      }
      out.addPage(page);
      if ((i + 1) % 10 === 0) {
        await yieldToUI();
      }
    }

    const outBytes = await out.save();
    const baseName = file.name.replace(/\.pdf$/i, '');

    return {
      summary: `Kept ${keepIndices.length} of ${totalPages} pages${rotation ? ` (rotated ${rotation}°)` : ''}.`,
      previewText: [
        `Source:   ${file.name} (${totalPages} pages)`,
        `Rotation: ${rotation}°`,
        `Deleted:  ${toDelete.size > 0 ? Array.from(toDelete).sort((a, b) => a - b).map(i => i + 1).join(', ') : 'None'}`,
        `Kept:     ${keepIndices.length} page${keepIndices.length === 1 ? '' : 's'}`
      ].join('\n'),
      outputs: [
        {
          name: `${baseName}-edited.pdf`,
          blob: new Blob([outBytes.slice().buffer], { type: 'application/pdf' })
        }
      ]
    };
  }
};
