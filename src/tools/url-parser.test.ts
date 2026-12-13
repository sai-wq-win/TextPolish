import { describe, expect, it } from 'vitest';
import { parseUrlDetails, transformUrlString, urlParserTool } from './url-parser';

const runOpts = (values: Record<string, string | boolean>) => ({
  values,
  onProgress: () => {},
  signal: new AbortController().signal
});

describe('urlParserTool', () => {
  it('parses absolute URLs, preserves duplicate query parameters and order, and masks password', () => {
    const res = parseUrlDetails(
      'https://alice:secret@example.com:8443/docs/page?tag=b&tag=a&q=hello%20world#sec'
    );
    expect(res.protocol).toBe('https:');
    expect(res.origin).toBe('https://example.com:8443');
    expect(res.username).toBe('alice');
    expect(res.hasPassword).toBe(true);
    expect(res.hostname).toBe('example.com');
    expect(res.port).toBe('8443');
    expect(res.pathname).toBe('/docs/page');
    expect(res.hash).toBe('#sec');
    expect(res.queryParams).toEqual([
      { key: 'tag', value: 'b' },
      { key: 'tag', value: 'a' },
      { key: 'q', value: 'hello world' }
    ]);
  });

  it('requires explicit Base URL for relative URLs and rejects malformed URLs', () => {
    expect(() => parseUrlDetails('/docs/guide?x=1')).toThrow(/Base URL/i);
    const rel = parseUrlDetails('../api/v1?ok=1', 'https://example.com/docs/guide');
    expect(rel.href).toBe('https://example.com/api/v1?ok=1');

    expect(() => parseUrlDetails('')).toThrow();
    expect(() => parseUrlDetails('http://[::1')).toThrow();
  });

  it('distinguishes component encoding/decoding from full URL encoding/decoding and rejects bad %', () => {
    expect(transformUrlString('a/b?c=1&d=café ', 'encode-component')).toBe('a%2Fb%3Fc%3D1%26d%3Dcaf%C3%A9%20');
    expect(transformUrlString('https://example.com/a b?q=café', 'encode-url')).toBe(
      'https://example.com/a%20b?q=caf%C3%A9'
    );
    expect(transformUrlString('a%2Fb%20c', 'decode-component')).toBe('a/b c');
    expect(() => transformUrlString('%E0%A4%A', 'decode-component')).toThrow(/percent/i);
  });

  it('masks password in previewText and exports parsed-url.json via run()', async () => {
    const res = await urlParserTool.run(
      [],
      runOpts({ mode: 'parse', baseUrl: '', textInput: 'https://user:topsecret@example.com/' })
    );
    expect(res.previewText).not.toContain('topsecret');
    expect(res.previewText).toContain('password present, hidden');
    expect(res.outputs[0].name).toBe('parsed-url.json');
  });
});
