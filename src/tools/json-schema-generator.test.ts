import { describe, expect, it } from 'vitest';
import { jsonSchemaGeneratorTool, generateJsonSchema } from './json-schema-generator';

function ok<T extends { ok: boolean; error?: string }>(r: T): Extract<T, { ok: true }> {
  if (!r.ok) throw new Error(r.error ?? 'expected ok');
  return r as Extract<T, { ok: true }>;
}

describe('json-schema-generator', () => {
  it('infers an object schema with properties and required', () => {
    const r = ok(generateJsonSchema('{"name":"Ada","age":36}', { allowAdditional: true, nullable: false }));
    expect(r.schema.type).toBe('object');
    expect(r.schema.properties?.name.type).toBe('string');
    expect(r.schema.properties?.age.type).toBe('integer');
    expect(r.schema.required).toContain('name');
    expect(r.schema.required).toContain('age');
  });

  it('infers nested objects', () => {
    const r = ok(generateJsonSchema('{"address":{"city":"London"}}', { allowAdditional: true, nullable: false }));
    expect(r.schema.properties?.address.type).toBe('object');
    expect(r.schema.properties?.address.properties?.city.type).toBe('string');
  });

  it('infers arrays with item schema', () => {
    const r = ok(generateJsonSchema('{"tags":["a","b"]}', { allowAdditional: true, nullable: false }));
    expect(r.schema.properties?.tags.type).toBe('array');
    expect(r.schema.properties?.tags?.items?.type).toBe('string');
  });

  it('infers mixed array types', () => {
    const r = ok(generateJsonSchema('{"mixed":[1,"two"]}', { allowAdditional: true, nullable: false }));
    expect(Array.isArray(r.schema.properties?.mixed?.items?.type)).toBe(true);
  });

  it('marks null as nullable when enabled', () => {
    const r = ok(generateJsonSchema('{"x":null}', { allowAdditional: true, nullable: true }));
    expect(r.schema.properties?.x.nullable).toBe(true);
  });

  it('disallows additional properties when disabled', () => {
    const r = ok(generateJsonSchema('{"a":1}', { allowAdditional: false, nullable: false }));
    expect(r.schema.additionalProperties).toBe(false);
  });

  it('reports invalid JSON', () => {
    const r = generateJsonSchema('{not json', { allowAdditional: true, nullable: false });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.length).toBeGreaterThan(0);
    }
  });

  it('empty input reports invalid JSON', () => {
    const r = generateJsonSchema('', { allowAdditional: true, nullable: false });
    expect(r.ok).toBe(false);
  });

  it('tool.run produces an output file', async () => {
    const result = await jsonSchemaGeneratorTool.run([], {
      values: { jsonInput: '{"a":1}', allowAdditional: 'true', nullable: 'false' },
      signal: undefined
    });
    expect(result.outputs.length).toBe(1);
    expect(result.outputs[0].name).toBe('schema.json');
    expect(result.previewText).toContain('a');
  });

  it('honours abort signal', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(jsonSchemaGeneratorTool.run([], { values: { jsonInput: '{}' }, signal: controller.signal }))
      .rejects.toThrow(/Abort|Cancelled/);
  });
});
