import { throwIfAborted } from '../utils/pdf-utils';
import type { Tool } from './types';

type JsonSchema = {
  type?: string | string[];
  title?: string;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  items?: JsonSchema;
  additionalProperties?: boolean;
  nullable?: boolean;
  enum?: string[];
  default?: unknown;
  description?: string;
};

function inferSchema(value: unknown, options: { allowAdditional: boolean; nullable: boolean }): JsonSchema {
  const schema: JsonSchema = {};

  if (value === null) {
    schema.type = 'null';
    if (options.nullable) schema.nullable = true;
    return schema;
  }
  if (Array.isArray(value)) {
    schema.type = 'array';
    if (value.length > 0) {
      const itemSchemas = value.map(v => inferSchema(v, options));
      schema.items = mergeSchemas(itemSchemas);
    } else {
      schema.items = { type: 'object' };
    }
    return schema;
  }
  if (typeof value === 'object') {
    schema.type = 'object';
    schema.properties = {};
    schema.required = [];
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      schema.properties![key] = inferSchema(val, options);
      schema.required!.push(key);
    }
    schema.additionalProperties = options.allowAdditional;
    return schema;
  }
  if (typeof value === 'string') {
    schema.type = 'string';
  } else if (typeof value === 'number') {
    schema.type = Number.isInteger(value) ? 'integer' : 'number';
  } else if (typeof value === 'boolean') {
    schema.type = 'boolean';
  } else {
    schema.type = 'string';
  }
  return schema;
}

function mergeSchemas(schemas: JsonSchema[]): JsonSchema {
  const merged: JsonSchema = {};
  if (schemas.length === 0) {
    merged.type = 'object';
    return merged;
  }
  const types = schemas.map(s => s.type).filter((t): t is string => typeof t === 'string');
  const unique = Array.from(new Set(types));
  if (unique.length === 1) merged.type = unique[0];
  else if (unique.length > 1) merged.type = unique;
  else merged.type = 'object';
  const hasNull = schemas.some(s => s.type === 'null' || (Array.isArray(s.type) && s.type.includes('null')));
  if (hasNull) merged.nullable = true;
  return merged;
}

export function generateJsonSchema(sample: string, options: { allowAdditional: boolean; nullable: boolean }): { ok: true; schema: JsonSchema } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(sample);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Invalid JSON';
    return { ok: false, error: msg };
  }
  return { ok: true, schema: inferSchema(parsed, options) };
}

export const jsonSchemaGeneratorTool: Tool = {
  id: 'json-schema-generator',
  name: 'JSON Schema Generator',
  accepts: ['.json', '.txt'],
  needs: 0,
  allowEmptyFiles: true,
  allowClear: true,
  desc: 'Infer JSON Schema from sample JSON with nested objects, arrays, and nullable handling.',
  icon: '<path d="M8 10h.01M12 10h.01M16 10h.01M9 16H5l-7-7h14l-7 7ZM12 13l2 2 4-4"/>',

  optionFields: [
    {
      type: 'textarea',
      key: 'jsonInput',
      label: 'JSON sample',
      defaultValue: '',
      placeholder: 'Paste a JSON sample here to infer its schema locally…'
    },
    {
      type: 'checkbox',
      key: 'allowAdditional',
      label: 'Allow additional properties',
      defaultValue: true
    },
    {
      type: 'checkbox',
      key: 'nullable',
      label: 'Mark null values as nullable',
      defaultValue: false
    }
  ],

  async run(files, options) {
    throwIfAborted(options.signal);
    let sample = '';
    if (files.length > 0) {
      sample = await (await import('../utils/format')).readTextFromFile(files[0], options.onProgress, options.signal);
    } else {
      sample = String(options.values.jsonInput ?? '');
    }
    throwIfAborted(options.signal);

    const allowAdditional = Boolean(options.values.allowAdditional);
    const nullable = Boolean(options.values.nullable);

    const result = generateJsonSchema(sample, { allowAdditional, nullable });
    throwIfAborted(options.signal);

    if (!result.ok) {
      return {
        summary: 'JSON Schema generation failed',
        previewText: `Invalid JSON: ${result.error}`,
        copyableItems: [],
        outputs: []
      };
    }

    const schema = JSON.stringify(result.schema, null, 2);
    const preview = schema.length > 4000 ? `${schema.slice(0, 4000)}\n…` : schema;
    return {
      summary: `JSON Schema inferred (${schema.length} bytes).`,
      previewText: preview || '(empty)',
      copyableItems: [schema],
      outputs: [
        {
          name: 'schema.json',
          blob: new Blob([schema], { type: 'application/schema+json;charset=utf-8' })
        }
      ]
    };
  }
};
