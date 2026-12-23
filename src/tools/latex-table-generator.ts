import { t } from '../i18n';
import { readTextFromFile } from '../utils/format';
import type { Tool } from './types';
import { UserInputError } from '../utils/pdf-utils';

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

function parseDelimitedText(text: string, delimiter: string, skipEmptyRows: boolean): string[][] {
  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rows: string[][] = [];
  let row: string[] = [];
  let current = '';
  let inQuotes = false;
  let i = 0;

  while (i < normalized.length) {
    const char = normalized[i];

    if (char === '"') {
      if (inQuotes && i + 1 < normalized.length && normalized[i + 1] === '"') {
        current += '"';
        i += 2;
        continue;
      }
      inQuotes = !inQuotes;
      i++;
      continue;
    }

    if (char === delimiter && !inQuotes) {
      row.push(current);
      current = '';
      i++;
      continue;
    }

    if (char === '\n' && !inQuotes) {
      row.push(current);
      const isEmptyRow = row.every(cell => cell.trim().length === 0);
      if (!skipEmptyRows || !isEmptyRow) {
        rows.push(row);
      }
      row = [];
      current = '';
      i++;
      continue;
    }

    current += char;
    i++;
  }

  if (current.length > 0 || row.length > 0) {
    row.push(current);
    const isEmptyRow = row.every(cell => cell.trim().length === 0);
    if (!skipEmptyRows || !isEmptyRow) {
      rows.push(row);
    }
  }

  return rows;
}

