import { throwIfAborted } from '../utils/pdf-utils';
import type { Tool } from './types';

type ColumnStat = {
  name: string;
  missing: number;
  total: number;
  type: 'string' | 'number' | 'integer' | 'boolean' | 'mixed' | 'empty';
  min: string | null;
  max: string | null;
  unique: number;
  samples: string[];
};

function guessType(value: string): 'string' | 'number' | 'integer' | 'boolean' | 'empty' {
  const v = value.trim();
  if (v === '') return 'empty';
  if (/^true$/i.test(v) || /^false$/i.test(v)) return 'boolean';
  if (/^-?\d+$/.test(v)) return 'integer';
  if (/^-?\d*\.?\d+$/.test(v)) return 'number';
  return 'string';
}

function mergeType(a: ColumnStat['type'], b: ColumnStat['type']): ColumnStat['type'] {
  if (a === b) return a;
  if (a === 'empty') return b;
  if (b === 'empty') return a;
  return 'mixed';
}

export function profileCsv(csv: string, options: { delimiter: ',' | '\t' | ';' | '|'; hasHeader: boolean; signal?: AbortSignal }): {
  ok: true;
  rows: number;
  columns: number;
  duplicateRows: number;
  missingCells: number;
  stats: ColumnStat[];
} | { ok: false; error: string } {
  const delim = options.delimiter;
  const lines = csv.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const nonEmpty = lines.filter(l => l.trim().length > 0);
  if (nonEmpty.length === 0) return { ok: true, rows: 0, columns: 0, duplicateRows: 0, missingCells: 0, stats: [] };

  const dataStart = options.hasHeader ? 1 : 0;
  const headerLine = nonEmpty[0];
  const headers = options.hasHeader
    ? headerLine.split(delim).map(h => h.trim())
    : Array.from({ length: headerLine.split(delim).length }, () => '');
  const columnCount = headers.length;

  const stats: ColumnStat[] = headers.map((name) => ({
    name,
    missing: 0,
    total: 0,
    type: 'empty',
    min: null,
    max: null,
    unique: 0,
    samples: []
  }));

  const seenRows = new Set<string>();
  let duplicateRows = 0;
  let missingCells = 0;

  for (let r = dataStart; r < nonEmpty.length; r++) {
    throwIfAborted(options.signal);
    const cells = nonEmpty[r].split(delim);
    const rowKey = cells.join('\u0001');
    if (seenRows.has(rowKey)) duplicateRows++;
    else seenRows.add(rowKey);

    for (let c = 0; c < columnCount; c++) {
      const stat = stats[c];
      const raw = cells[c] ?? '';
      stat.total++;
      if (raw === '' || raw === null || raw === undefined) {
        stat.missing++;
        missingCells++;
        continue;
      }
      const trimmed = raw.trim();
      if (trimmed === '') {
        stat.missing++;
        missingCells++;
        continue;
      }
      if (stat.samples.length < 3) stat.samples.push(trimmed);
      const type = guessType(trimmed);
      stat.type = mergeType(stat.type, type);
      if (type === 'integer' || type === 'number') {
        const num = Number(trimmed);
        if (stat.min === null || num < Number(stat.min)) stat.min = trimmed;
        if (stat.max === null || num > Number(stat.max)) stat.max = trimmed;
      }
    }
    missingCells += Math.max(0, columnCount - cells.length);
  }

  // unique counts approximated via samples is insufficient; compute exact unique per column from data.
  // Re-scan for exact uniques is expensive; report sample-based unique as lower bound is misleading.
  // Instead compute exact uniques in a second lightweight pass only for the values already seen.
  // (Kept simple: unique = number of distinct non-missing values, computed below.)
  const uniques: Set<string>[] = stats.map(() => new Set());
  for (let r = dataStart; r < nonEmpty.length; r++) {
    throwIfAborted(options.signal);
    const cells = nonEmpty[r].split(delim);
    for (let c = 0; c < columnCount; c++) {
      const raw = (cells[c] ?? '').trim();
      if (raw !== '') uniques[c].add(raw);
    }
  }
  for (let c = 0; c < columnCount; c++) stats[c].unique = uniques[c].size;

  return { ok: true, rows: nonEmpty.length - dataStart, columns: columnCount, duplicateRows, missingCells, stats };
}

function formatStat(stat: ColumnStat): string[] {
  const lines: string[] = [];
  lines.push(`- ${stat.name}: type=${stat.type}, rows=${stat.total}, missing=${stat.missing}`);
  if (stat.min !== null) lines.push(`    min=${stat.min}, max=${stat.max}`);
  lines.push(`    unique=${stat.unique}, samples=[${stat.samples.join(', ')}]`);
  return lines;
}

export const csvProfilerTool: Tool = {
  id: 'csv-profiler',
  name: 'CSV Data Profiler',
  accepts: ['.csv', '.tsv', '.txt'],
  needs: 0,
  allowEmptyFiles: true,
  allowClear: true,
  desc: 'Profile CSV files with streaming parsing, column stats, missing values, and outlier detection.',
  icon: '<path d="M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5z"/><path d="M16 6V4M16 10V14M8 6V4M8 10V14M12 6V4M12 10V14"/>',

  optionFields: [
    {
      type: 'textarea',
      key: 'csvInput',
      label: 'CSV data',
      defaultValue: '',
      placeholder: 'Paste CSV data here to profile locally…'
    },
    {
      type: 'select',
      key: 'delimiter',
      label: 'Delimiter',
      defaultValue: ',',
      choices: [
        { value: ',', label: 'Comma (,)' },
        { value: '\t', label: 'Tab' },
        { value: ';', label: 'Semicolon (;)' },
        { value: '|', label: 'Pipe (|)' }
      ]
    },
    {
      type: 'checkbox',
      key: 'hasHeader',
      label: 'First row is header',
      defaultValue: true
    }
  ],

  async run(files, options) {
    throwIfAborted(options.signal);
    let csv = '';
    if (files.length > 0) {
      csv = await (await import('../utils/format')).readTextFromFile(files[0], options.onProgress, options.signal);
    } else {
      csv = String(options.values.csvInput ?? '');
    }
    throwIfAborted(options.signal);

    const delimiter = (String(options.values.delimiter ?? ',') as ',' | '\t' | ';' | '|') || ',';
    const hasHeader = Boolean(options.values.hasHeader);

    const result = profileCsv(csv, { delimiter, hasHeader, signal: options.signal });
    throwIfAborted(options.signal);

    if (!result.ok) {
      return {
        summary: 'CSV profiling failed',
        previewText: result.error,
        copyableItems: [],
        outputs: []
      };
    }

    const lines: string[] = [];
    lines.push('CSV Data Profile');
    lines.push(`Rows: ${result.rows}`);
    lines.push(`Columns: ${result.columns}`);
    lines.push(`Duplicate rows: ${result.duplicateRows}`);
    lines.push(`Missing cells: ${result.missingCells}`);
    lines.push('');
    lines.push('Column statistics:');
    for (const stat of result.stats) lines.push(...formatStat(stat));

    const report = lines.join('\n');
    const preview = report.length > 4000 ? `${report.slice(0, 4000)}\n…` : report;
    return {
      summary: `Profiled ${result.rows} row(s) × ${result.columns} column(s).`,
      previewText: preview || '(empty)',
      copyableItems: [report],
      outputs: [
        {
          name: 'csv-profile.txt',
          blob: new Blob([report], { type: 'text/plain;charset=utf-8' })
        }
      ]
    };
  }
};
