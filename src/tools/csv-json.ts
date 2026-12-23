import { t } from '../i18n';
import { readTextFromFile } from '../utils/format';
import type { Tool } from './types';
import { UserInputError } from '../utils/pdf-utils';

export type CsvJsonDirection = 'csv-to-json' | 'json-to-csv';

export interface CsvParseResult {
  rows: string[][];
}

/**
 * Strict RFC-4180 style CSV parser supporting quoted fields, doubled quotes,
 * embedded newlines, custom delimiters, and explicit unclosed-quote errors.
 */
export function parseCsvStrict(text: string, delimiter: string): CsvParseResult {
  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  let fieldStarted = false;
  let justClosedQuote = false;
  let rowNumber = 1;
  let i = 0;

  while (i < normalized.length) {
    const ch = normalized[i];

    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < normalized.length && normalized[i + 1] === '"') {
          cell += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        justClosedQuote = true;
        i++;
        continue;
      }
      if (ch === '\n') rowNumber++;
      cell += ch;
      i++;
      continue;
    }

    if (justClosedQuote) {
      if (ch === delimiter) {
        row.push(cell);
        cell = '';
        fieldStarted = false;
        justClosedQuote = false;
        i++;
        continue;
      }
      if (ch === '\n') {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
        fieldStarted = false;
        justClosedQuote = false;
        rowNumber++;
        i++;
        continue;
      }
      throw new UserInputError(t('err.csvInvalidQuotes', { row: rowNumber }));
    }

    if (ch === '"') {
      if (fieldStarted) {
        throw new UserInputError(t('err.csvInvalidQuotes', { row: rowNumber }));
      }
      inQuotes = true;
      fieldStarted = true;
      i++;
      continue;
    }

    if (ch === delimiter) {
      row.push(cell);
      cell = '';
      fieldStarted = false;
      i++;
      continue;
    }

    if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      fieldStarted = false;
      rowNumber++;
      i++;
      continue;
    }

    cell += ch;
    fieldStarted = true;
    i++;
  }

  if (inQuotes) {
    throw new UserInputError(t('err.csvInvalidQuotes', { row: rowNumber }));
  }

  if (fieldStarted || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  // Drop a single trailing completely empty row caused by final newline
  if (rows.length > 0) {
    const last = rows[rows.length - 1];
    if (last.length === 1 && last[0] === '' && normalized.endsWith('\n')) {
      rows.pop();
    }
  }

  return { rows };
}

function deduplicateHeaders(rawHeaders: string[]): string[] {
  const counts = new Map<string, number>();
  return rawHeaders.map((raw, idx) => {
    const base = raw.trim() || `column${idx + 1}`;
    const seen = counts.get(base) ?? 0;
    counts.set(base, seen + 1);
    return seen === 0 ? base : `${base}_${seen + 1}`;
  });
}

export function csvToJson(
  csvText: string,
  opts: { delimiter: string; hasHeader: boolean }
): { json: string; recordCount: number; unevenRows: number } {
  if (!csvText.trim()) {
    throw new UserInputError(t('err.csvJsonNoInput'));
  }

  const { rows } = parseCsvStrict(csvText, opts.delimiter);
  if (rows.length === 0) {
    throw new UserInputError(t('err.csvJsonNoInput'));
  }

  let headers: string[];
  let dataRows: string[][];

  if (opts.hasHeader) {
    headers = deduplicateHeaders(rows[0]);
    dataRows = rows.slice(1);
  } else {
    const maxCols = rows.reduce((max, r) => Math.max(max, r.length), 0);
    headers = Array.from({ length: maxCols }, (_, idx) => `column${idx + 1}`);
    dataRows = rows;
  }

  let unevenRows = 0;
  const expectedCols = headers.length;
  const records = dataRows.map(r => {
    if (r.length !== expectedCols) unevenRows++;
    const obj: Record<string, string> = {};
    const limit = Math.max(expectedCols, r.length);
    for (let c = 0; c < limit; c++) {
      let key = headers[c];
      if (!key) {
        key = `column${c + 1}`;
        while (Object.prototype.hasOwnProperty.call(obj, key)) {
          key = `${key}_extra`;
        }
      }
      obj[key] = r[c] ?? '';
    }
    return obj;
  });

  return {
    json: JSON.stringify(records, null, 2),
    recordCount: records.length,
    unevenRows
  };
}

