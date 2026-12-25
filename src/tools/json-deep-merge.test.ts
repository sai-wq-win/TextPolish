import { describe, expect, it } from 'vitest';
import { jsonDeepMergeTool, deepMergeJson } from './json-deep-merge';

function jsonFile(content: string): File {
  return new File([content], 'data.json', { type: 'application/json;charset=utf-8' });
}

describe('json-deep-merge (logic)', () => {
  it('merges nested objects (right-wins)', () => {
    const result = deepMergeJson(
      '{"a":1,"b":{"x":10,"y":20}}',
      '{"b":{"y":30,"z":40},"c":3}',
      { arrayStrategy: 'replace', conflictPriority: 'right-wins', sortKeys: false, indent: 0 }
    );
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);
    const parsed = JSON.parse(result.merged);
    expect(parsed).toEqual({ a: 1, b: { x: 10, y: 30, z: 40 }, c: 3 });
  });

  it('left-wins keeps existing values', () => {
    const result = deepMergeJson(
      '{"a":1,"b":{"x":10,"y":20}}',
      '{"b":{"y":99},"c":3}',
      { arrayStrategy: 'replace', conflictPriority: 'left-wins', sortKeys: false, indent: 0 }
    );
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);
    const parsed = JSON.parse(result.merged);
    expect(parsed).toEqual({ a: 1, b: { x: 10, y: 20 }, c: 3 });
  });

  it('array replace strategy', () => {
    const result = deepMergeJson(
      '{"items":[1,2]}',
      '{"items":[3,4]}',
      { arrayStrategy: 'replace', conflictPriority: 'right-wins', sortKeys: false, indent: 0 }
    );
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);
    expect(JSON.parse(result.merged)).toEqual({ items: [3, 4] });
  });

  it('array concat strategy', () => {
    const result = deepMergeJson(
      '{"items":[1,2]}',
      '{"items":[3,4]}',
      { arrayStrategy: 'concat', conflictPriority: 'right-wins', sortKeys: false, indent: 0 }
    );
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);
    expect(JSON.parse(result.merged)).toEqual({ items: [1, 2, 3, 4] });
  });

  it('array unique strategy deduplicates by deep equality', () => {
    const result = deepMergeJson(
      '{"items":[1,2,{"a":1}]}',
      '{"items":[2,3,{"a":1}]}',
      { arrayStrategy: 'unique', conflictPriority: 'right-wins', sortKeys: false, indent: 0 }
    );
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);
    const parsed = JSON.parse(result.merged);
    expect(parsed.items).toEqual([1, 2, { a: 1 }, 3]);
  });

  it('null overrides existing value (right-wins)', () => {
    const result = deepMergeJson(
      '{"a":{"b":1}}',
      '{"a":null}',
      { arrayStrategy: 'replace', conflictPriority: 'right-wins', sortKeys: false, indent: 0 }
    );
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);
    expect(JSON.parse(result.merged)).toEqual({ a: null });
  });

  it('sorts keys alphabetically', () => {
    const result = deepMergeJson(
      '{"z":1,"a":2}',
      '{"m":3}',
      { arrayStrategy: 'replace', conflictPriority: 'right-wins', sortKeys: true, indent: 0 }
    );
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);
    const parsed = JSON.parse(result.merged);
    expect(Object.keys(parsed)).toEqual(['a', 'm', 'z']);
  });

  it('blocks prototype pollution via __proto__', () => {
    const result = deepMergeJson(
      '{"safe":true}',
      '{"__proto__":{"polluted":true}}',
      { arrayStrategy: 'replace', conflictPriority: 'right-wins', sortKeys: false, indent: 0 }
    );
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);
    const parsed = JSON.parse(result.merged);
    expect(parsed).toEqual({ safe: true });
    // Critical: Object.prototype must NOT be polluted
    expect(({} as any).polluted).toBeUndefined();
  });

  it('blocks prototype pollution via constructor', () => {
    const result = deepMergeJson(
      '{"safe":true}',
      '{"constructor":{"prototype":{"polluted":true}}}',
      { arrayStrategy: 'replace', conflictPriority: 'right-wins', sortKeys: false, indent: 0 }
    );
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);
    const parsed = JSON.parse(result.merged);
    expect(parsed.safe).toBe(true);
    expect(({} as any).polluted).toBeUndefined();
  });

  it('blocks prototype pollution via prototype key', () => {
    const result = deepMergeJson(
      '{"safe":true}',
      '{"prototype":{"polluted":true}}',
      { arrayStrategy: 'replace', conflictPriority: 'right-wins', sortKeys: false, indent: 0 }
    );
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);
    const parsed = JSON.parse(result.merged);
    expect(parsed).toEqual({ safe: true });
    expect(({} as any).polluted).toBeUndefined();
  });

  it('rejects invalid left JSON', () => {
    const result = deepMergeJson('{bad', '{"a":1}', {
      arrayStrategy: 'replace', conflictPriority: 'right-wins', sortKeys: false, indent: 0
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('Left input');
  });

  it('rejects invalid right JSON', () => {
    const result = deepMergeJson('{"a":1}', '{bad', {
      arrayStrategy: 'replace', conflictPriority: 'right-wins', sortKeys: false, indent: 0
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('Right input');
  });

  it('rejects non-object left input', () => {
    const result = deepMergeJson('[1,2]', '{"a":1}', {
      arrayStrategy: 'replace', conflictPriority: 'right-wins', sortKeys: false, indent: 0
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('object');
  });

  it('rejects non-object right input', () => {
    const result = deepMergeJson('{"a":1}', '[1,2]', {
      arrayStrategy: 'replace', conflictPriority: 'right-wins', sortKeys: false, indent: 0
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('object');
  });

  it('handles empty objects', () => {
    const result = deepMergeJson('{}', '{}', {
      arrayStrategy: 'replace', conflictPriority: 'right-wins', sortKeys: false, indent: 0
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);
    expect(JSON.parse(result.merged)).toEqual({});
  });

  it('rejects depth beyond guard', () => {
    // Build deeply nested JSON
    let left = '{"a":1}';
    let right = '{"a":1}';
    for (let i = 0; i < 101; i++) {
      left = `{"x":${left}}`;
      right = `{"x":${right}}`;
    }
    const result = deepMergeJson(left, right, {
      arrayStrategy: 'replace', conflictPriority: 'right-wins', sortKeys: false, indent: 0
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('depth');
  });
});

describe('json-deep-merge (tool contract)', () => {
  it('requires exactly two files', async () => {
    const result = await jsonDeepMergeTool.run([jsonFile('{}')], {
      values: { arrayStrategy: 'replace', conflictPriority: 'right-wins', sortKeys: 'false', indent: '2' },
      signal: undefined
    });
    expect(result.outputs).toHaveLength(0);
    expect(result.previewText).toContain('exactly two');
  });

  it('merges two JSON files', async () => {
    const result = await jsonDeepMergeTool.run(
      [jsonFile('{"a":1,"b":{"x":10}}'), jsonFile('{"b":{"y":20}}')],
      {
        values: { arrayStrategy: 'replace', conflictPriority: 'right-wins', sortKeys: 'false', indent: '2' },
        signal: undefined
      }
    );
    expect(result.outputs).toHaveLength(1);
    const text = await result.outputs[0].blob.text();
    const parsed = JSON.parse(text);
    expect(parsed).toEqual({ a: 1, b: { x: 10, y: 20 } });
  });

  it('reports prototype pollution blocked in preview', async () => {
    const result = await jsonDeepMergeTool.run(
      [jsonFile('{"safe":true}'), jsonFile('{"__proto__":{"polluted":true}}')],
      {
        values: { arrayStrategy: 'replace', conflictPriority: 'right-wins', sortKeys: 'false', indent: '0' },
        signal: undefined
      }
    );
    expect(result.outputs).toHaveLength(1);
    const text = await result.outputs[0].blob.text();
    expect(text).not.toContain('__proto__');
    expect(text).toContain('"safe":true');
  });

  it('honours abort signal', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      jsonDeepMergeTool.run([jsonFile('{}'), jsonFile('{}')], {
        values: { arrayStrategy: 'replace', conflictPriority: 'right-wins', sortKeys: 'false', indent: '2' },
        signal: controller.signal
      })
    ).rejects.toThrow(/Abort|Cancelled/);
  });
});
