import { describe, expect, it } from 'vitest';
import {
  csvColumnExtractorTool,
  parseCsvStrict,
  serializeCsvCell,
  stripBom,
  extractColumns
} from './csv-column-extractor';

function csvFile(content: string): File {
  return new File([content], 'data.csv', { type: 'text/csv;charset=utf-8' });
}

const runOpts = (values: Record<string, string | boolean> = {}) => ({
  values,
  signal: undefined as unknown as AbortSignal
});

const baseValues = {
  delimiter: ',',
  hasHeader: 'true',
  columns: '',
  columnOrder: '',
  columnRename: '',
  exportFormat: 'csv'
};

describe('csv-column-extractor (parser)', () => {
  it('parses quoted commas, embedded newlines, and escaped quotes', () => {
    const csv = 'name,note,empty\n"Ada, L.","Line 1\n""Line 2""",\n"東京","café",ok';
    const rows = parseCsvStrict(csv, ',');
    expect(rows).toEqual([
      ['name', 'note', 'empty'],
      ['Ada, L.', 'Line 1\n"Line 2"', ''],
      ['東京', 'café', 'ok']
    ]);
  });

  it('strips UTF-8 BOM', () => {
    const csv = '\uFEFFname,age\nAda,30\nLin,25';
    const rows = parseCsvStrict(csv, ',');
    expect(rows[0]).toEqual(['name', 'age']);
    expect(rows).toHaveLength(3);
  });

  it('handles CRLF and LF line endings', () => {
    const rows = parseCsvStrict('a,b\r\n1,2\n3,4', ',');
    expect(rows).toEqual([['a', 'b'], ['1', '2'], ['3', '4']]);
  });

  it('serializes RFC 4180 cells with quoting and formula-injection defense', () => {
    expect(serializeCsvCell('a,b', ',')).toBe('"a,b"');
    expect(serializeCsvCell('say "hi"', ',')).toBe('"say ""hi"""');
    expect(serializeCsvCell('normal', ',')).toBe('normal');
    expect(serializeCsvCell('=1+1', ',')).toBe("'=1+1");
    expect(serializeCsvCell('-100', ',')).toBe("'-100");
    expect(serializeCsvCell('@danger', ',')).toBe("'@danger");
  });

  it('stripBom removes leading BOM', () => {
    expect(stripBom('\uFEFFhello')).toBe('hello');
    expect(stripBom('hello')).toBe('hello');
  });
});

describe('csv-column-extractor (extraction)', () => {
  it('selects and reorders columns', async () => {
    const csv = 'name,age,city\nAda,30,London\nLin,25,Tokyo';
    const result = await csvColumnExtractorTool.run([csvFile(csv)], runOpts({
      ...baseValues,
      columns: 'city,name',
      columnOrder: 'name,city'
    }));
    const text = await result.outputs[0].blob.text();
    expect(text).toBe('name,city\r\nAda,London\r\nLin,Tokyo');
  });

  it('renames columns via JSON', async () => {
    const csv = 'name,age\nAda,30';
    const result = await csvColumnExtractorTool.run([csvFile(csv)], runOpts({
      ...baseValues,
      columns: 'name,age',
      columnRename: '{"name":"full_name","age":"years"}'
    }));
    const text = await result.outputs[0].blob.text();
    expect(text).toContain('full_name,years');
  });

  it('renames columns via old=new lines', async () => {
    const csv = 'name,age\nAda,30';
    const result = await csvColumnExtractorTool.run([csvFile(csv)], runOpts({
      ...baseValues,
      columns: 'name',
      columnRename: 'name=full_name'
    }));
    const text = await result.outputs[0].blob.text();
    expect(text).toContain('full_name');
  });

  it('pads missing/short rows with empty strings', async () => {
    const csv = 'name,age,city\nAda,30\nLin,25,Tokyo,extra';
    const result = await csvColumnExtractorTool.run([csvFile(csv)], runOpts({
      ...baseValues,
      columns: 'name,city'
    }));
    const text = await result.outputs[0].blob.text();
    expect(text).toBe('name,city\r\nAda,\r\nLin,Tokyo');
  });

  it('headerless mode selects columns by index', async () => {
    const csv = 'Ada,30,London\nLin,25,Tokyo';
    const result = await csvColumnExtractorTool.run([csvFile(csv)], runOpts({
      ...baseValues,
      hasHeader: false,
      columns: '2,0'
    }));
    const text = await result.outputs[0].blob.text();
    expect(text).toBe('column3,column1\r\nLondon,Ada\r\nTokyo,Lin');
  });

  it('exports JSON format', async () => {
    const csv = 'name,age\nAda,30\nLin,25';
    const result = await csvColumnExtractorTool.run([csvFile(csv)], runOpts({
      ...baseValues,
      columns: 'name',
      exportFormat: 'json'
    }));
    const text = await result.outputs[0].blob.text();
    const data = JSON.parse(text);
    expect(data).toEqual([{ name: 'Ada' }, { name: 'Lin' }]);
  });

  it('reports missing columns but still extracts valid ones', async () => {
    const csv = 'name,age\nAda,30';
    const result = await csvColumnExtractorTool.run([csvFile(csv)], runOpts({
      ...baseValues,
      columns: 'name,salary'
    }));
    const text = await result.outputs[0].blob.text();
    expect(text).toBe('name\r\nAda');
    expect(result.previewText).toContain('salary');
  });

  it('extracts all columns when none specified', async () => {
    const csv = 'name,age\nAda,30';
    const result = await csvColumnExtractorTool.run([csvFile(csv)], runOpts(baseValues));
    const text = await result.outputs[0].blob.text();
    expect(text).toBe('name,age\r\nAda,30');
  });

  it('rejects empty input', async () => {
    const result = await csvColumnExtractorTool.run([csvFile('')], runOpts(baseValues));
    expect(result.outputs).toHaveLength(0);
    expect(result.previewText).toContain('empty');
  });

  it('honours abort signal', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      csvColumnExtractorTool.run([csvFile('name,age\nAda,30')], { values: {}, signal: controller.signal })
    ).rejects.toThrow(/Abort|Cancelled/);
  });
});

describe('csv-column-extractor (direct function)', () => {
  it('extractColumns returns JSON with renamed headers', () => {
    const res = extractColumns('name,age\nAda,30', {
      delimiter: ',',
      hasHeader: true,
      columns: ['name'],
      columnOrder: [],
      columnRename: { name: 'full_name' },
      exportFormat: 'json'
    });
    expect(res.columnCount).toBe(1);
    expect(res.usedHeaders).toEqual(['full_name']);
    expect(JSON.parse(res.output)).toEqual([{ full_name: 'Ada' }]);
  });
});
