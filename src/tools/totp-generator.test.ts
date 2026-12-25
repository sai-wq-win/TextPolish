import { describe, expect, it } from 'vitest';
import {
  totpGeneratorTool,
  decodeBase32,
  generateTotp
} from './totp-generator';

describe('totp-generator (logic)', () => {
  describe('decodeBase32', () => {
    it('decodes valid base32', () => {
      const r = decodeBase32('MFRGGZDF');
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.bytes.length).toBeGreaterThan(0);
    });

    it('rejects empty string', () => {
      const r = decodeBase32('');
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toBe('Secret key is empty.');
    });

    it('rejects padding-only string', () => {
      const r = decodeBase32('====');
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toContain('padding');
    });

    it('rejects invalid characters', () => {
      const r = decodeBase32('!!!!');
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toContain('Invalid base32 character');
    });

    it('ignores whitespace', () => {
      const r1 = decodeBase32('MFRGGZDF');
      const r2 = decodeBase32('MFRG GZDF');
      expect(r1.ok).toBe(true);
      expect(r2.ok).toBe(true);
      if (r1.ok && r2.ok) {
        expect(r1.bytes.length).toBe(r2.bytes.length);
      }
    });

    it('handles padding', () => {
      const r = decodeBase32('MFRGGZDF=====');
      expect(r.ok).toBe(true);
    });
  });

  describe('generateTotp', () => {
    it('generates a 6-digit code for valid base32 secret', async () => {
      const r = await generateTotp('MFRGGZDF', 30, 6);
      expect(r.ok).toBe(true);
      if (r.ok) {
        expect(r.code.length).toBe(6);
        expect(/^\d{6}$/.test(r.code)).toBe(true);
        expect(r.expiresIn).toBeGreaterThan(0);
        expect(r.expiresIn).toBeLessThanOrEqual(30);
      }
    });

    it('generates an 8-digit code when requested', async () => {
      const r = await generateTotp('MFRGGZDF', 30, 8);
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.code.length).toBe(8);
    });

    it('rejects invalid period', async () => {
      const r = await generateTotp('MFRGGZDF', 0, 6);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toContain('Time step');

      const r2 = await generateTotp('MFRGGZDF', 99999, 6);
      expect(r2.ok).toBe(false);
    });

    it('rejects invalid digits', async () => {
      const r = await generateTotp('MFRGGZDF', 30, 4);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toContain('Code length');
    });

    it('rejects invalid secret', async () => {
      const r = await generateTotp('!!!!', 30, 6);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toContain('Invalid base32 character');
    });

    it('generates correct RFC 6238 test vector at T=59', async () => {
      // RFC 6238 test vector: shared secret "12345678901234567890" (ASCII)
      // Base32-encoded: GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ
      // At T = 59 (time step 30s => nowSeconds = 59 * 30 = 1770, counter = 59):
      //   6-digit code: 083773
      //   8-digit code: 24083773
      const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
      const nowSeconds = 59 * 30;

      const r6 = await generateTotp(secret, 30, 6, nowSeconds);
      expect(r6.ok).toBe(true);
      if (r6.ok) {
        expect(r6.code).toBe('083773');
      }

      const r8 = await generateTotp(secret, 30, 8, nowSeconds);
      expect(r8.ok).toBe(true);
      if (r8.ok) {
        expect(r8.code).toBe('24083773');
      }
    });
  });

  describe('totp-generator (tool contract)', () => {
    it('runs with valid secret', async () => {
      const result = await totpGeneratorTool.run([], {
        values: { secret: 'MFRGGZDF', period: '30', digits: '6' },
        signal: undefined
      });
      expect(result.outputs.length).toBe(1);
      expect(result.previewText).toMatch(/\d{6}/);
      expect(result.copyableItems).toHaveLength(1);
    });

    it('handles empty secret gracefully', async () => {
      const result = await totpGeneratorTool.run([], {
        values: { secret: '', period: '30', digits: '6' },
        signal: undefined
      });
      expect(result.outputs.length).toBe(0);
    });

    it('honours abort signal', async () => {
      const controller = new AbortController();
      controller.abort();
      await expect(
        totpGeneratorTool.run([], { values: { secret: 'MFRGGZDF', period: '30', digits: '6' }, signal: controller.signal })
      ).rejects.toThrow(/Abort|Cancelled/);
    });
  });
});
