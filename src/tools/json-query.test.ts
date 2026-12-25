import { describe, expect, it } from 'vitest';
import { jsonQueryTool, resolveJsonPath, formatJsonValue } from './json-query';

describe('json-query (logic)', () => {
  const json = {
    users: [
      { name: 'Ada', age: 36, active: true },
      { name: 'Bob', age: 42, active: false }
    ],
    settings: { theme: 'dark', lang: 'en' },
    meta: { count: 2, tags: ['a', 'b', 'c'] },
    nullVal: null,
    empty: {}
  };

  it('resolves nested object key', () => {
    const r = resolveJsonPath(json, 'settings.theme');
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBe('dark');
  });

  it('resolves array index', () => {
    const r = resolveJsonPath(json, 'users.0.name');
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBe('Ada');
  });

  it('resolves deep nesting', () => {
    const r = resolveJsonPath(json, 'users.1.age');
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBe(42);
  });

  it('resolves array element', () => {
    const r = resolveJsonPath(json, 'meta.tags.2');
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBe('c');
  });

  it('returns null value correctly', () => {
    const r = resolveJsonPath(json, 'nullVal');
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBe(null);
  });

  it('reports error for missing key', () => {
    const r = resolveJsonPath(json, 'settings.missing');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('not found');
  });

  it('reports error for out-of-bounds array index', () => {
    const r = resolveJsonPath(json, 'users.5.name');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('out of bounds');
  });

  it('reports error for traversing into primitive', () => {
    const r = resolveJsonPath(json, 'settings.theme.x');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('primitive');
  });

  it('rejects empty path', () => {
    const r = resolveJsonPath(json, '');
    expect(r.ok).toBe(false);
  });

  it('escapes dots in keys with backslash', () => {
    const jsonWithDottedKey = { 'file.name': 'readme.txt' };
    const r = resolveJsonPath(jsonWithDottedKey, 'file\\.name');
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBe('readme.txt');
  });

  it('formatJsonValue handles primitives', () => {
    expect(formatJsonValue('hello')).toBe('hello');
    expect(formatJsonValue(42)).toBe('42');
    expect(formatJsonValue(true)).toBe('true');
    expect(formatJsonValue(null)).toBe('null');
    expect(formatJsonValue(undefined)).toBe('undefined');
  });

  it('formatJsonValue handles objects/arrays', () => {
    const r = formatJsonValue({ a: 1, b: 2 });
    expect(r).toContain('"a": 1');
    expect(r).toContain('"b": 2');
    const arr = formatJsonValue([1, 2, 3]);
    expect(arr).toContain('1');
    expect(arr).toContain('2');
    expect(arr).toContain('3');
  });
});

describe('json-query (tool contract)', () => {
  it('runs with JSON input and path', async () => {
    const result = await jsonQueryTool.run([], {
      values: {
        jsonInput: '{"users":[{"name":"Ada","age":36}]}',
        jsonPath: 'users.0.name',
        defaultValue: ''
      },
      signal: undefined
    });
    expect(result.outputs.length).toBe(1);
    expect(result.previewText).toContain('Ada');
    expect(result.copyableItems).toContain('Ada');
  });

  it('returns default value when path not found', async () => {
    const result = await jsonQueryTool.run([], {
      values: {
        jsonInput: '{"a":1}',
        jsonPath: 'b.c',
        defaultValue: 'fallback'
      },
      signal: undefined
    });
    expect(result.summary).toContain('not found');
    expect(result.copyableItems).toContain('fallback');
  });

  it('reports invalid JSON', async () => {
    const result = await jsonQueryTool.run([], {
      values: { jsonInput: '{not json', jsonPath: 'a', defaultValue: '' },
      signal: undefined
    });
    expect(result.summary).toBe('JSON query failed');
    expect(result.outputs.length).toBe(0);
  });

  it('honours abort signal', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      jsonQueryTool.run([], { values: { jsonInput: '{}', jsonPath: 'a', defaultValue: '' }, signal: controller.signal })
    ).rejects.toThrow(/Abort|Cancelled/);
  });
});
