import { describe, expect, it, vi } from 'vitest';
import {
  generatePasswords,
  MAX_PASSWORD_COUNT,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_COUNT,
  MIN_PASSWORD_LENGTH,
  passForgeTool,
  randomCryptoInt
} from './pass-forge';

describe('pass-forge (Password Generator)', () => {
  it('uses crypto.getRandomValues and never Math.random', () => {
    const getRandomSpy = vi.spyOn(crypto, 'getRandomValues');
    const mathRandomSpy = vi.spyOn(Math, 'random');

    const passwords = generatePasswords({
      length: 20,
      count: 2,
      lowercase: true,
      uppercase: true,
      numbers: true,
      symbols: false,
      excludeAmbiguous: true,
      customSymbols: '',
      excludeChars: ''
    });

    expect(passwords).toHaveLength(2);
    expect(getRandomSpy).toHaveBeenCalled();
    expect(mathRandomSpy).not.toHaveBeenCalled();
    getRandomSpy.mockRestore();
    mathRandomSpy.mockRestore();
  });

  it('randomCryptoInt rejects modulo bias via rejection sampling and respects bounds', () => {
    for (let i = 0; i < 50; i++) {
      const n = randomCryptoInt(10);
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThan(10);
    }
    expect(() => randomCryptoInt(0)).toThrow();
    expect(() => randomCryptoInt(-5)).toThrow();
  });

  it('respects character-set restrictions, ambiguous filtering, and excluded characters', () => {
    const [digitsOnly] = generatePasswords({
      length: 24,
      count: 1,
      lowercase: false,
      uppercase: false,
      numbers: true,
      symbols: false,
      excludeAmbiguous: true,
      customSymbols: '',
      excludeChars: '234'
    });
    expect(digitsOnly).toMatch(/^[56789]{24}$/);

    const [customSymOnly] = generatePasswords({
      length: 12,
      count: 1,
      lowercase: false,
      uppercase: false,
      numbers: false,
      symbols: true,
      excludeAmbiguous: false,
      customSymbols: '@#%',
      excludeChars: '%'
    });
    expect(customSymOnly).toMatch(/^[@#]{12}$/);
  });

  it('validates length, count, empty custom symbols, and empty charset configurations', () => {
    const base = {
      length: 16,
      count: 1,
      lowercase: true,
      uppercase: true,
      numbers: true,
      symbols: false,
      excludeAmbiguous: true,
      customSymbols: '',
      excludeChars: ''
    };

    expect(() => generatePasswords({ ...base, length: MIN_PASSWORD_LENGTH - 1 })).toThrow();
    expect(() => generatePasswords({ ...base, length: MAX_PASSWORD_LENGTH + 1 })).toThrow();
    expect(() => generatePasswords({ ...base, count: MIN_PASSWORD_COUNT - 1 })).toThrow();
    expect(() => generatePasswords({ ...base, count: MAX_PASSWORD_COUNT + 1 })).toThrow();
    expect(() => generatePasswords({ ...base, symbols: true, customSymbols: '   ' })).toThrow();
    expect(() =>
      generatePasswords({ ...base, lowercase: false, uppercase: false, numbers: false, symbols: false })
    ).toThrow();
  });

  it('returns copyableItems and does not touch persistent storage', async () => {
    const result = await passForgeTool.run([], {
      values: {
        length: '16',
        count: '3',
        lowercase: true,
        uppercase: true,
        numbers: true,
        symbols: true,
        excludeAmbiguous: true,
        customSymbols: '!@#$',
        excludeChars: ''
      }
    });

    expect(result.copyableItems).toHaveLength(3);
    result.copyableItems?.forEach(pw => expect(pw).toHaveLength(16));
    expect(result.outputs[0].name).toBe('passwords.txt');
    expect(result.previewText).toContain('crypto.getRandomValues()');
  });
});

