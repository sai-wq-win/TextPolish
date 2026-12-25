import { t } from '../i18n';
import { throwIfAborted } from '../utils/pdf-utils';
import type { Tool } from './types';

const ABORT_EVERY_LINES = 500;

/** Try to parse a single line as JSON. Returns the parsed value or null. */
function tryParseJsonLine(line: string): { ok: true; value: unknown } | { ok: false; line: number; raw: string } | null {
  const trimmed = line.trim();
  if (trimmed.length === 0) return null; // blank line — caller decides
  try {
    return { ok: true, value: JSON.parse(trimmed) };
  } catch {
    return { ok: false, line: 0, raw: trimmed }; // line number filled by caller
  }
}

/**
 * Convert a JSON array of values to JSONL / NDJSON (one JSON value per line).
 * Honours AbortSignal every ABORT_EVERY_LINES values.
 */
export function jsonToJsonl(
  jsonText: string,
  opts: { indent?: number; skipEmpty?: boolean }
): {
  ok: true; jsonl: string; recordCount: number;
} | { ok: false; error: string } {
  throwIfAborted(undefined);
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch (err) {
    return {
      ok: false,
      error: `Invalid JSON: ${err instanceof Error ? err.message : String(err)}`
    };
  }
  if (!Array.isArray(parsed)) {
    return { ok: false, error: 'JSON input must be an array of values for json-to-jsonl conversion.' };
  }

  const indent = opts.indent !== undefined ? opts.indent : 2;
  const lines: string[] = [];
  let recordCount = 0;

  for (let i = 0; i < parsed.length; i++) {
    if (i % ABORT_EVERY_LINES === 0) throwIfAborted(undefined);
    const value = parsed[i];
    const serialized = indent > 0 ? JSON.stringify(value, null, indent) : JSON.stringify(value);
    lines.push(serialized);
    recordCount++;
  }

  return { ok: true, jsonl: lines.join('\n'), recordCount };
}

/**
 * Convert JSONL / NDJSON to a JSON array of values.
 * Processes line by line; honours AbortSignal every ABORT_EVERY_LINES lines.
 * Malformed lines are reported with exact 1-based line numbers.
 */
export function jsonlToJsonArray(
  jsonlText: string,
  opts: { skipEmpty?: boolean; ignoreMalformed?: boolean }
): {
  ok: true; json: string; recordCount: number; malformedLines: number[];
} | { ok: false; error: string } {
  throwIfAborted(undefined);
  const lines = jsonlText.split(/\r?\n/);
  const values: unknown[] = [];
  const malformedLines: number[] = [];
  let recordCount = 0;

  for (let i = 0; i < lines.length; i++) {
    if (i % ABORT_EVERY_LINES === 0) throwIfAborted(undefined);
    const line = lines[i];
    const trimmed = line.trim();

    if (trimmed.length === 0) {
      if (!opts.skipEmpty) {
        // Blank line counts as malformed unless skipping
        malformedLines.push(i + 1);
      }
      continue;
    }

    const result = tryParseJsonLine(line);
    if (result === null) continue;
    if (!result.ok) {
      const detailed = { ...result, line: i + 1 };
      if (opts.ignoreMalformed) {
        malformedLines.push(i + 1);
        continue;
      }
      return {
        ok: false,
        error: `Malformed JSON on line ${detailed.line}: ${detailed.raw.slice(0, 120)}${detailed.raw.length > 120 ? '…' : ''}`
      };
    }
    values.push(result.ok ? result.value : null);
    recordCount++;
  }

  return {
    ok: true,
    json: JSON.stringify(values, null, 2),
    recordCount,
    malformedLines
  };
}

/**
 * Validate that a JSONL string consists of one valid JSON value per line
 * (blank lines optionally allowed). Used as a pre-flight check.
 */
export function validateJsonl(jsonlText: string, opts: { skipEmpty?: boolean }): {
  ok: true; lineCount: number; valueCount: number;
} | { ok: false; error: string } {
  throwIfAborted(undefined);
  const lines = jsonlText.split(/\r?\n/);
  let valueCount = 0;
  let lineCount = 0;

  for (let i = 0; i < lines.length; i++) {
    if (i % ABORT_EVERY_LINES === 0) throwIfAborted(undefined);
    lineCount++;
    const trimmed = lines[i].trim();
    if (trimmed.length === 0) {
      if (!opts.skipEmpty) {
        return { ok: false, error: `Blank line found on line ${i + 1}. Enable "Skip empty lines" to ignore.` };
      }
      continue;
    }
    const result = tryParseJsonLine(lines[i]);
    if (result === null || !result.ok) {
      return {
        ok: false,
        error: `Line ${i + 1} is not valid JSON: ${(result as { raw?: string }).raw?.slice(0, 120) ?? trimmed}`
      };
    }
    valueCount++;
  }

  return { ok: true, lineCount, valueCount };
}

