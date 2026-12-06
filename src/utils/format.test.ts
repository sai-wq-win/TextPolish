import { describe, expect, it } from 'vitest';
import { categoryOf, countWordsInString, escapeHtml, extOf, formatBytes } from './format';

describe('format utilities', () => {
  it('counts words accurately across extra whitespace and newlines', () => {
    expect(countWordsInString('')).toBe(0);
    expect(countWordsInString('   \n\t  ')).toBe(0);
    expect(countWordsInString('Hello   world\nfrom  TextPolish.')).toBe(4);
  });

  it('formats byte sizes cleanly', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1024)).toBe('1.0 KB');
    expect(formatBytes(2.5 * 1024 * 1024)).toBe('2.5 MB');
  });

  it('extracts extensions and maps categories', () => {
    expect(extOf('essay.MD')).toBe('.md');
    expect(extOf('README')).toBe('');
    expect(categoryOf('paper.pdf')).toBe('pdf');
    expect(categoryOf('notes.md')).toBe('text');
    expect(categoryOf('draft.docx')).toBe('word');
    expect(categoryOf('scan.jpeg')).toBe('image');
    expect(categoryOf('refs.bib')).toBe('bib');
  });

  it('escapes HTML special characters', () => {
    expect(escapeHtml('<script>"alert&\'1\'"</script>')).toBe(
      '&lt;script&gt;&quot;alert&amp;&#39;1&#39;&quot;&lt;/script&gt;'
    );
  });
});
