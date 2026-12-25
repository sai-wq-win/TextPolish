import { describe, expect, it } from 'vitest';
import { isFileAcceptedByTool } from './onboarding';
import { SUPPORTED_LOCALES, t } from '../i18n';

describe('workspace onboarding helpers', () => {
  it('validates accepted extensions case-insensitively and allows any file when accepts is empty', () => {
    expect(isFileAcceptedByTool(new File(['a'], 'DOC.PDF'), ['.pdf'])).toBe(true);
    expect(isFileAcceptedByTool(new File(['a'], 'refs.BIB'), ['.bib'])).toBe(true);
    expect(isFileAcceptedByTool(new File(['a'], 'notes.txt'), ['.pdf'])).toBe(false);
    expect(isFileAcceptedByTool(new File(['a'], 'anything.xyz'), [])).toBe(true);
    expect(isFileAcceptedByTool(new File(['a'], 'secret.txt'), ['*'])).toBe(true);
    expect(isFileAcceptedByTool(new File(['a'], 'payload.bin'), ['*'])).toBe(true);
    expect(isFileAcceptedByTool(new File(['a'], 'noext'), ['*'])).toBe(true);
  });

  it('interpolates localized onboarding messages across all 7 locales', () => {
    for (const loc of SUPPORTED_LOCALES) {
      const msg = t('wb.onboarding.progressCount', { current: 1, total: 2, remaining: 1 }, loc.code);
      expect(msg).toContain('1');
      expect(msg).toContain('2');
      const err = t('wb.onboarding.unsupportedFile', { files: 'bad.txt', formats: 'PDF' }, loc.code);
      expect(err).toContain('bad.txt');
      expect(err).toContain('PDF');
    }
  });
});
