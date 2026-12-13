import { t } from '../i18n';
import { readTextFromFile } from '../utils/format';
import type { Tool } from './types';

interface ParsedTable {
  headers: string[];
  rows: string[][];
  hasHeader: boolean;
}

interface ParseOptions {
  delimiter: string;
  hasHeader: boolean;
  skipEmptyRows: boolean;
}

function detectDelimiter(text: string, explicitDelimiter?: string): string {
  if (explicitDelimiter && explicitDelimiter !== 'auto') {
    return explicitDelimiter;
  }

  const firstLine = text.split('\n')[0] ?? '';
  if (!firstLine) return ',';

  const delimiters = [
    { char: '\t', name: 'tab' },
    { char: ',', name: 'comma' },
    { char: ';', name: 'semicolon' },
    { char: '|', name: 'pipe' }
  ];

  let bestDelimiter = ',';
  let maxFields = 1;

  for (const { char } of delimiters) {
    // Count fields in first few lines
    const lines = text.split('\n').slice(0, 5);
    let totalFields = 0;
    let lineCount = 0;

    for (const line of lines) {
      if (!line.trim()) continue;
      const fields = parseCsvLine(line, char);
      totalFields += fields.length;
      lineCount++;
    }

    const avgFields = lineCount > 0 ? totalFields / lineCount : 0;
    if (avgFields > maxFields) {
      maxFields = avgFields;
      bestDelimiter = char;
    }
  }

  return bestDelimiter;
}

function parseCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  let i = 0;

  while (i < line.length) {
    const char = line[i];

    if (char === '"') {
      if (inQuotes && i + 1 < line.length && line[i + 1] === '"') {
        current += '"';
        i += 2;
        continue;
      }
      inQuotes = !inQuotes;
      i++;
      continue;
    }

    if (char === delimiter && !inQuotes) {
      result.push(current);
      current = '';
      i++;
      continue;
    }

    current += char;
    i++;
  }

  result.push(current);
  return result;
}

function parseTable(text: string, options: ParseOptions): ParsedTable {
  const lines = text.split('\n').filter(line => {
    if (options.skipEmptyRows) return line.trim().length > 0;
    return true;
  });

  if (lines.length === 0) {
    return { headers: [], rows: [], hasHeader: false };
  }

  const allRows: string[][] = [];
  for (const line of lines) {
    allRows.push(parseCsvLine(line, options.delimiter));
  }

  // Normalize row lengths
  const maxCols = Math.max(...allRows.map(r => r.length));
  for (const row of allRows) {
    while (row.length < maxCols) row.push('');
  }

  if (options.hasHeader && allRows.length > 0) {
    return {
      headers: allRows[0],
      rows: allRows.slice(1),
      hasHeader: true
    };
  }

  // Generate default headers
  const headers = Array.from({ length: maxCols }, (_, i) => `Column ${i + 1}`);
  return {
    headers,
    rows: allRows,
    hasHeader: false
  };
}

