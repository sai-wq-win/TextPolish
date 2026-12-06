import { readTextFromFile } from '../utils/format';
import type { Tool } from './types';

function cleanString(raw: string): string {
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/\u00A0/g, ' ')
    .split('\n')
    .map(line => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export const cleanTextTool: Tool = {
  id: 'clean-text',
  name: 'Clean text',
  accepts: ['.txt', '.md', '.docx'],
  needs: 1,
  desc: 'Trim lines, fix spaces & straight quotes',
  icon: '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/>',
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
      const raw = await readTextFromFile(file, options.onProgress);
      const cleaned = cleanString(raw);
      beforeParts.push(files.length > 1 ? `--- ${file.name} ---\n${raw}` : raw);
      afterParts.push(files.length > 1 ? `--- ${file.name} ---\n${cleaned}` : cleaned);
    }

    const beforeCombined = beforeParts.join('\n\n');
    const afterCombined = afterParts.join('\n\n');
    const snippet = (text: string) => (text.length > 600 ? `${text.slice(0, 600)}…` : text);

    const previewText = [
      '=== BEFORE (excerpt) ===',
      snippet(beforeCombined) || '(empty)',
      '',
      '=== AFTER (excerpt) ===',
      snippet(afterCombined) || '(empty)'
    ].join('\n');

    const mime = format === 'md' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8';
    const baseName = files.length === 1 ? files[0].name.replace(/\.[^.]+$/, '') : 'cleaned-files';

    return {
      summary: `Cleaned ${files.length} file${files.length === 1 ? '' : 's'}. Ready to export as .${format}.`,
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
