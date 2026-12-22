import { describe, expect, it } from 'vitest';
import { DICTIONARIES, SUPPORTED_LOCALES, formatLocaleDate, formatLocaleNumber, t } from './index';
import { en, type MessageKey } from './en';
import { TOOLS } from '../tools/registry';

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

  it('localizes all 26 tool titles and descriptions across all 7 languages without leaving English descriptions unlocalized', () => {
    for (const tool of TOOLS) {
      const nameKey = `tool.${tool.id}.name` as MessageKey;
      const descKey = `tool.${tool.id}.desc` as MessageKey;
      expect(en[nameKey], `Missing en name for ${tool.id}`).toBeTruthy();
      expect(en[descKey], `Missing en desc for ${tool.id}`).toBeTruthy();

      for (const loc of SUPPORTED_LOCALES.filter(l => l.code !== 'en')) {
        const localizedDesc = DICTIONARIES[loc.code][descKey];
        expect(localizedDesc, `Missing ${loc.code}:${descKey}`).toBeTruthy();
        expect(
          localizedDesc,
          `Fallback English leak detected on ${loc.code}:${descKey}`
        ).not.toBe(en[descKey]);
      }
    }
  });

  it('formats numbers and dates according to selected locale', () => {
    expect(formatLocaleNumber(12500, 'en')).toBe('12,500');
    expect(formatLocaleNumber(12500, 'fr')).not.toBe('12,500');
    expect(formatLocaleDate('2026-12-07T00:00:00Z', 'en')).toContain('2026');
    expect(formatLocaleDate('not-a-date', 'en')).toBe('—');
  });

  it('localizes all PR #38 onboarding, Clear Recent, and footer keys in non-English locales', () => {
    const pr38Keys: MessageKey[] = [
      'wb.onboarding.regionAria',
      'wb.onboarding.dropSingle',
      'wb.onboarding.dropMulti',
      'wb.onboarding.chooseFile',
      'wb.onboarding.chooseFiles',
      'wb.onboarding.supportedFormats',
      'wb.onboarding.minFiles',
      'wb.onboarding.privacy',
      'wb.onboarding.unsupportedFile',
      'wb.onboarding.supportedFileFallback',
      'wb.onboarding.skippedFiles',
      'wb.onboarding.stagedIncompatible',
      'wb.onboarding.needMinFiles',
      'wb.onboarding.chooseToStart',
      'wb.onboarding.progressCount',
      'wb.onboarding.addedNeedMore',
      'origin.recent.confirmTitle',
      'origin.recent.cancel',
      'origin.recent.confirmClear',
      'origin.footer.byTextPolish',
      'origin.footer.versionAria',
      'origin.footer.versionLicense'
    ];
    for (const loc of SUPPORTED_LOCALES.filter(l => l.code !== 'en')) {
      for (const key of pr38Keys) {
        expect(DICTIONARIES[loc.code][key], `${loc.code}:${key} should not leak English`).not.toBe(en[key]);
      }
    }
  });
});
