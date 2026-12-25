import { throwIfAborted } from '../utils/pdf-utils';
import { readTextFromFile } from '../utils/format';
import type { Tool } from './types';

const FORMULA_DANGEROUS_PREFIXES = '=+-\@\t';

/** Strip a leading UTF-8 BOM if present. */
export function stripBom(text: string): string {
  return text.replace(/^\uFEFF/, '');
}

/**
 * Strict RFC 4180 style CSV parser supporting quoted fields, doubled quotes,
 * embedded newlines, custom delimiters, and CRLF/LF line endings.
 * Malformed input is tolerated (never throws) by closing open quotes at EOF.
 */
export function parseCsvStrict(text: string, delimiter: string): string[][] {
  const normalized = stripBom(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  let fieldStarted = false;
  let justClosedQuote = false;

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];

    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < normalized.length && normalized[i + 1] === '"') {
          cell += '"';
          i++;
          continue;
        }
        inQuotes = false;
        justClosedQuote = true;
        continue;
      }
      cell += ch;
      continue;
    }

    if (justClosedQuote) {
      if (ch === delimiter) {
        row.push(cell);
        cell = '';
        fieldStarted = false;
        justClosedQuote = false;
        continue;
      }
      if (ch === '\n') {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
        fieldStarted = false;
        justClosedQuote = false;
        continue;
      }
      // Lenient: stray content after a closing quote is appended to the cell.
      cell += ch;
      justClosedQuote = false;
      fieldStarted = true;
      continue;
    }

    if (ch === '"') {
      if (fieldStarted) {
        // Lenient: quote mid-field is treated as a literal character.
        cell += ch;
        continue;
      }
      inQuotes = true;
      fieldStarted = true;
      continue;
    }

    if (ch === delimiter) {
      row.push(cell);
      cell = '';
      fieldStarted = false;
      continue;
    }

    if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      fieldStarted = false;
      continue;
    }

    cell += ch;
    fieldStarted = true;
  }

  if (fieldStarted || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  // Drop a single trailing completely empty row caused by a final newline.
  if (rows.length > 0) {
    const last = rows[rows.length - 1];
    if (last.length === 1 && last[0] === '' && normalized.endsWith('\n')) {
      rows.pop();
    }
  }

  return rows;
}

/** Serialize a single cell for RFC 4180 CSV output, with formula-injection defense. */
export function serializeCsvCell(value: string, delimiter: string): string {
  let str = value;
  // Neutralize leading formula-injection characters so Excel/LibreOffice treat them as text.
  if (str.length > 0 && FORMULA_DANGEROUS_PREFIXES.includes(str[0])) {
    str = "'" + str;
  }
  const needsQuote =
    str.includes(delimiter) || str.includes('"') || str.includes('\n') || str.includes('\r');
  if (needsQuote) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function parseCommaList(value: string): string[] {
  return value.split(',').map(s => s.trim()).filter(s => s.length > 0);
}

function parseRename(value: string): Record<string, string> {
  const result: Record<string, string> = {};
  const trimmed = value.trim();
  if (!trimmed) return result;
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
        result[k] = String(v);
      }
      return result;
    }
  } catch {
    // fall through to line-based parsing
  }
  for (const line of trimmed.split(/\r?\n/)) {
    const eq = line.indexOf('=');
    if (eq > 0) {
      const k = line.slice(0, eq).trim();
      const v = line.slice(eq + 1).trim();
      if (k) result[k] = v;
    }
  }
  return result;
}

export interface ColumnExtractionResult {
  output: string;
  rowCount: number;
  columnCount: number;
  missing: string[];
  usedHeaders: string[];
  exportFormat: 'csv' | 'json';
}

export function extractColumns(
  text: string,
  opts: {
    delimiter: string;
    hasHeader: boolean;
    columns: string[];
    columnOrder: string[];
    columnRename: Record<string, string>;
    exportFormat: 'csv' | 'json';
  }
): ColumnExtractionResult {
  const rows = parseCsvStrict(text, opts.delimiter);
  if (rows.length === 0) {
    return { output: '', rowCount: 0, columnCount: 0, missing: [], usedHeaders: [], exportFormat: opts.exportFormat };
  }

  let headers: string[];
  let dataRows: string[][];
  if (opts.hasHeader) {
    headers = rows[0];
    dataRows = rows.slice(1);
  } else {
    const maxCols = rows.reduce((max, r) => Math.max(max, r.length), 0);
    headers = Array.from({ length: maxCols }, (_, i) => `column${i + 1}`);
    dataRows = rows;
  }

  // Determine selected column indices.
  const selected: number[] = [];
  const missing: string[] = [];
  if (opts.columns.length === 0) {
    for (let i = 0; i < headers.length; i++) selected.push(i);
  } else {
    for (const col of opts.columns) {
      let idx = headers.indexOf(col);
      if (idx === -1) {
        const n = Number(col);
        if (Number.isInteger(n) && n >= 0 && n < headers.length) idx = n;
      }
      if (idx !== -1 && !selected.includes(idx)) {
        selected.push(idx);
      } else {
        missing.push(col);
      }
    }
  }

  // Apply custom order, then append any selected columns not named in the order.
  if (opts.columnOrder.length > 0) {
    const ordered: number[] = [];
    for (const col of opts.columnOrder) {
      let idx = headers.indexOf(col);
      if (idx === -1) {
        const n = Number(col);
        if (Number.isInteger(n) && n >= 0 && n < headers.length) idx = n;
      }
      if (idx !== -1 && selected.includes(idx) && !ordered.includes(idx)) {
        ordered.push(idx);
      }
    }
    for (const idx of selected) {
      if (!ordered.includes(idx)) ordered.push(idx);
    }
    selected.splice(0, selected.length, ...ordered);
  }

  const usedHeaders = selected.map(i => opts.columnRename[headers[i]] ?? headers[i]);

  if (opts.exportFormat === 'json') {
    const records = dataRows.map(r => {
      const obj: Record<string, string> = {};
      for (let i = 0; i < usedHeaders.length; i++) {
        obj[usedHeaders[i]] = r[i] ?? '';
      }
      return obj;
    });
    return {
      output: JSON.stringify(records, null, 2),
      rowCount: dataRows.length,
      columnCount: usedHeaders.length,
      missing,
      usedHeaders,
      exportFormat: 'json'
    };
  }

  const lines: string[] = [];
  lines.push(usedHeaders.map(h => serializeCsvCell(h, opts.delimiter)).join(opts.delimiter));
  for (const r of dataRows) {
    lines.push(selected.map(i => serializeCsvCell(r[i] ?? '', opts.delimiter)).join(opts.delimiter));
  }
  return {
    output: lines.join('\r\n'),
    rowCount: dataRows.length,
    columnCount: usedHeaders.length,
    missing,
    usedHeaders,
    exportFormat: 'csv'
  };
}

