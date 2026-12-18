import { describe, expect, it } from 'vitest';
import { convertYamlAndJson, parseYamlSubset, yamlJsonTool } from './yaml-json';

const runOpts = (values: Record<string, string | boolean>) => ({
  values,
  onProgress: () => {},
  signal: new AbortController().signal
});

describe('yamlJsonTool', () => {
  it('converts valid YAML mappings, sequences, nested objects, scalars, Unicode, and multiline strings to JSON', () => {
    const yaml = [
      '# Comment',
      'name: "TextPolish 日本語"',
      'count: 42',
      'ratio: 3.5',
      'active: true',
      'empty: null',
      'tags: [alpha, "beta:2", 3]',
      'notes: |',
      '  line one',
      '  line two',
      'items:',
      '  - id: 1',
      '    label: first',
      '  - id: 2',
      '    label: second'
    ].join('\n');

    const json = convertYamlAndJson(yaml, 'yaml-to-json');
    const parsed = JSON.parse(json);
    expect(parsed).toEqual({
      name: 'TextPolish 日本語',
      count: 42,
      ratio: 3.5,
      active: true,
      empty: null,
      tags: ['alpha', 'beta:2', 3],
      notes: 'line one\nline two\n',
      items: [
        { id: 1, label: 'first' },
        { id: 2, label: 'second' }
      ]
    });

    const backToYaml = convertYamlAndJson(json, 'json-to-yaml');
    expect(parseYamlSubset(backToYaml)).toEqual(parsed);
  });

  it('rejects empty input, malformed YAML/JSON, tab indentation, and unsupported constructs', () => {
    expect(() => convertYamlAndJson('   ', 'yaml-to-json')).toThrow();
    expect(() => convertYamlAndJson('{bad}', 'json-to-yaml')).toThrow();
    expect(() => parseYamlSubset('a:\n\tb: 1')).toThrow(/tab/i);
    expect(() => parseYamlSubset('base: &ref\n  a: 1')).toThrow(/anchors/i);
    expect(() => parseYamlSubset('alias: *ref')).toThrow(/aliases/i);
    expect(() => parseYamlSubset('<<: *base')).toThrow(/merge key/i);
    expect(() => parseYamlSubset('val: !custom foo')).toThrow(/custom tags/i);
    expect(() => parseYamlSubset('a: 1\n---\nb: 2')).toThrow(/multi-document/i);
    expect(() => parseYamlSubset('a: 1\n...\nb: 2')).toThrow(/document-end/i);
    expect(() => parseYamlSubset('text: |0\n  hi')).toThrow(/syntax/i);
  });

  it('handles document-end (...) with comments/blanks and block scalar indentation/chomping indicators', () => {
    const withEnd = parseYamlSubset('---\na: 1\n...\n# trailing comment\n\n');
    expect(withEnd).toEqual({ a: 1 });

    const block = parseYamlSubset([
      'lit2: |2',
      '    indented two',
      '  base',
      'strip1: |2-',
      '  hello',
      'strip2: |-2',
      '  world',
      'fold2: >2',
      '  one',
      '  two'
    ].join('\n'));
    expect(block).toEqual({
      lit2: '  indented two\nbase\n',
      strip1: 'hello',
      strip2: 'world',
      fold2: 'one two\n'
    });
  });

  it('prevents prototype pollution via __proto__, constructor, and prototype keys', () => {
    const yaml = '__proto__:\n  polluted: true\nconstructor:\n  evil: 1\nprototype:\n  bad: 2\nsafe: ok';
    const parsed = parseYamlSubset(yaml) as Record<string, unknown>;
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(parsed, '__proto__')).toBe(true);
    expect(parsed.safe).toBe('ok');
  });

  it('exports converted.json / converted.yaml via run()', async () => {
    const res = await yamlJsonTool.run([], runOpts({ direction: 'yaml-to-json', textInput: 'a: 1' }));
    expect(res.outputs[0].name).toBe('converted.json');
    expect(JSON.parse(await res.outputs[0].blob.text())).toEqual({ a: 1 });
  });
});

