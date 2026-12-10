import { t } from '../i18n';
import { uint8ToBlob } from '../utils/format';
import {
  copyPagesSafely,
  FieldValidationError,
  loadPdfLib,
  loadPdfSafely,
  parsePageRange,
  throwIfAborted,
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
    const src = await loadPdfSafely(file, options.onProgress, { signal: options.signal });
    const { PDFDocument, degrees } = await loadPdfLib(options.onProgress, options.signal);

    const totalPages = src.getPageCount();
    if (totalPages === 0) {
      throw new Error(t('err.pdfZeroPages', { name: file.name }));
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
      throw new FieldValidationError('deleteRange', t('val.deleteAllPages'));
    }

    throwIfAborted(options.signal);
    options.onProgress?.(t('prog.updating', { count: keepIndices.length }));
    const out = await PDFDocument.create();
    const copied = await copyPagesSafely(out, src, keepIndices, file.name, options.signal);

    for (let i = 0; i < copied.length; i++) {
      throwIfAborted(options.signal);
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
    throwIfAborted(options.signal);
    const baseName = file.name.replace(/\.pdf$/i, '') || 'document';

    return {
      summary: t('sum.rotateDelete', { kept: keepIndices.length, total: totalPages, rotation }),
      previewText: [
        t('prev.source', { name: file.name, total: totalPages }),
        t('prev.rotation', { rotation }),
        t('prev.deleted', {
          deleted:
            toDelete.size > 0
              ? Array.from(toDelete)
                  .sort((a, b) => a - b)
                  .map(i => i + 1)
                  .join(', ')
              : t('prev.none')
        }),
        t('prev.keptPages', { count: keepIndices.length })
      ].join('\n'),
      outputs: [
        {
          name: `${baseName}-edited.pdf`,
          blob: uint8ToBlob(outBytes, 'application/pdf')
        }
      ]
    };
  }
};
