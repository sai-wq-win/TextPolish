import { describe, expect, it } from 'vitest';
import {
  jsonlConverterTool,
  jsonToJsonl,
  jsonlToJsonArray,
  validateJsonl
} from './jsonl-converter';

function jsonlFile(content: string): File {
  return new File([content], 'data.jsonl', { type: 'application/jsonl;charset=utf-8' });
}

function jsonFile(content: string): File {
  return new File([content], 'data.json', { type: 'application/json;charset=utf-8' });
}

describe('jsonl-converter (logic)', () => {
  it('converts JSON array to JSONL', () => {
    const result = jsonToJsonl('[{"a":1},{"b":2}]', { indent: 0, skipEmpty: true });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);
    expect(result.jsonl).toBe('{"a":1}\n{"b":2}');
    expect(result.recordCount).toBe(2);
  });

  it('converts JSONL to JSON array', () => {
    const result = jsonlToJsonArray('{"a":1}\n{"b":2}', { skipEmpty: true, ignoreMalformed: false });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);
    const parsed = JSON.parse(result.json);
    expect(parsed).toEqual([{ a: 1 }, { b: 2 }]);
    expect(result.recordCount).toBe(2);
  });

  it('validates JSONL', () => {
    const result = validateJsonl('{"a":1}\n{"b":2}', { skipEmpty: true });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);
    expect(result.valueCount).toBe(2);
  });

  it('rejects blank lines when skipEmpty is false', () => {
    const result = validateJsonl('{"a":1}\n\n{"b":2}', { skipEmpty: false });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('line 2');
  });

  it('handles CRLF line endings', () => {
    const result = jsonlToJsonArray('{"a":1}\r\n{"b":2}', { skipEmpty: true, ignoreMalformed: false });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);
    expect(JSON.parse(result.json)).toEqual([{ a: 1 }, { b: 2 }]);
  });

  it('reports exact line number for malformed line', () => {
    const result = jsonlToJsonArray('{"a":1}\n{bad json}\n{"c":3}', {
      skipEmpty: true,
      ignoreMalformed: false
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('line 2');
  });

  it('ignores malformed lines when ignoreMalformed is true', () => {
    const result = jsonlToJsonArray('{"a":1}\n{bad}\n{"c":3}', {
      skipEmpty: true,
      ignoreMalformed: true
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);
    const parsed = JSON.parse(result.json);
    expect(parsed).toEqual([{ a: 1 }, { c: 3 }]);
    expect(result.malformedLines).toEqual([2]);
  });

  it('rejects non-array JSON in json-to-jsonl mode', () => {
    const result = jsonToJsonl('{"not":"array"}', { indent: 0, skipEmpty: true });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('array');
  });

  it('handles Unicode and escaped characters', () => {
    const result = jsonToJsonl('[{"name":"José","city":"São Paulo"},{"note":"line\\nbreak"}]', {
      indent: 0,
      skipEmpty: true
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);
    const lines = result.jsonl.split('\n');
    expect(lines[0]).toContain('José');
    expect(lines[0]).toContain('São Paulo');
    expect(lines[1]).toContain('line\\nbreak');
  });

  it('rejects empty input', () => {
    const result = jsonToJsonl('', { indent: 0, skipEmpty: true });
    expect(result.ok).toBe(false);
  });

  it('handles empty JSON array', () => {
    const result = jsonToJsonl('[]', { indent: 0, skipEmpty: true });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);
    expect(result.jsonl).toBe('');
    expect(result.recordCount).toBe(0);
  });
});

describe('jsonl-converter (tool contract)', () => {
  it('requires exactly one file', async () => {
    const result = await jsonlConverterTool.run([], {
      values: { direction: 'json-to-jsonl', skipEmpty: 'true', ignoreMalformed: 'false', indent: '2' },
      signal: undefined
    });
    expect(result.outputs).toHaveLength(0);
  });

  it('converts JSON array file to JSONL', async () => {
    const result = await jsonlConverterTool.run([jsonFile('[{"x":1},{"y":2}]')], {
      values: { direction: 'json-to-jsonl', skipEmpty: 'true', ignoreMalformed: 'false', indent: '0' },
      signal: undefined
    });
    expect(result.outputs).toHaveLength(1);
    const text = await result.outputs[0].blob.text();
    expect(text).toBe('{"x":1}\n{"y":2}');
  });

  it('converts JSONL file to JSON array', async () => {
    const result = await jsonlConverterTool.run([jsonlFile('{"x":1}\n{"y":2}')], {
      values: { direction: 'jsonl-to-json', skipEmpty: 'true', ignoreMalformed: 'false', indent: '2' },
      signal: undefined
    });
    expect(result.outputs).toHaveLength(1);
    const text = await result.outputs[0].blob.text();
    const parsed = JSON.parse(text);
    expect(parsed).toEqual([{ x: 1 }, { y: 2 }]);
  });

  it('rejects invalid JSON input', async () => {
    const result = await jsonlConverterTool.run([jsonFile('{bad json')], {
      values: { direction: 'json-to-jsonl', skipEmpty: 'true', ignoreMalformed: 'false', indent: '2' },
      signal: undefined
    });
    expect(result.outputs).toHaveLength(0);
    expect(result.previewText).toContain('Invalid JSON');
  });

  it('honours abort signal', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      jsonlConverterTool.run([jsonFile('[]')], {
        values: { direction: 'json-to-jsonl', skipEmpty: 'true', ignoreMalformed: 'false', indent: '2' },
        signal: controller.signal
      })
    ).rejects.toThrow(/Abort|Cancelled/);
  });
});