function parseTable(text: string, options: ParseOptions): ParsedTable {
  const allRows = parseDelimitedText(text, options.delimiter, options.skipEmptyRows);

  if (allRows.length === 0) {
    return { headers: [], rows: [], hasHeader: false };
  }

  // Normalize row lengths
  const maxCols = Math.max(...allRows.map(r => r.length));
  for (const row of allRows) {
    while (row.length < maxCols) row.push('');
  }

  // Validate: reject input that doesn't look like a table
  // Check if the detected delimiter actually appears in the text
  const delimiter = options.delimiter;
  const delimiterActuallyPresent = delimiter === '\t' ? text.includes('\t') :
    delimiter === ';' ? text.includes(';') :
    delimiter === '|' ? text.includes('|') :
    text.includes(',');
  
  // If there's only one row and one column, and the delimiter isn't actually present, it's likely not a table
  if (maxCols === 1 && allRows.length === 1 && !delimiterActuallyPresent) {
    throw new UserInputError(t('err.latexTableEmpty'));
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

const TABLE_LATEX_MAP: Record<string, string> = {
  '\\': '\\textbackslash{}',
  '~': '\\textasciitilde{}',
  '^': '\\textasciicircum{}',
  '_': '\\_',
  '&': '\\&',
  '%': '\\%',
  '$': '\\$',
  '#': '\\#',
  '{': '\\{',
  '}': '\\}',
  '"': "''"
};

function escapeLatex(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    out += TABLE_LATEX_MAP[ch] ?? ch;
  }
  return out;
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
  
  // Parse alignment string, preserving vertical separators
  // Support both original alignment options ('left', 'center', 'right', 'mixed')
  // and expanded column specs ('ll', 'cc', 'rr', 'lcr', 'l|c|r', etc.)
  let colSpec: string;
  const normalizedAlign = alignment.toLowerCase();
  const isExpandedColSpec = /^[lcr|]+$/.test(normalizedAlign) && !['left', 'center', 'right', 'mixed'].includes(normalizedAlign);
  
  if (normalizedAlign.includes('|') || /[lcr]\|/.test(normalizedAlign)) {
    // Custom alignment with potential vertical separators (e.g., "l|c|r")
    // Validate: only l, c, r, | allowed
    if (!/^[lcr|]+$/.test(normalizedAlign)) {
      throw new UserInputError(t('err.latexTableInvalidAlignment'));
    }
    // Count alignment characters (excluding |)
    const alignmentChars = normalizedAlign.split('').filter(c => c !== '|');
    if (alignmentChars.length !== colCount) {
      throw new UserInputError(t('err.latexTableAlignmentCount', { expected: colCount, actual: alignmentChars.length }));
    }
    colSpec = normalizedAlign;
  } else if (isExpandedColSpec) {
    // Already expanded column spec (e.g., 'll', 'cc', 'rr', 'lcr')
    // Validate length matches column count
    if (normalizedAlign.length !== colCount) {
      throw new UserInputError(t('err.latexTableAlignmentCount', { expected: colCount, actual: normalizedAlign.length }));
    }
    colSpec = normalizedAlign;
  } else if (normalizedAlign) {
    // Simple alignment: repeat the character for each column
    const alignChar = normalizedAlign === 'center' ? 'c' : normalizedAlign === 'right' ? 'r' : 'l';
    colSpec = alignChar.repeat(colCount);
  } else {
    colSpec = 'l'.repeat(colCount);
  }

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
    if (useBooktabs && i === rows.length - 1) {
      lines.push('  \\midrule');
    } else if (!useBooktabs && i === rows.length - 1) {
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

/**
 * Parse a Markdown table line, handling escaped pipes (\|)
 */
function parseMarkdownLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let escaped = false;
  
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    
    if (escaped) {
      current += char;
      escaped = false;
      continue;
    }
    
    if (char === '\\' && i + 1 < line.length && line[i + 1] === '|') {
      escaped = true;
      continue;
    }
    
    if (char === '|') {
      cells.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  
  cells.push(current.trim());
  return cells;
}

function parseMarkdownTable(text: string): ParsedTable {
  const lines = text.split('\n')
    .map(l => l.trim())
    .filter(l => l.startsWith('|') && l.endsWith('|'));

  if (lines.length < 2) {
    return { headers: [], rows: [], hasHeader: false };
  }

  // Parse header using escaped-pipe-aware parsing
  const headerLine = lines[0];
  const headers = parseMarkdownLine(headerLine.slice(1, -1));

  // Check for separator line
  let startRow = 1;
  const separatorLine = lines[1];
  const isSeparator = /^\|?[\s\-\:|]+\|?$/.test(separatorLine);

  if (isSeparator) {
    startRow = 2;
  }

  const rows: string[][] = [];
  for (let i = startRow; i < lines.length; i++) {
    const cells = parseMarkdownLine(lines[i].slice(1, -1));
    rows.push(cells);
  }

  const maxCols = Math.max(headers.length, ...rows.map(r => r.length));
  while (headers.length < maxCols) headers.push(`Column ${headers.length + 1}`);
  for (const row of rows) {
    while (row.length < maxCols) row.push('');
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
      throw new UserInputError(t('err.latexTableNoInput'));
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
      throw new UserInputError(t('err.latexTableEmpty'));
    }

    // Build alignment string for generator
    let alignmentForGenerator: string;
    if (alignment === 'mixed' && customAlignment) {
      // Parse custom alignment preserving vertical separators, validate characters
      const validAlignChars = /^[lcr|]+$/i;
      if (!validAlignChars.test(customAlignment)) {
        throw new UserInputError(t('err.latexTableInvalidAlignment'));
      }
      // Validate column count matches
      const alignmentChars = customAlignment.split('').filter(c => c !== '|');
      if (alignmentChars.length !== parsed.headers.length) {
        throw new UserInputError(t('err.latexTableAlignmentCount', { expected: parsed.headers.length, actual: alignmentChars.length }));
      }
      alignmentForGenerator = customAlignment.toLowerCase();  // Pass normalized custom alignment to generator
    } else {
      alignmentForGenerator = alignment;  // Pass original alignment option
    }

    const latex = generateLatexTable(parsed, {
      caption,
      label,
      alignment: alignmentForGenerator,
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