function serializeCsvCell(value: unknown, delimiter: string): string {
  let str: string;
  if (value === null || value === undefined) {
    str = '';
  } else if (typeof value === 'object') {
    str = JSON.stringify(value);
  } else {
    str = String(value);
  }

  if (
    str.includes(delimiter) ||
    str.includes('"') ||
    str.includes('\n') ||
    str.includes('\r')
  ) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function jsonToCsv(
  jsonText: string,
  opts: { delimiter: string }
): { csv: string; recordCount: number; columnCount: number } {
  if (!jsonText.trim()) {
    throw new UserInputError(t('err.csvJsonNoInput'));
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch (err) {
    throw new UserInputError(
      t('err.jsonInvalid', { detail: err instanceof Error ? err.message : String(err) })
    );
  }

  if (!Array.isArray(parsed)) {
    throw new UserInputError(t('err.csvJsonShape'));
  }

  for (const item of parsed) {
    if (item === null || typeof item !== 'object' || Array.isArray(item)) {
      throw new UserInputError(t('err.csvJsonShape'));
    }
  }

  if (parsed.length === 0) {
    return { csv: '', recordCount: 0, columnCount: 0 };
  }

  const headers: string[] = [];
  const headerSet = new Set<string>();
  for (const item of parsed as Array<Record<string, unknown>>) {
    for (const key of Object.keys(item)) {
      if (!headerSet.has(key)) {
        headerSet.add(key);
        headers.push(key);
      }
    }
  }

  const lines: string[] = [
    headers.map(h => serializeCsvCell(h, opts.delimiter)).join(opts.delimiter)
  ];

  for (const item of parsed as Array<Record<string, unknown>>) {
    lines.push(
      headers
        .map(h => serializeCsvCell(Object.prototype.hasOwnProperty.call(item, h) ? item[h] : '', opts.delimiter))
        .join(opts.delimiter)
    );
  }

  return {
    csv: lines.join('\n'),
    recordCount: parsed.length,
    columnCount: headers.length
  };
}

export const csvJsonTool: Tool = {
  id: 'csv-json',
  name: 'CSV <-> JSON Converter',
  accepts: ['.csv', '.tsv', '.json', '.txt'],
  needs: 0,
  allowEmptyFiles: true,
  allowClear: true,
  surface: 'workbench',
  desc: 'Convert RFC-4180 CSV/TSV to JSON and JSON arrays of objects to CSV locally',
  icon: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/>',
  async mountWorkbench(host) {
    const { mountDataWorkbench } = await import('../workbench/data-workbench-view');
    return mountDataWorkbench(host, 'csv-json');
  },
  optionFields: [
    {
      type: 'select',
      key: 'direction',
      label: 'Direction',
      defaultValue: 'csv-to-json',
      choices: [
        { value: 'csv-to-json', label: 'CSV -> JSON' },
        { value: 'json-to-csv', label: 'JSON -> CSV' }
      ]
    },
    {
      type: 'select',
      key: 'delimiter',
      label: 'Delimiter',
      defaultValue: ',',
      choices: [
        { value: ',', label: 'Comma (,)' },
        { value: ';', label: 'Semicolon (;)' },
        { value: '\t', label: 'Tab (\\t)' },
        { value: '|', label: 'Pipe (|)' }
      ]
    },
    {
      type: 'checkbox',
      key: 'hasHeader',
      label: 'First row contains column headers (CSV -> JSON)',
      defaultValue: true
    },
    {
      type: 'textarea',
      key: 'textInput',
      label: 'CSV or JSON input (optional if a file is selected)',
      defaultValue: '',
      placeholder: 'name,role\nAda,Analyst\nLin,Researcher'
    }
  ],

  async run(files, options) {
    const direction = (String(options.values.direction ?? 'csv-to-json') as CsvJsonDirection) || 'csv-to-json';
    const delimiter = String(options.values.delimiter ?? ',') || ',';
    const hasHeader = options.values.hasHeader !== false;
    const textInput = String(options.values.textInput ?? '');

    let source = '';
    if (files.length > 0) {
      source = await readTextFromFile(files[0], options.onProgress, options.signal);
    } else {
      source = textInput;
    }

    if (direction === 'csv-to-json') {
      const res = csvToJson(source, { delimiter, hasHeader });
      const preview = res.json.length > 12000 ? `${res.json.slice(0, 12000)}\n…` : res.json;
      const lines = [t('prev.csvToJsonHeader', { count: res.recordCount })];
      if (res.unevenRows > 0) {
        lines.push(t('prev.csvUnevenNote', { count: res.unevenRows }));
      }
      lines.push('', preview);

      return {
        summary: t('sum.csvToJsonDone', { count: res.recordCount }),
        previewText: lines.join('\n'),
        copyableItems: [res.json],
        outputs: [
          {
            name: 'converted.json',
            blob: new Blob([res.json], { type: 'application/json;charset=utf-8' })
          }
        ]
      };
    }

    const res = jsonToCsv(source, { delimiter });
    const preview = res.csv.length > 12000 ? `${res.csv.slice(0, 12000)}\n…` : res.csv;
    return {
      summary: t('sum.jsonToCsvDone', { count: res.recordCount, cols: res.columnCount }),
      previewText: [
        t('prev.jsonToCsvHeader', { count: res.recordCount, cols: res.columnCount }),
        t('prev.jsonToCsvNestedNote'),
        '',
        preview
      ].join('\n'),
      copyableItems: [res.csv],
      outputs: [
        {
          name: 'converted.csv',
          blob: new Blob([res.csv], { type: 'text/csv;charset=utf-8' })
        }
      ]
    };
  }
};