export const jsonlConverterTool: Tool = {
  id: 'jsonl-converter',
  name: 'JSONL / NDJSON Converter',
  accepts: ['.json', '.jsonl', '.ndjson', '.txt'],
  needs: 0,
  maxFiles: 1,
  allowEmptyFiles: true,
  allowClear: true,
  desc: 'Convert between JSON arrays and JSONL/NDJSON (one JSON value per line) with line-by-line validation.',
  icon: '<path d="M3 4h18v2H3V4zm0 4h18v2H3V8zm0 4h18v2H3v-2z"/><path d="M7 16h4v4H7zM13 16h4v4h-4z"/>',

  optionFields: [
    {
      type: 'textarea',
      key: 'textInput',
      label: 'JSON or JSONL input (optional if a file is selected)',
      defaultValue: '',
      placeholder: '[{"a":1},{"b":2}] or {"a":1}\n{"b":2}'
    },
    {
      type: 'select',
      key: 'direction',
      label: 'Conversion direction',
      defaultValue: 'json-to-jsonl',
      choices: [
        { value: 'json-to-jsonl', label: 'JSON array → JSONL' },
        { value: 'jsonl-to-json', label: 'JSONL → JSON array' }
      ]
    },
    {
      type: 'checkbox',
      key: 'skipEmpty',
      label: 'Skip empty lines',
      defaultValue: true
    },
    {
      type: 'checkbox',
      key: 'ignoreMalformed',
      label: 'Ignore malformed lines (JSONL → JSON only)',
      defaultValue: false
    },
    {
      type: 'number',
      key: 'indent',
      label: 'JSON indentation (spaces)',
      defaultValue: '2',
      placeholder: 'e.g. 2',
      min: 0
    }
  ],

  async run(files, options) {
    throwIfAborted(options.signal);
    let source: string;
    if (files.length > 0) {
      const file = files[0];
      const buffer = await file.arrayBuffer();
      throwIfAborted(options.signal);
      source = new TextDecoder().decode(buffer);
    } else {
      source = String(options.values.textInput ?? '');
    }
    throwIfAborted(options.signal);

    if (!source.trim()) {
      return {
        summary: t('tool.jsonl-converter.name'),
        previewText: t('empty.noInput'),
        copyableItems: [],
        outputs: []
      };
    }

    const direction = String(options.values.direction ?? 'json-to-jsonl');
    const skipEmpty = options.values.skipEmpty !== false;
    const ignoreMalformed = options.values.ignoreMalformed === true;
    const indent = Number(String(options.values.indent ?? '2'));
    const indentSpaces = Number.isFinite(indent) ? indent : 2;

    if (direction === 'json-to-jsonl') {
      const result = jsonToJsonl(source, { indent: indentSpaces, skipEmpty });
      if (!result.ok) {
        return {
          summary: 'JSONL conversion failed',
          previewText: result.error,
          copyableItems: [],
          outputs: []
        };
      }
      throwIfAborted(options.signal);
      const preview = result.jsonl.length > 4000 ? `${result.jsonl.slice(0, 4000)}\n…` : result.jsonl;
      return {
        summary: `Converted ${result.recordCount} record(s) to JSONL`,
        previewText: preview,
        copyableItems: [result.jsonl],
        outputs: [
          {
            name: 'converted.jsonl',
            blob: new Blob([result.jsonl], { type: 'application/jsonl;charset=utf-8' })
          }
        ]
      };
    }

    // jsonl-to-json
    const result = jsonlToJsonArray(source, { skipEmpty, ignoreMalformed });
    if (!result.ok) {
      return {
        summary: 'JSONL conversion failed',
        previewText: result.error,
        copyableItems: [],
        outputs: []
      };
    }
    throwIfAborted(options.signal);
    const malformedNote =
      result.malformedLines.length > 0
        ? `\nSkipped ${result.malformedLines.length} malformed line(s): ${result.malformedLines.join(', ')}`
        : '';
    const preview = result.json.length > 4000 ? `${result.json.slice(0, 4000)}\n…` : result.json;
    return {
      summary: `Converted ${result.recordCount} record(s) from JSONL`,
      previewText: preview + malformedNote,
      copyableItems: [result.json],
      outputs: [
        {
          name: 'converted.json',
          blob: new Blob([result.json], { type: 'application/json;charset=utf-8' })
        }
      ]
    };
  }
};
