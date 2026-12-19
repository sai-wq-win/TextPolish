import { t } from '../i18n';
import type { Tool, WorkbenchHostContext } from './types';

export const pdfOrganizerTool: Tool = {
  id: 'pdf-organizer',
  name: 'PDF Page Organizer',
  accepts: ['.pdf'],
  needs: 0,
  allowEmptyFiles: true,
  surface: 'workbench',
  desc: 'Inspect, rotate, reorder, duplicate, delete, and insert blank or PDF pages interactively.',
  icon: '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="9" rx="1"/><rect x="3" y="15" width="7" height="6" rx="1"/><path d="M14 18h7m-3.5-3.5v7"/>',
  optionFields: [
    {
      type: 'select',
      key: 'rotation',
      label: 'Rotate all pages',
      defaultValue: '0',
      choices: [
        { value: '0', label: '0° (no change)' },
        { value: '90', label: '90° clockwise' },
        { value: '180', label: '180°' },
        { value: '270', label: '270° clockwise' }
      ]
    },
    {
      type: 'text',
      key: 'deletePages',
      label: 'Pages to delete (optional)',
      defaultValue: '',
      placeholder: 'e.g. 2, 4-5'
    }
  ],

  async mountWorkbench(host: WorkbenchHostContext) {
    const { mountPdfOrganizerWorkbench } = await import('../workbench/pdf-organizer-view');
    return mountPdfOrganizerWorkbench(host);
  },

  async run(files, options) {
    const { throwIfAborted, parsePageRange } = await import('../utils/pdf-utils');
    throwIfAborted(options.signal);

    if (files.length === 0) {
      throw new Error(t('err.pdfZeroPages', { name: 'PDF' }));
    }

    const {
      createInitialOrganizerState,
      deleteSelectedPages,
      exportOrganizedPdf,
      loadPdfDocumentIntoModel,
      rotateSelectedPages
    } = await import('../workbench/pdf-page-model');

    const docs = new Map<string, Awaited<ReturnType<typeof loadPdfDocumentIntoModel>>['sourceDoc']>();
    const allPages = [];
    for (let i = 0; i < files.length; i++) {
      throwIfAborted(options.signal);
      const loaded = await loadPdfDocumentIntoModel(files[i], `doc-${i + 1}`, options.signal);
      docs.set(loaded.sourceDoc.id, loaded.sourceDoc);
      allPages.push(...loaded.pages);
    }

    let state = createInitialOrganizerState(allPages);
    const rot = Number(options.values.rotation ?? 0) || 0;
    if (rot !== 0) {
      state = rotateSelectedPages(state, new Set(state.pages.map(p => p.id)), rot) ?? state;
    }

    const delStr = String(options.values.deletePages ?? '').trim();
    if (delStr) {
      const indices = parsePageRange(delStr, state.pages.length, { allowEmpty: true, fieldKey: 'deletePages' });
      const idsToDelete = new Set(indices.map(idx => state.pages[idx]?.id).filter(Boolean) as string[]);
      const delRes = deleteSelectedPages(state, idsToDelete);
      if (delRes.blockedDeleteAll) {
        throw new Error(t('wb.cannotDeleteAll'));
      }
      if (delRes.next) state = delRes.next;
    }

    const exported = await exportOrganizedPdf(state.pages, docs, options.signal);
    const summary = `Organized ${exported.pageCount} pages (verified with PDF.js)`;
    return {
      summary,
      previewText: `${summary}\n${t('wb.exportLimitations')}`,
      outputs: [{ name: 'organized.pdf', blob: exported.blob }]
    };
  }
};
