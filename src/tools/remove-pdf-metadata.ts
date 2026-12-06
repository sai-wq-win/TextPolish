import { t } from '../i18n';
import { uint8ToBlob, uniqueZipName } from '../utils/format';
import {
  countEmbeddedAttachments,
  hasXmpMetadata,
  loadPdfSafely,
  stripPdfMetadata,
  throwIfAborted,
  yieldToUI
} from '../utils/pdf-utils';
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
      t('note.removeMetaDisclaimer'),
      '----------------------------------------'
    ];
    const cleanOutputs: Array<{ name: string; bytes: Uint8Array }> = [];

    for (let i = 0; i < files.length; i++) {
      throwIfAborted(options.signal);
      const file = files[i];
      options.onProgress?.(
        t('prog.inspectingMeta', { current: i + 1, total: files.length, name: file.name })
      );
      const doc = await loadPdfSafely(file, options.onProgress, { updateMetadata: false });
      const hadXmp = hasXmpMetadata(doc);
      const attachmentsFound = countEmbeddedAttachments(doc);
      const title = doc.getTitle();
      const author = doc.getAuthor();
      const subject = doc.getSubject();
      const keywords = doc.getKeywords();
      const creator = doc.getCreator();
      const producer = doc.getProducer();
      const created = doc.getCreationDate();
      const modified = doc.getModificationDate();

      const stripped = stripPdfMetadata(doc);

      previewBlocks.push(
        `File: ${file.name}`,
        `  Title:    ${formatMetaValue(title)}`,
        `  Author:   ${formatMetaValue(author)}`,
        `  Subject:  ${formatMetaValue(subject)}`,
        `  Keywords: ${formatMetaValue(keywords)}`,
        `  Creator:  ${formatMetaValue(creator)}`,
        `  Producer: ${formatMetaValue(producer)}`,
        `  Created:  ${formatMetaDate(created)}`,
        `  Modified: ${formatMetaDate(modified)}`,
        `  XMP streams:      ${hadXmp ? `${stripped.xmpStreamsRemoved} (removed)` : '(none)'}`,
        `  Private PieceInfo:${stripped.pieceInfoRemoved > 0 ? ` ${stripped.pieceInfoRemoved} (removed)` : ' (none)'}`,
        `  Attachments:      ${attachmentsFound > 0 ? `${stripped.attachmentsRemoved} (removed)` : '(none)'}`,
        `  Annot author/date:${stripped.annotationMetaRemoved > 0 ? ` ${stripped.annotationMetaRemoved} (stripped)` : ' (none)'}`,
        ''
      );

      const cleanedBytes = await doc.save();
      const baseName = file.name.replace(/\.pdf$/i, '') || 'document';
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
            blob: uint8ToBlob(cleanOutputs[0].bytes, 'application/pdf')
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
          blob: uint8ToBlob(zipped, 'application/zip')
        }
      ]
    };
  }
};