export const csvColumnExtractorTool: Tool = {
  id: 'csv-column-extractor',
  name: 'CSV Column Extractor',
  accepts: ['.csv', '.tsv', '.txt'],
  needs: 0,
  allowEmptyFiles: true,
  allowClear: true,
  desc: 'Extract, reorder, and rename CSV columns with RFC 4180 parsing; export as clean CSV or JSON.',
  icon: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/><path d="M7 13l2 2 4-4"/>',

  optionFields: [
    {
      type: 'textarea',
      key: 'textInput',
      label: 'CSV input (optional if a file is selected)',
      defaultValue: '',
      placeholder: 'name,age,city\nAda,30,London\nLin,25,Tokyo'
    },
    {
      type: 'select',
      key: 'delimiter',
      label: 'Delimiter',
      defaultValue: ',',
      choices: [
        { value: ',', label: 'Comma (,)' },
        { value: ';', label: 'Semicolon (;)' },
        { value: '\t', label: 'Tab' },
        { value: '|', label: 'Pipe (|)' }
      ]
    },
    {
      type: 'checkbox',
      key: 'hasHeader',
      label: 'First row is header',
      defaultValue: true
    },
    {
      type: 'textarea',
      key: 'columns',
      label: 'Columns to extract (comma-separated)',
      defaultValue: '',
      placeholder: 'e.g. name,email,date'
    },
    {
      type: 'textarea',
      key: 'columnOrder',
      label: 'Custom column order (comma-separated)',
      defaultValue: '',
      placeholder: 'e.g. date,name'
    },
    {
      type: 'textarea',
      key: 'columnRename',
      label: 'Rename columns (JSON or old=new lines)',
      defaultValue: '',
      placeholder: 'e.g. {"name":"full_name"}'
    },
    {
      type: 'select',
      key: 'exportFormat',
      label: 'Export format',
      defaultValue: 'csv',
      choices: [
        { value: 'csv', label: 'CSV (RFC 4180)' },
        { value: 'json', label: 'JSON' }
      ]
    }
  ],

  async run(files, options) {
    throwIfAborted(options.signal);
    let source: string;
    if (files.length > 0) {
      source = await readTextFromFile(files[0], options.onProgress, options.signal);
    } else {
      source = String(options.values.textInput ?? '');
    }
    throwIfAborted(options.signal);

    if (!source.trim()) {
      return {
        summary: 'CSV column extraction failed',
        previewText: 'CSV input is empty.',
        copyableItems: [],
        outputs: []
      };
    }

    const delimiter = String(options.values.delimiter ?? ',') || ',';
    const hasHeader = options.values.hasHeader !== false;
    const columns = parseCommaList(String(options.values.columns ?? ''));
    const columnOrder = parseCommaList(String(options.values.columnOrder ?? ''));
    const columnRename = parseRename(String(options.values.columnRename ?? ''));
    const exportFormat = (String(options.values.exportFormat ?? 'csv') as 'csv' | 'json') || 'csv';

    let result: ColumnExtractionResult;
    try {
      result = extractColumns(source, {
        delimiter,
        hasHeader,
        columns,
        columnOrder,
        columnRename,
        exportFormat
      });
    } catch (err) {
      return {
        summary: 'CSV column extraction failed',
        previewText: `Unable to process CSV: ${err instanceof Error ? err.message : String(err)}`,
        copyableItems: [],
        outputs: []
      };
    }
    throwIfAborted(options.signal);

    const preview = result.output.length > 4000 ? `${result.output.slice(0, 4000)}\n…` : result.output;
    const missingNote =
      result.missing.length > 0 ? `\nRequested columns not found: ${result.missing.join(', ')}` : '';
    const previewText = `${preview}${missingNote}`;

    const outputName = result.exportFormat === 'json' ? 'extracted-columns.json' : 'extracted-columns.csv';
    const outputType =
      result.exportFormat === 'json' ? 'application/json;charset=utf-8' : 'text/csv;charset=utf-8';

    return {
      summary: `Extracted ${result.columnCount} column(s) from ${result.rowCount} row(s)`,
      previewText,
      copyableItems: [result.output],
      outputs: [{ name: outputName, blob: new Blob([result.output], { type: outputType }) }]
    };
  }
};
