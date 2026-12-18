import { describe, expect, it } from 'vitest';
import { formatJsonText, jsonFormatTool } from './json-format';

const runOpts = (values: Record<string, string | boolean>) => ({
  values,
  onProgress: () => {},
  signal: new AbortController().signal
});

describe('jsonFormatTool', () => {
  it('formats and minifies nested structures, Unicode, escapes, booleans, null, and numbers', () => {
    const sample = {
      str: 'Hello "world" \\ 日本語',
      emptyObj: {},
      emptyArr: [],
      bools: [true, false],
      nothing: null,
      int: 9007199254740991,
      dec: 3.14159265,
      nested: { arr: [{ k: 1 }] }
    };
    const raw = JSON.stringify(sample);

    const pretty2 = formatJsonText(raw, 'pretty', '2');
    expect(pretty2.formatted).toContain('\n  "str":');
    expect(JSON.parse(pretty2.formatted)).toEqual(sample);

    const pretty4 = formatJsonText(raw, 'pretty', '4');
    expect(pretty4.formatted).toContain('\n    "str":');

    const prettyTab = formatJsonText(raw, 'pretty', 'tab');
    expect(prettyTab.formatted).toContain('\n\t"str":');

    const minified = formatJsonText(pretty2.formatted, 'minify', '2');
    expect(minified.formatted).toBe(raw);
    expect(JSON.parse(minified.formatted)).toEqual(sample);
  });

  it('rejects empty, whitespace-only, and malformed JSON without silent repair', () => {
    expect(() => formatJsonText('', 'pretty', '2')).toThrow();
    expect(() => formatJsonText('   \n\t  ', 'pretty', '2')).toThrow();
    expect(() => formatJsonText('{"a": 1,}', 'pretty', '2')).toThrow();
    expect(() => formatJsonText('{a: 1}', 'pretty', '2')).toThrow();
    expect(() => formatJsonText('[1, 2,, 3]', 'pretty', '2')).toThrow();
  });

  it('exports formatted.json via run()', async () => {
    const res = await jsonFormatTool.run([], runOpts({ mode: 'pretty', indent: '2', textInput: '{"ok":true}' }));
    expect(res.outputs[0].name).toBe('formatted.json');
    expect(await res.outputs[0].blob.text()).toBe('{\n  "ok": true\n}');
    expect(res.copyableItems?.[0]).toBe('{\n  "ok": true\n}');
  });
});

