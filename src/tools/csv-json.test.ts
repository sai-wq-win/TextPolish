import { describe, expect, it } from 'vitest';
import { csvJsonTool, csvToJson, jsonToCsv, parseCsvStrict } from './csv-json';

const runOpts = (values: Record<string, string | boolean>) => ({
  values,
  onProgress: () => {},
  signal: new AbortController().signal
});

describe('csvJsonTool', () => {
  it('parses RFC-4180 CSV with quoted commas, doubled quotes, embedded newlines, empty fields, and Unicode', () => {
    const csv = 'name,note,empty\n"Ada, L.","Line 1\n""Line 2""",\n"東京","café",ok';
    const parsed = parseCsvStrict(csv, ',');
    expect(parsed.rows).toEqual([
      ['name', 'note', 'empty'],
      ['Ada, L.', 'Line 1\n"Line 2"', ''],
      ['東京', 'café', 'ok']
    ]);

    const res = csvToJson(csv, { delimiter: ',', hasHeader: true });
    const data = JSON.parse(res.json);
    expect(data).toHaveLength(2);
    expect(data[0]).toEqual({ name: 'Ada, L.', note: 'Line 1\n"Line 2"', empty: '' });
    expect(data[1]).toEqual({ name: '東京', note: 'café', empty: 'ok' });
  });

  it('supports semicolon, tab, pipe delimiters, headerless mode, duplicate headers, and uneven rows', () => {
    const dupCsv = 'id;id;name\n1;2;Alice\n3;4;Bob;extra';
    const res = csvToJson(dupCsv, { delimiter: ';', hasHeader: true });
    expect(res.unevenRows).toBe(1);
    const parsed = JSON.parse(res.json);
    expect(parsed[0]).toEqual({ id: '1', id_2: '2', name: 'Alice' });
    expect(parsed[1]).toEqual({ id: '3', id_2: '4', name: 'Bob', column4: 'extra' });

    const headerless = csvToJson('a|b\nc|d', { delimiter: '|', hasHeader: false });
    expect(JSON.parse(headerless.json)).toEqual([
      { column1: 'a', column2: 'b' },
      { column1: 'c', column2: 'd' }
    ]);
  });

  it('converts JSON arrays of objects to CSV with missing properties and nested values, and round-trips', () => {
    const json = JSON.stringify([
      { a: '1,2', b: { nested: true } },
      { a: 'x', c: [1, 2] }
    ]);
    const csvRes = jsonToCsv(json, { delimiter: ',' });
    expect(csvRes.columnCount).toBe(3);
    expect(csvRes.csv).toContain('"1,2"');
    expect(csvRes.csv).toContain('"{""nested"":true}"');

    const back = csvToJson(csvRes.csv, { delimiter: ',', hasHeader: true });
    expect(JSON.parse(back.json)).toEqual([
      { a: '1,2', b: '{"nested":true}', c: '' },
      { a: 'x', b: '', c: '[1,2]' }
    ]);
  });

  it('rejects empty input, unclosed quotes, and non-array-of-objects JSON', async () => {
    expect(() => csvToJson('', { delimiter: ',', hasHeader: true })).toThrow();
    expect(() => csvToJson('a,b\n"unclosed,2', { delimiter: ',', hasHeader: true })).toThrow();
    expect(() => jsonToCsv('{"not":"array"}', { delimiter: ',' })).toThrow();
    expect(() => jsonToCsv('[1, 2]', { delimiter: ',' })).toThrow();

    const out = await csvJsonTool.run([], runOpts({ direction: 'csv-to-json', delimiter: ',', hasHeader: true, textInput: 'k\nv' }));
    expect(out.outputs[0].name).toBe('converted.json');
  });
});

