import { t } from '../i18n';
import { readTextFromFile } from '../utils/format';
import { buildSelfContainedMarkdownHtml, renderMarkdownToPreviewHtml } from '../utils/markdown';
import type { Tool } from './types';

export const mdPrintTool: Tool = {
  id: 'md-print',
  name: 'Markdown to Print',
  accepts: ['.md', '.txt'],
  needs: 0,
  allowEmptyFiles: true,
  allowClear: true,
  desc: 'Convert Markdown into a clean, print-ready offline HTML document',
  icon: '<path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
  optionFields: [
    {
      type: 'text',
      key: 'title',
      label: 'Document title (optional)',
      defaultValue: '',
      placeholder: 'Manuscript Title'
    },
    {
      type: 'checkbox',
      key: 'pageBreakHeadings',
      label: 'Start each H1 heading on a new printed page',
      defaultValue: false
    },
    {
      type: 'textarea',
      key: 'textInput',
      label: 'Markdown source (optional if a .md or .txt file is selected)',
      defaultValue: '',
      placeholder: '# Section 1\n\nPaste Markdown to format for browser printing (File -> Print / Save as PDF)...'
    }
  ],

  async run(files, options) {
    const title = String(options.values.title ?? '').trim() || files[0]?.name.replace(/\.[^.]+$/, '') || 'Print Document';
    const pageBreakHeadings = Boolean(options.values.pageBreakHeadings);
    const textInput = String(options.values.textInput ?? '');
    const parts: string[] = [];

    for (const file of files) {
      parts.push(await readTextFromFile(file, options.onProgress, options.signal));
    }
    if (files.length === 0 && textInput.trim().length > 0) {
      parts.push(textInput);
    }

    const source = parts.join('\n\n');
    if (!source.trim()) {
      throw new Error(t('err.mdNoInput'));
    }

    const previewHtml = renderMarkdownToPreviewHtml(source);
    const printHtml = buildSelfContainedMarkdownHtml(source, {
      title,
      printFriendly: true,
      pageBreakHeadings
    });

    return {
      summary: t('sum.mdPrintReady'),
      previewText: [t('prev.mdPrintNote'), '', printHtml].join('\n'),
      previewHtml,
      copyableItems: [printHtml],
      outputs: [
        {
          name: 'markdown-print.html',
          blob: new Blob([printHtml], { type: 'text/html;charset=utf-8' })
        }
      ]
    };
  }
};