function escapeLatex(text: string): string {
  return text
    .replace(/\\/g, '\\textbackslash{}')
    .replace(/~/g, '\\textasciitilde{}')
    .replace(/\^/g, '\\textasciicircum{}')
    .replace(/_/g, '\\_')
    .replace(/&/g, '\\&')
    .replace(/%/g, '\\%')
    .replace(/\$/g, '\\$')
    .replace(/#/g, '\\#')
    .replace(/{/g, '\\{')
    .replace(/}/g, '\\}')
    .replace(/"/g, "''");
}

function generateLatexTable(parsed: ParsedTable, options: {
  caption: string;
  label: string;
  alignment: string;
  useBooktabs: boolean;
  tableEnvironment: boolean;
}): string {
  const { headers, rows, hasHeader } = parsed;
  const { caption, label, alignment, useBooktabs, tableEnvironment } = options;

  const colCount = headers.length;
  const colSpec = alignment
    ? Array.from({ length: colCount }, (_, i) => alignment[i] || 'l').join(' ')
    : 'l'.repeat(colCount);

  const lines: string[] = [];

  if (tableEnvironment) {
    lines.push('\\begin{table}[htbp]');
    lines.push('  \\centering');
  }

  if (useBooktabs) {
    lines.push('\\begin{tabular}{' + colSpec + '}');
    lines.push('  \\toprule');
  } else {
    lines.push('\\begin{tabular}{' + colSpec + '}');
    lines.push('  \\hline');
  }

  // Header row
  if (hasHeader && headers.length > 0) {
    const headerCells = headers.map(h => escapeLatex(h)).join(' & ');
    lines.push('  ' + headerCells + ' \\\\');
    if (useBooktabs) {
      lines.push('  \\midrule');
    } else {
      lines.push('  \\hline');
    }
  }

  // Data rows
  for (let i = 0; i < rows.length; i++) {
    const rowCells = rows[i].map(cell => escapeLatex(cell)).join(' & ');
    lines.push('  ' + rowCells + ' \\\\');
    if (!useBooktabs && i === rows.length - 1) {
      lines.push('  \\hline');
    }
  }

  if (useBooktabs) {
    lines.push('  \\bottomrule');
  } else {
    lines.push('  \\hline');
  }

  lines.push('\\end{tabular}');

  if (caption) {
    const cap = escapeLatex(caption);
    if (label) {
      lines.push(`  \\caption{${cap}\\label{${label}}}`);
    } else {
      lines.push(`  \\caption{${cap}}`);
    }
  } else if (label) {
    lines.push(`  \\label{${label}}`);
  }

  if (tableEnvironment) {
    lines.push('\\end{table}');
  }

  if (useBooktabs) {
    lines.unshift('% Note: This table requires the booktabs package (\\usepackage{booktabs})');
  }

  return lines.join('\n');
}

function parseMarkdownTable(text: string): ParsedTable {
  const lines = text.split('\n')
    .map(l => l.trim())
    .filter(l => l.startsWith('|') && l.endsWith('|'));

  if (lines.length < 2) {
    return { headers: [], rows: [], hasHeader: false };
  }

  // Parse header
  const headerLine = lines[0];
  const headers = headerLine.slice(1, -1).split('|').map(h => h.trim());

  // Check for separator line
  let startRow = 1;
  const separatorLine = lines[1];
  const isSeparator = /^\|?[\s\-\:|]+\|?$/.test(separatorLine);

  if (isSeparator) {
    startRow = 2;
  }

  const rows: string[][] = [];
  for (let i = startRow; i < lines.length; i++) {
    const cells = lines[i].slice(1, -1).split('|').map(c => c.trim());
    rows.push(cells);
  }

  return { headers, rows, hasHeader: true };
}

export const latexTableGeneratorTool: Tool = {
  id: 'latex-table-generator',
  name: 'LaTeX Table Generator',
  accepts: ['.csv', '.tsv', '.txt', '.md'],
  needs: 0,
  allowEmptyFiles: true,
  desc: 'Generate LaTeX tables from CSV, TSV, or Markdown',
  icon: '<path d="M3 3h18v18H3z"/><path d="M3 9h18"/><path d="M9 3v18"/><path d="M15 3v18"/>',
  optionFields: [
    {
      type: 'select',
      key: 'inputFormat',
      label: 'Input format',
      defaultValue: 'auto',
      choices: [
        { value: 'auto', label: 'Auto-detect' },
        { value: 'csv', label: 'CSV' },
        { value: 'tsv', label: 'TSV' },
        { value: 'markdown', label: 'Markdown table' }
      ]
    },
    {
      type: 'select',
      key: 'delimiter',
      label: 'Delimiter',
      defaultValue: 'auto',
      choices: [
        { value: 'auto', label: 'Auto-detect' },
        { value: ',', label: 'Comma (,)' },
        { value: '\t', label: 'Tab (\\t)' },
        { value: ';', label: 'Semicolon (;)' },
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
      type: 'checkbox',
      key: 'skipEmptyRows',
      label: 'Skip empty rows',
      defaultValue: true
    },
    {
      type: 'select',
      key: 'alignment',
      label: 'Column alignment',
      defaultValue: 'left',
      choices: [
        { value: 'left', label: 'Left (l)' },
        { value: 'center', label: 'Center (c)' },
        { value: 'right', label: 'Right (r)' },
        { value: 'mixed', label: 'Custom (specify below)' }
      ]
    },
    {
      type: 'text',
      key: 'customAlignment',
      label: 'Custom alignment (e.g., lcr, l|c|r)',
      defaultValue: '',
      placeholder: 'lcr or l|c|r'
    },
    {
      type: 'text',
      key: 'caption',
      label: 'Table caption',
      defaultValue: '',
      placeholder: 'Optional caption text'
    },
    {
      type: 'text',
      key: 'label',
      label: 'Table label (for \\ref{})',
      defaultValue: '',
      placeholder: 'tab:my-table'
    },
    {
      type: 'checkbox',
      key: 'useBooktabs',
      label: 'Use booktabs style (requires \\usepackage{booktabs})',
      defaultValue: false
    },
    {
      type: 'checkbox',
      key: 'tableEnvironment',
      label: 'Wrap in table environment',
      defaultValue: true
    }
  ],

  async run(files, options) {
    const inputFormat = String(options.values.inputFormat ?? 'auto');
    const delimiter = String(options.values.delimiter ?? 'auto');
    const hasHeader = Boolean(options.values.hasHeader);
    const skipEmptyRows = Boolean(options.values.skipEmptyRows);
    const alignment = String(options.values.alignment ?? 'left');
    const customAlignment = String(options.values.customAlignment ?? '').trim();
    const caption = String(options.values.caption ?? '').trim();
    const label = String(options.values.label ?? '').trim();
    const useBooktabs = Boolean(options.values.useBooktabs);
    const tableEnvironment = Boolean(options.values.tableEnvironment);

    // Collect input text
    const inputParts: string[] = [];
    for (const file of files) {
      inputParts.push(await readTextFromFile(file, options.onProgress, options.signal));
    }

    let combinedInput = inputParts.join('\n\n').trim();

    if (!combinedInput) {
      throw new Error(t('err.latexTableNoInput'));
    }

    let parsed: ParsedTable;

    if (inputFormat === 'markdown' || (inputFormat === 'auto' && combinedInput.trim().startsWith('|'))) {
      parsed = parseMarkdownTable(combinedInput);
    } else {
      const effectiveDelimiter = detectDelimiter(combinedInput, delimiter !== 'auto' ? delimiter : undefined);
      parsed = parseTable(combinedInput, {
        delimiter: effectiveDelimiter,
        hasHeader,
        skipEmptyRows
      });
    }

    if (parsed.headers.length === 0 && parsed.rows.length === 0) {
      throw new Error(t('err.latexTableEmpty'));
    }

    // Build alignment string
    let colAlignment: string;
    if (alignment === 'mixed' && customAlignment) {
      colAlignment = customAlignment.replace(/[^lcr|]/gi, '');
    } else {
      const alignChar = alignment === 'left' ? 'l' : alignment === 'center' ? 'c' : 'r';
      colAlignment = alignChar.repeat(parsed.headers.length);
    }

    const latex = generateLatexTable(parsed, {
      caption,
      label,
      alignment: colAlignment,
      useBooktabs,
      tableEnvironment
    });

    const previewLines = [
      t('prev.latexTableHeader'),
      t('prev.latexTableRows', { count: parsed.rows.length + (parsed.hasHeader ? 1 : 0) }),
      t('prev.latexTableCols', { count: parsed.headers.length }),
      '',
      latex
    ];

    return {
      summary: t('sum.latexTableGenerated', {
        rows: parsed.rows.length + (parsed.hasHeader ? 1 : 0),
        cols: parsed.headers.length
      }),
      previewText: previewLines.join('\n'),
      outputs: [
        {
          name: 'latex-table.tex',
          blob: new Blob([latex], { type: 'application/x-tex;charset=utf-8' })
        }
      ]
    };
  }
};