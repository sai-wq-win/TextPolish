import { t } from '../i18n';
import { uniqueZipName } from '../utils/format';
import { hasXmpMetadata, loadPdfSafely, stripPdfMetadata, yieldToUI } from '../utils/pdf-utils';
import type { Tool } from './types';

function formatMetaValue(value: string | undefined): string {
  const trimmed = (value ?? '').trim();
  return trimmed || '(none)';
}

function formatMetaDate(date: Date | undefined): string {
  if (!date || Number.isNaN(date.getTime())) return '(none)';
  return date.toISOString();
}

export const removePdfMetadataTool: Tool = {
  id: 'remove-pdf-metadata',
  name: 'Remove PDF metadata',
  accepts: ['.pdf'],
  needs: 1,
  desc: 'Strip author, title & dates for blind review',
  icon: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',

  async run(files, options) {
    const previewBlocks: string[] = [
      'Useful for blind peer review. Check the document text for names too.',
      '----------------------------------------'
    ];
    const cleanOutputs: Array<{ name: string; bytes: Uint8Array }> = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      options.onProgress?.(`Inspecting & cleaning ${i + 1} of ${files.length}: ${file.name}…`);
      const doc = await loadPdfSafely(file, options.onProgress);

      previewBlocks.push(
        `File: ${file.name}`,
        `  Title:    ${formatMetaValue(doc.getTitle())}`,
        `  Author:   ${formatMetaValue(doc.getAuthor())}`,
        `  Subject:  ${formatMetaValue(doc.getSubject())}`,
        `  Keywords: ${formatMetaValue(doc.getKeywords())}`,
        `  Creator:  ${formatMetaValue(doc.getCreator())}`,
        `  Producer: ${formatMetaValue(doc.getProducer())}`,
        `  Created:  ${formatMetaDate(doc.getCreationDate())}`,
        `  Modified: ${formatMetaDate(doc.getModificationDate())}`,
        `  XMP stream: ${hasXmpMetadata(doc) ? 'present (removed)' : '(none)'}`,
        ''
      );

      stripPdfMetadata(doc);

      const cleanedBytes = await doc.save();
      const baseName = file.name.replace(/\.pdf$/i, '');
      cleanOutputs.push({ name: `${baseName}-clean.pdf`, bytes: cleanedBytes });
      await yieldToUI();
    }

    if (cleanOutputs.length === 1) {
      return {
        summary: t('sum.removeMetaSingle', { name: files[0].name }),
        previewText: previewBlocks.join('\n'),
        outputs: [
          {
            name: cleanOutputs[0].name,
            blob: new Blob([cleanOutputs[0].bytes.slice().buffer], { type: 'application/pdf' })
          }
        ]
      };
    }

    options.onProgress?.(t('engine.zip'));
    const { zipSync } = await import('fflate');
    const zipEntries: Record<string, Uint8Array> = {};
    for (const item of cleanOutputs) {
      const outName = uniqueZipName(zipEntries, item.name);
      zipEntries[outName] = item.bytes;
    }
    const zipped = zipSync(zipEntries, { level: 6 });

    return {
      summary: t('sum.removeMetaMulti', { count: cleanOutputs.length }),
      previewText: previewBlocks.join('\n'),
      outputs: [
        {
          name: 'cleaned-pdfs.zip',
          blob: new Blob([zipped.slice().buffer], { type: 'application/zip' })
        }
      ]
    };
  }
};
