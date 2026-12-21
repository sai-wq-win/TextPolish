import { t } from '../i18n';
import { cleanPlainText, readTextFromFile } from '../utils/format';
import type { Tool } from './types';

export const cleanTextTool: Tool = {
  id: 'clean-text',
  name: 'Clean text',
  accepts: ['.txt', '.md', '.docx'],
  needs: 0,
  allowEmptyFiles: true,
  surface: 'workbench',
  desc: 'Trim lines, fix spaces & straight quotes',
  icon: '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/>',
  async mountWorkbench(host) {
    const { mountTextWorkbench } = await import('../workbench/text-workbench-view');
    return mountTextWorkbench(host, 'clean-text');
  },
  optionFields: [
    {
      type: 'select',
      key: 'format',
      label: 'Output format',
      defaultValue: 'txt',
      choices: [
        { value: 'txt', label: 'Plain text (.txt)' },
        { value: 'md', label: 'Markdown (.md)' }
      ]
    }
  ],

  async run(files, options) {
    const format = options.values.format === 'md' ? 'md' : 'txt';
    const beforeParts: string[] = [];
    const afterParts: string[] = [];

    for (const file of files) {
      const raw = await readTextFromFile(file, options.onProgress, options.signal);
      const cleaned = cleanPlainText(raw);
      beforeParts.push(files.length > 1 ? `--- ${file.name} ---\n${raw}` : raw);
      afterParts.push(files.length > 1 ? `--- ${file.name} ---\n${cleaned}` : cleaned);
    }

    const beforeCombined = beforeParts.join('\n\n');
    const afterCombined = afterParts.join('\n\n');
    const snippet = (text: string) => (text.length > 600 ? `${text.slice(0, 600)}…` : text);

    const previewText = [
      t('prev.before'),
      snippet(beforeCombined) || t('prev.empty'),
      '',
      t('prev.after'),
      snippet(afterCombined) || t('prev.empty')
    ].join('\n');

    const mime = format === 'md' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8';
    const baseName = files.length === 1 ? files[0].name.replace(/\.[^.]+$/, '') : 'cleaned-files';

    return {
      summary: t('sum.cleanText', { files: files.length, format }),
      previewText,
      outputs: [
        {
          name: `${baseName}-cleaned.${format}`,
          blob: new Blob([afterCombined], { type: mime })
        }
      ]
    };
  }
};
