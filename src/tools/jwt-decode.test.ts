import { describe, expect, it, vi } from 'vitest';
import { decodeJwtToken, jwtDecodeTool } from './jwt-decode';

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const runOpts = (values: Record<string, string | boolean>) => ({
  values,
  onProgress: () => {},
  signal: new AbortController().signal
});

describe('jwtDecodeTool', () => {
  it('decodes valid 3-segment JWT with Unicode payload and checks exp/nbf timestamps', () => {
    const header = toBase64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const payload = toBase64Url(
      JSON.stringify({
        iss: 'https://issuer.example',
        sub: 'user-日本語',
        aud: 'app',
        exp: 1_700_000_000,
        nbf: 1_900_000_000,
        iat: 1_600_000_000,
        jti: 'id-1'
      })
    );
    const token = `${header}.${payload}.sig123`;

    const decoded = decodeJwtToken(token, 1_800_000_000 * 1000);
    expect(decoded.alg).toBe('HS256');
    expect(decoded.typ).toBe('JWT');
    expect(decoded.payload.sub).toBe('user-日本語');
    expect(decoded.claims.find(c => c.key === 'exp')?.status).toBe('expired');
    expect(decoded.claims.find(c => c.key === 'nbf')?.status).toBe('not-yet-valid');
  });

  it('rejects invalid segment counts, invalid Base64URL, invalid UTF-8, and invalid JSON', () => {
    expect(() => decodeJwtToken('')).toThrow();
    expect(() => decodeJwtToken('only.two')).toThrow(/three/i);
    expect(() => decodeJwtToken('bad!char.e30.sig')).toThrow(/Base64URL/i);
    // __4 is valid Base64URL for [0xFF, 0xFE], which is invalid UTF-8
    expect(() => decodeJwtToken('__4.e30.sig')).toThrow(/UTF-8/i);
    const notJson = toBase64Url('not json');
    const validObj = toBase64Url('{}');
    expect(() => decodeJwtToken(`${notJson}.${validObj}.sig`)).toThrow(/JSON/i);
  });

  it('explicitly states decoding is not signature verification and never logs tokens', async () => {
    const logSpy = vi.spyOn(console, 'log');
    const warnSpy = vi.spyOn(console, 'warn');
    const errSpy = vi.spyOn(console, 'error');

    const header = toBase64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const payload = toBase64Url(JSON.stringify({ sub: 'secret-sub-123' }));
    const res = await jwtDecodeTool.run([], runOpts({ textInput: `${header}.${payload}.sig` }));

    expect(res.previewText).toContain(
      'Decoding is not signature verification. This tool does not establish that a token is authentic, valid, or trustworthy.'
    );
    expect(res.summary).toContain('signature NOT verified');
    expect(jwtDecodeTool.sensitiveOutput).toBe(true);
    expect(logSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
    expect(errSpy).not.toHaveBeenCalled();

    logSpy.mockRestore();
    warnSpy.mockRestore();
    errSpy.mockRestore();
  });
});

