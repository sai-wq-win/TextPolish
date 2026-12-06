import { describe, expect, it } from 'vitest';
import {
  categoryOf,
  cleanPlainText,
  countSentencesInString,
  countWordsInString,
  escapeHtml,
  extOf,
  formatBytes
} from './format';

describe('format utilities', () => {
  it('counts words accurately across extra whitespace, newlines, BOM, and CJK', () => {
    expect(countWordsInString('')).toBe(0);
    expect(countWordsInString('   \n\t  ')).toBe(0);
    expect(countWordsInString('\uFEFFHello   world\nfrom  TextPolish.')).toBe(4);
    expect(countWordsInString('Hello — world')).toBe(2);
    expect(countWordsInString('日本語のテスト')).toBe(7);
    expect(countWordsInString('中文测试 123')).toBe(5);
  });

  it('counts sentences for Latin, CJK, and Arabic punctuation', () => {
    expect(countSentencesInString('')).toBe(0);
    expect(countSentencesInString('First sentence. Second sentence!')).toBe(2);
    expect(countSentencesInString('最初の文。次の文！')).toBe(2);
    expect(countSentencesInString('هل هذا واضح؟ نعم.')).toBe(2);
  });

  it('strips leading BOM and zero-width spaces when cleaning text', () => {
    expect(cleanPlainText('\uFEFF  \u201CHello\u201D\u200B   world  ')).toBe('"Hello" world');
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
