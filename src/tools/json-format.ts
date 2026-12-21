import { t } from '../i18n';
import { readTextFromFile } from '../utils/format';
import type { Tool } from './types';

export type JsonFormatMode = 'pretty' | 'minify' | 'validate';
export type JsonIndent = '2' | '4' | 'tab';

export interface JsonFormatResult {
  formatted: string;
  summaryType: string;
  sizeBytes: number;
}

function extractJsonErrorDetail(err: unknown, source: string): string {
  const msg = err instanceof Error ? err.message : String(err);
  const posMatch = /position\s+(\d+)/i.exec(msg);
  if (posMatch) {
    const offset = Math.min(Number(posMatch[1]), source.length);
    const before = source.slice(0, offset);
    const lines = before.split('\n');
    const line = lines.length;
    const col = (lines[lines.length - 1]?.length ?? 0) + 1;
    return `${msg} (line ${line}, column ${col})`;
  }
  return msg;
}

function describeJsonValue(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return `Array(${value.length})`;
  if (typeof value === 'object') return `Object(${Object.keys(value as Record<string, unknown>).length} keys)`;
  return typeof value;
}

export function formatJsonText(
  source: string,
  mode: JsonFormatMode,
  indent: JsonIndent
): JsonFormatResult {
  if (!source.trim()) {
    throw new Error(t('err.jsonNoInput'));
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch (err) {
    throw new Error(t('err.jsonInvalid', { detail: extractJsonErrorDetail(err, source) }));
  }

  const indentValue = indent === 'tab' ? '\t' : Number(indent);
  const formatted =
    mode === 'minify' ? JSON.stringify(parsed) : JSON.stringify(parsed, null, indentValue);

  return {
    formatted,
    summaryType: describeJsonValue(parsed),
    sizeBytes: new TextEncoder().encode(formatted).byteLength
  };
}

export const jsonFormatTool: Tool = {
  id: 'json-format',
  name: 'JSON Formatter & Validator',
  accepts: ['.json', '.txt'],
  needs: 0,
  allowEmptyFiles: true,
  allowClear: true,
  surface: 'workbench',
  desc: 'Format, minify, and validate JSON locally without modifying values',
  icon: '<path d="M8 3H6a2 2 0 0 0-2 2v3a2 2 0 0 1-2 2 2 2 0 0 1 2 2v3a2 2 0 0 0 2 2h2"/><path d="M16 3h2a2 2 0 0 1 2 2v3a2 2 0 0 0 2 2 2 2 0 0 0-2 2v3a2 2 0 0 1-2 2h-2"/>',
  async mountWorkbench(host) {
    const { mountDataWorkbench } = await import('../workbench/data-workbench-view');
    return mountDataWorkbench(host, 'json-format');
  },
  optionFields: [
    {
      type: 'select',
      key: 'mode',
      label: 'Action',
      defaultValue: 'pretty',
      choices: [
        { value: 'pretty', label: 'Pretty-print' },
        { value: 'minify', label: 'Minify' },
        { value: 'validate', label: 'Validate only' }
      ]
    },
    {
      type: 'select',
      key: 'indent',
      label: 'Indentation (for Pretty-print / Validate)',
      defaultValue: '2',
      choices: [
        { value: '2', label: '2 spaces' },
        { value: '4', label: '4 spaces' },
        { value: 'tab', label: 'Tab' }
      ]
    },
    {
      type: 'textarea',
      key: 'textInput',
      label: 'JSON input (optional if a .json or .txt file is selected)',
      defaultValue: '',
      placeholder: '{\n  "name": "TextPolish",\n  "local": true\n}'
    }
  ],

  async run(files, options) {
    const mode = (String(options.values.mode ?? 'pretty') as JsonFormatMode) || 'pretty';
    const indent = (String(options.values.indent ?? '2') as JsonIndent) || '2';
    const textInput = String(options.values.textInput ?? '');

    let source = '';
    if (files.length > 0) {
      source = await readTextFromFile(files[0], options.onProgress, options.signal);
    } else {
      source = textInput;
    }

    const res = formatJsonText(source, mode, indent);
    const previewBody =
      res.formatted.length > 12000 ? `${res.formatted.slice(0, 12000)}\n…` : res.formatted;
    const outputName = mode === 'minify' ? 'formatted.min.json' : 'formatted.json';

    return {
      summary:
        mode === 'validate'
          ? t('sum.jsonValid', { type: res.summaryType })
          : t('sum.jsonFormatted', { type: res.summaryType, bytes: res.sizeBytes }),
      previewText: [
        t('prev.jsonHeader', { type: res.summaryType, bytes: res.sizeBytes }),
        '',
        previewBody
      ].join('\n'),
      copyableItems: [res.formatted],
      outputs: [
        {
          name: outputName,
          blob: new Blob([res.formatted], { type: 'application/json;charset=utf-8' })
        }
      ]
    };
  }
};
