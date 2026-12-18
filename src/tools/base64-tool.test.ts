import { describe, expect, it } from 'vitest';
import { base64Tool, decodeBase64ToUtf8, encodeUtf8ToBase64 } from './base64-tool';

const runOpts = (values: Record<string, string | boolean>) => ({
  values,
  onProgress: () => {},
  signal: new AbortController().signal
});

describe('base64Tool', () => {
  it('encodes and decodes ASCII, Unicode, emoji, multi-language text, and padding cleanly', () => {
    expect(encodeUtf8ToBase64('f')).toBe('Zg==');
    expect(encodeUtf8ToBase64('fo')).toBe('Zm8=');
    expect(encodeUtf8ToBase64('foo')).toBe('Zm9v');
    expect(encodeUtf8ToBase64('')).toBe('');

    const polyglot = 'Hello 🌍 日本語 한국어 العربية café naïve';
    const encoded = encodeUtf8ToBase64(polyglot);
    expect(decodeBase64ToUtf8(encoded)).toBe(polyglot);
  });

  it('handles large inputs without call-stack overflow', () => {
    const large = 'A'.repeat(200_000);
    const encoded = encodeUtf8ToBase64(large);
    expect(decodeBase64ToUtf8(encoded)).toBe(large);
  });

  it('distinguishes invalid Base64 syntax from valid Base64 containing invalid UTF-8', () => {
    expect(() => decodeBase64ToUtf8('not@base64!')).toThrow(/Base64/i);
    expect(() => decodeBase64ToUtf8('abc')).toThrow(/Base64/i);
    expect(() => decodeBase64ToUtf8('Zg===')).toThrow(/Base64/i);
    // 0xFF 0xFE is valid Base64 ("//4=") but invalid UTF-8
    expect(() => decodeBase64ToUtf8('//4=')).toThrow(/UTF-8/i);
  });

  it('includes non-encryption note and exports .txt via run()', async () => {
    const res = await base64Tool.run([], runOpts({ mode: 'encode', textInput: 'hi' }));
    expect(res.previewText).toContain('Base64 is an encoding format, not encryption.');
    expect(res.outputs[0].name).toBe('encoded-base64.txt');
    expect(await res.outputs[0].blob.text()).toBe('aGk=');
  });
});

