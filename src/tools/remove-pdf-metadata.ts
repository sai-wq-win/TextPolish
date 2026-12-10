import { t } from '../i18n';
import { uint8ToBlob, uniqueZipName } from '../utils/format';
import {
  inspectPdfMetadata,
  loadPdfSafely,
  sanitizePdfMetadata,
  throwIfAborted,
  yieldToUI
} from '../utils/pdf-utils';
import { zipEntriesOffThread } from '../workers/worker-client';
import type { Tool } from './types';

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
      // updateMetadata:false: read the file's real Creator/Producer/dates, not pdf-lib's overwrites.
      const doc = await loadPdfSafely(file, options.onProgress, { updateMetadata: false, signal: options.signal });
      const found = await inspectPdfMetadata(doc);
      const report = await sanitizePdfMetadata(doc);

      previewBlocks.push(t('prev.metaFile', { name: file.name }));
      if (found.info.length === 0) {
        previewBlocks.push(t('prev.metaInfoNone'));
      } else {
        for (const entry of found.info) {
          previewBlocks.push(`  ${entry.key}: ${entry.value.trim() || t('prev.metaEmptyVal')}`);
        }
      }
      const attachments = report.embeddedFilesRemoved + report.fileAttachmentAnnotationsRemoved;
      const noneLabel = t('prev.metaNone');
      previewBlocks.push(
        t('prev.metaXmp', {
          status: report.xmpStreamsRemoved > 0 ? t('prev.metaRemoved', { count: report.xmpStreamsRemoved }) : noneLabel
        }),
        t('prev.metaPiece', {
          status: report.pieceInfoRemoved > 0 ? t('prev.metaRemoved', { count: report.pieceInfoRemoved }) : noneLabel
        }),
        t('prev.metaAttach', {
          status: attachments > 0 ? t('prev.metaRemoved', { count: attachments }) : noneLabel
        }),
        t('prev.metaAnnot', {
          status: report.annotationsScrubbed > 0 ? t('prev.metaStripped', { count: report.annotationsScrubbed }) : noneLabel
        }),
        t('prev.metaOrphans', { count: report.unreferencedObjectsDropped })
      );
      if (report.annotationsWithTextKept > 0) {
        previewBlocks.push(t('prev.metaCommentWarn', { count: report.annotationsWithTextKept }));
      }
      previewBlocks.push('');
      throwIfAborted(options.signal);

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
    const zipEntries: Record<string, Uint8Array> = {};
    for (const item of cleanOutputs) {
      const outName = uniqueZipName(zipEntries, item.name);
      zipEntries[outName] = item.bytes;
    }
    const zipped = await zipEntriesOffThread(zipEntries, { level: 6, signal: options.signal });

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
