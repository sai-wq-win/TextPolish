import { describe, expect, it } from 'vitest';
import { DICTIONARIES, SUPPORTED_LOCALES, t } from './index';
import { en, type MessageKey } from './en';

function extractPlaceholders(str: string): string[] {
  const matches = str.match(/\{[a-zA-Z0-9_]+\}/g) ?? [];
  return Array.from(new Set(matches)).sort();
}

describe('i18n completeness and integrity', () => {
  const baseKeys = Object.keys(en) as MessageKey[];

  it('registers all 7 required locales with accurate RTL metadata', () => {
    const codes = SUPPORTED_LOCALES.map(l => l.code);
    expect(codes).toEqual(['en', 'ja', 'ko', 'zh-CN', 'ar', 'fr', 'es']);
    const arInfo = SUPPORTED_LOCALES.find(l => l.code === 'ar');
    expect(arInfo?.dir).toBe('rtl');
    for (const loc of SUPPORTED_LOCALES.filter(l => l.code !== 'ar')) {
      expect(loc.dir).toBe('ltr');
    }
  });

  for (const loc of SUPPORTED_LOCALES) {
    it(`has 100% key parity, non-empty strings, and matching placeholders for ${loc.code}`, () => {
      const dict = DICTIONARIES[loc.code];
      const dictKeys = Object.keys(dict);

      const missing = baseKeys.filter(k => !(k in dict));
      const extra = dictKeys.filter(k => !(k in en));
      expect(missing).toEqual([]);
      expect(extra).toEqual([]);

      for (const key of baseKeys) {
        const val = dict[key];
        expect(typeof val).toBe('string');
        expect(val.trim().length, `${loc.code}:${key} should be non-empty`).toBeGreaterThan(0);
        expect(
          extractPlaceholders(val),
          `${loc.code}:${key} placeholders must match en`
        ).toEqual(extractPlaceholders(en[key]));
      }
    });
  }

  it('keeps Readability explicitly labelled as English-only in all 7 locales', () => {
    for (const loc of SUPPORTED_LOCALES) {
      const name = t('tool.readability.name', undefined, loc.code);
      expect(name).toMatch(/English|英語|영어|英语|إنجليزية|anglais|inglés/i);
    }
  });
});
