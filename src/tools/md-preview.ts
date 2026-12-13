import { t } from '../i18n';
import { readTextFromFile } from '../utils/format';
import { buildSelfContainedMarkdownHtml, renderMarkdownToPreviewHtml } from '../utils/markdown';
import type { Tool } from './types';

export const mdPreviewTool: Tool = {
  id: 'md-preview',
  name: 'Markdown Editor',
  accepts: ['.md', '.txt'],
  needs: 0,
  allowEmptyFiles: true,
  allowClear: true,
  desc: 'Preview Markdown safely offline and export self-contained HTML',
  icon: '<path d="M3 5h18v14H3z"/><path d="M7 15V9l3 3 3-3v6M17 9v6m0 0-2-2m2 2 2-2"/>',
  optionFields: [
    {
      type: 'textarea',
      key: 'textInput',
      label: 'Markdown source (optional if a .md or .txt file is selected)',
      defaultValue: '',
      placeholder: '# Heading\n\nWrite **bold**, *italic*, `code`, lists, quotes, links, or tables...'
    }
  ],

  async run(files, options) {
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
    const htmlDoc = buildSelfContainedMarkdownHtml(source, {
      title: files[0]?.name.replace(/\.[^.]+$/, '') || 'Markdown Preview',
      printFriendly: false
    });

    return {
      summary: t('sum.mdPreviewReady', { chars: source.length }),
      previewText: htmlDoc,
      previewHtml,
      copyableItems: [htmlDoc],
      outputs: [
        {
          name: 'markdown-preview.html',
          blob: new Blob([htmlDoc], { type: 'text/html;charset=utf-8' })
        }
      ]
    };
  }
};
