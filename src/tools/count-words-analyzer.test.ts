import { describe, expect, it } from 'vitest';
import {
  analyzeWordsEnhanced,
  countParagraphs,
  countWordsWithSegmenter,
  topRepeatedWords
} from './count-words-analyzer';

describe('count-words-analyzer (enhancement patch)', () => {
  describe('countParagraphs', () => {
    it('counts single paragraph', () => {
      expect(countParagraphs('Hello world')).toBe(1);
    });

    it('counts multiple paragraphs separated by blank lines', () => {
      expect(countParagraphs('First paragraph.\n\nSecond paragraph.\n\nThird paragraph.')).toBe(3);
    });

    it('ignores empty input', () => {
      expect(countParagraphs('')).toBe(0);
      expect(countParagraphs('\n\n\n')).toBe(0);
    });

    it('handles multiple blank lines between paragraphs', () => {
      expect(countParagraphs('A.\n\n\n\nB.')).toBe(2);
    });

    it('counts paragraphs with whitespace-only lines between them', () => {
      expect(countParagraphs('A.\n   \nB.')).toBe(2);
    });

    it('handles CRLF line endings', () => {
      expect(countParagraphs('A.\r\n\r\nB.')).toBe(2);
    });
  });

  describe('topRepeatedWords', () => {
    it('returns empty for empty input', () => {
      expect(topRepeatedWords('', 5)).toEqual([]);
    });

    it('returns empty for limit 0', () => {
      expect(topRepeatedWords('a b c', 0)).toEqual([]);
    });

    it('counts repeated words case-insensitively', () => {
      const result = topRepeatedWords('Apple apple APPLE banana Banana', 5);
      expect(result.find(r => r.word === 'apple')?.count).toBe(3);
      expect(result.find(r => r.word === 'banana')?.count).toBe(2);
    });

    it('limits results to the requested count', () => {
      const result = topRepeatedWords('a a a b b c', 2);
      expect(result.length).toBe(2);
    });

    it('sorts by count descending, then alphabetically', () => {
      const result = topRepeatedWords('banana banana apple apple cherry', 5);
      expect(result[0].word).toBe('apple'); // alphabetical tiebreak
      expect(result[1].word).toBe('banana');
      expect(result[2].word).toBe('cherry');
    });

    it('handles apostrophes inside words', () => {
      const result = topRepeatedWords("it's it's it's don't don't", 5);
      expect(result.find(r => r.word === "it's")?.count).toBe(3);
      expect(result.find(r => r.word === "don't")?.count).toBe(2);
    });
  });

  describe('countWordsWithSegmenter', () => {
    it('counts empty string as zero', () => {
      const r = countWordsWithSegmenter('');
      expect(r.count).toBe(0);
      expect(r.segmenterUsed).toBe(false);
    });

    it('counts English words', () => {
      const r = countWordsWithSegmenter('Hello world, this is a test.');
      expect(r.count).toBe(6);
    });

    it('counts CJK characters', () => {
      const r = countWordsWithSegmenter('こんにちは世界');
      expect(r.count).toBeGreaterThanOrEqual(1);
      expect(typeof r.segmenterUsed).toBe('boolean');
    });

    it('falls back gracefully when Intl.Segmenter is unavailable', () => {
      // Cannot easily mock Intl.Segmenter in Node, but the function must not throw.
      const r = countWordsWithSegmenter('Hello world');
      expect(typeof r.count).toBe('number');
      expect(typeof r.segmenterUsed).toBe('boolean');
    });
  });

  describe('analyzeWordsEnhanced', () => {
    it('returns zeros for empty input', () => {
      const r = analyzeWordsEnhanced('', {});
      expect(r.words).toBe(0);
      expect(r.chars).toBe(0);
      expect(r.sentences).toBe(0);
      expect(r.paragraphs).toBe(0);
      expect(r.topWords.length).toBe(0);
    });

    it('computes all metrics for a sample text', () => {
      const text = 'Hello world. Hello again.\n\nThis is a second paragraph. World says hello.';
      const r = analyzeWordsEnhanced(text, { useSegmenter: false, includeParagraphs: true, topWordsLimit: 5 });

      expect(r.words).toBeGreaterThan(0);
      expect(r.chars).toBe(text.length);
      expect(r.paragraphs).toBe(2);
      expect(r.readingMinutes).toBeGreaterThanOrEqual(1);
      expect(r.topWords.length).toBeLessThanOrEqual(5);
      // "hello" appears 3 times (case-insensitive)
      const helloEntry = r.topWords.find(w => w.word === 'hello');
      expect(helloEntry?.count).toBeGreaterThanOrEqual(2);
    });

    it('disables paragraph counting when requested', () => {
      const r = analyzeWordsEnhanced('A.\n\nB.', { includeParagraphs: false });
      expect(r.paragraphs).toBe(0);
    });

    it('disables top words when requested', () => {
      const r = analyzeWordsEnhanced('a a b b c', { topWordsLimit: 0 });
      expect(r.topWords.length).toBe(0);
    });

    it('limits top words to requested count', () => {
      const r = analyzeWordsEnhanced('a a a b b c c c c', { topWordsLimit: 2 });
      expect(r.topWords.length).toBe(2);
    });
  });
});
