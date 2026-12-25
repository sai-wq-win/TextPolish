import { throwIfAborted } from '../utils/pdf-utils';
import type { Tool } from './types';

/**
 * Resolve a dot-notation path against a JSON value.
 * Supports array indices (e.g. "users.0.name") and object keys.
 * Keys containing dots can be escaped with backslash (e.g. "file\.name").
 */
export function resolveJsonPath(value: unknown, path: string): { ok: true; value: unknown } | { ok: false; error: string } {
  if (!path || path.trim().length === 0) {
    return { ok: false, error: 'JSONPath is empty.' };
  }

  // Unescape backslash-escaped dots, then split on unescaped dots.
  const segments: string[] = [];
  let current = '';
  let i = 0;
  while (i < path.length) {
    const ch = path[i];
    if (ch === '\\' && i + 1 < path.length) {
      current += path[i + 1];
      i += 2;
    } else if (ch === '.') {
      segments.push(current);
      current = '';
      i++;
    } else {
      current += ch;
      i++;
    }
  }
  segments.push(current);

  let currentValue: unknown = value;
  for (const seg of segments) {
    throwIfAborted(undefined);
    if (currentValue === null || currentValue === undefined) {
      return { ok: false, error: `Path segment "${seg}" not found (parent is null/undefined).` };
    }
    if (Array.isArray(currentValue)) {
      const idx = Number(seg);
      if (!Number.isInteger(idx) || idx < 0 || idx >= currentValue.length) {
        return { ok: false, error: `Array index "${seg}" out of bounds (length ${currentValue.length}).` };
      }
      currentValue = currentValue[idx];
    } else if (typeof currentValue === 'object') {
      if (!(seg in currentValue)) {
        return { ok: false, error: `Key "${seg}" not found in object.` };
      }
      currentValue = (currentValue as Record<string, unknown>)[seg];
    } else {
      return { ok: false, error: `Cannot traverse into primitive value at segment "${seg}".` };
    }
  }

  return { ok: true, value: currentValue };
}

export function formatJsonValue(value: unknown): string {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export const jsonQueryTool: Tool = {
  id: 'json-query',
  name: 'JSON Query Extractor',
  accepts: ['.json', '.txt'],
  needs: 0,
  allowEmptyFiles: true,
  allowClear: true,
  desc: 'Extract values from JSON using dot-notation paths, with preview and export.',
  icon: '<path d="M8 10h.01M12 10h.01M16 10h.01M9 16H5l-7-7h14l-7 7ZM12 13l2 2 4-4"/>',

  optionFields: [
    {
      type: 'textarea',
      key: 'jsonInput',
      label: 'JSON input',
      defaultValue: '',
      placeholder: 'Paste JSON here to query locally…'
    },
    {
      type: 'text',
      key: 'jsonPath',
      label: 'JSONPath (dot-notation)',
      defaultValue: '',
      placeholder: 'e.g. users.0.name or settings.theme'
    },
    {
      type: 'text',
      key: 'defaultValue',
      label: 'Default value if path not found',
      defaultValue: '',
      placeholder: 'e.g. not found'
    }
  ],

  async run(files, options) {
    throwIfAborted(options.signal);
    let jsonInput = '';
    if (files.length > 0) {
      jsonInput = await (await import('../utils/format')).readTextFromFile(files[0], options.onProgress, options.signal);
    } else {
      jsonInput = String(options.values.jsonInput ?? '');
    }
    throwIfAborted(options.signal);

    const jsonPath = String(options.values.jsonPath ?? '');
    const defaultValue = String(options.values.defaultValue ?? '');

    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonInput);
    } catch (err) {
      return {
        summary: 'JSON query failed',
        previewText: `Invalid JSON: ${err instanceof Error ? err.message : String(err)}`,
        copyableItems: [],
        outputs: []
      };
    }
    throwIfAborted(options.signal);

    const resolved = resolveJsonPath(parsed, jsonPath);
    throwIfAborted(options.signal);

    if (!resolved.ok) {
      const fallback = defaultValue.length > 0 ? defaultValue : '';
      return {
        summary: 'Path not found',
        previewText: `${resolved.error}${fallback.length > 0 ? ` (using default: ${fallback})` : ''}`,
        copyableItems: fallback.length > 0 ? [fallback] : [],
        outputs: fallback.length > 0
          ? [{ name: 'query-result.txt', blob: new Blob([fallback], { type: 'text/plain;charset=utf-8' }) }]
          : []
      };
    }

    const formatted = formatJsonValue(resolved.value);
    const preview = formatted.length > 4000 ? `${formatted.slice(0, 4000)}\n…` : formatted;

    return {
      summary: `Extracted value at path "${jsonPath}"`,
      previewText: preview,
      copyableItems: [formatted],
      outputs: [
        {
          name: 'query-result.json',
          blob: new Blob([formatted], { type: 'application/json;charset=utf-8' })
        }
      ]
    };
  }
};
