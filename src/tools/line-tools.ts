import { t } from '../i18n';
import { readTextFromFile } from '../utils/format';
import type { Tool } from './types';

export interface LineToolsOptions {
  trimLines: boolean;
  removeBlankLines: boolean;
  deduplicate: 'none' | 'exact' | 'insensitive';
  sortOrder: 'none' | 'asc' | 'desc';
  reverseLines: boolean;
  lineNumbers: boolean;
  filterTerm: string;
  prefix: string;
  suffix: string;
}

export function transformLines(text: string, opts: LineToolsOptions): { output: string; inputCount: number; outputCount: number } {
  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  let lines = normalized.split('\n');
  const inputCount = lines.length;

  if (opts.trimLines) {
    lines = lines.map(line => line.trim());
  }

  if (opts.removeBlankLines) {
    lines = lines.filter(line => line.trim().length > 0);
  }

  const filterNeedle = opts.filterTerm.trim().toLocaleLowerCase();
  if (filterNeedle) {
    lines = lines.filter(line => line.toLocaleLowerCase().includes(filterNeedle));
  }

  if (opts.deduplicate !== 'none') {
    const seen = new Set<string>();
    const deduped: string[] = [];
    for (const line of lines) {
      const key = opts.deduplicate === 'insensitive' ? line.toLocaleLowerCase() : line;
      if (!seen.has(key)) {
        seen.add(key);
        deduped.push(line);
      }
    }
    lines = deduped;
  }

  if (opts.sortOrder === 'asc') {
    lines = [...lines].sort((a, b) => a.localeCompare(b));
  } else if (opts.sortOrder === 'desc') {
    lines = [...lines].sort((a, b) => b.localeCompare(a));
  }

  if (opts.reverseLines) {
    lines = [...lines].reverse();
  }

  if (opts.lineNumbers) {
    lines = lines.map((line, idx) => `${idx + 1}. ${line}`);
  }

  if (opts.prefix || opts.suffix) {
    lines = lines.map(line => `${opts.prefix}${line}${opts.suffix}`);
  }

  return {
    output: lines.join('\n'),
    inputCount,
    outputCount: lines.length
  };
}

export const lineToolsTool: Tool = {
  id: 'line-tools',
  name: 'Line Sorter',
  accepts: ['.txt', '.md', '.csv', '.tsv', '.docx'],
  needs: 0,
  allowEmptyFiles: true,
  allowClear: true,
  surface: 'workbench',
  desc: 'Trim, filter, deduplicate, sort, reverse, number, or wrap lines locally',
  icon: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  async mountWorkbench(host) {
    const { mountTextWorkbench } = await import('../workbench/text-workbench-view');
    return mountTextWorkbench(host, 'line-tools');
  },
  optionFields: [
    {
      type: 'checkbox',
      key: 'trimLines',
      label: 'Trim leading & trailing whitespace per line',
      defaultValue: true
    },
    {
      type: 'checkbox',
      key: 'removeBlankLines',
      label: 'Remove blank lines',
      defaultValue: false
    },
    {
      type: 'select',
      key: 'deduplicate',
      label: 'Remove duplicate lines',
      defaultValue: 'none',
      choices: [
        { value: 'none', label: 'Keep all lines' },
        { value: 'exact', label: 'Case-sensitive deduplication' },
        { value: 'insensitive', label: 'Case-insensitive deduplication' }
      ]
    },
    {
      type: 'select',
      key: 'sortOrder',
      label: 'Sort lines alphabetically',
      defaultValue: 'none',
      choices: [
        { value: 'none', label: 'Keep original order' },
        { value: 'asc', label: 'Ascending (A → Z)' },
        { value: 'desc', label: 'Descending (Z → A)' }
      ]
    },
    {
      type: 'checkbox',
      key: 'reverseLines',
      label: 'Reverse line order',
      defaultValue: false
    },
    {
      type: 'checkbox',
      key: 'lineNumbers',
      label: 'Add line numbering (1., 2., …)',
      defaultValue: false
    },
    {
      type: 'text',
      key: 'filterTerm',
      label: 'Filter lines containing (optional)',
      defaultValue: '',
      placeholder: 'Search term...'
    },
    {
      type: 'text',
      key: 'prefix',
      label: 'Line prefix (optional)',
      defaultValue: '',
      placeholder: 'e.g. - '
    },
    {
      type: 'text',
      key: 'suffix',
      label: 'Line suffix (optional)',
      defaultValue: '',
      placeholder: 'e.g. ,'
    },
    {
      type: 'textarea',
      key: 'textInput',
      label: 'Lines to process (optional if a file is selected)',
      defaultValue: '',
      placeholder: 'Paste multi-line text here...'
    }
  ],

  async run(files, options) {
    const textInput = String(options.values.textInput ?? '');
    const parts: string[] = [];

    for (const file of files) {
      parts.push(await readTextFromFile(file, options.onProgress, options.signal));
    }
    if (files.length === 0 && textInput.length > 0) {
      parts.push(textInput);
    }

    const input = parts.join('\n');
    if (!input.trim()) {
      throw new Error(t('err.lineToolsNoInput'));
    }

    const { output, inputCount, outputCount } = transformLines(input, {
      trimLines: Boolean(options.values.trimLines),
      removeBlankLines: Boolean(options.values.removeBlankLines),
      deduplicate: (String(options.values.deduplicate ?? 'none') as 'none' | 'exact' | 'insensitive'),
      sortOrder: (String(options.values.sortOrder ?? 'none') as 'none' | 'asc' | 'desc'),
      reverseLines: Boolean(options.values.reverseLines),
      lineNumbers: Boolean(options.values.lineNumbers),
      filterTerm: String(options.values.filterTerm ?? ''),
      prefix: String(options.values.prefix ?? ''),
      suffix: String(options.values.suffix ?? '')
    });

    const previewLines = [
      t('prev.lineToolsHeader'),
      t('prev.lineToolsCounts', { before: inputCount, after: outputCount }),
      '',
      output.length > 2000 ? `${output.slice(0, 2000)}…` : output
    ];

    return {
      summary: t('sum.lineToolsDone', { before: inputCount, after: outputCount }),
      previewText: previewLines.join('\n'),
      copyableItems: [output],
      outputs: [
        {
          name: 'processed-lines.txt',
          blob: new Blob([output], { type: 'text/plain;charset=utf-8' })
        }
      ]
    };
  }
};
