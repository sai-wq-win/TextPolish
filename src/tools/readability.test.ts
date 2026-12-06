import { describe, expect, it } from 'vitest';
import { analyzeReadability, countSyllablesEnglish } from './readability';

describe('readability (English)', () => {
  it('estimates syllables for common English words', () => {
    expect(countSyllablesEnglish('cat')).toBe(1);
    expect(countSyllablesEnglish('simple')).toBeGreaterThanOrEqual(1);
    expect(countSyllablesEnglish('university')).toBeGreaterThanOrEqual(4);
  });

  it('scores simple prose as easier than dense academic prose', () => {
    const simple = analyzeReadability('The cat sat on the mat. The dog ran fast.');
    const dense = analyzeReadability(
      'Epistemological methodological considerations systematically substantiate interdisciplinary institutional accountability.'
    );

    expect(simple.words).toBe(10);
    expect(simple.sentences).toBe(2);
    expect(simple.avgSentenceLength).toBe(5);
    expect(simple.fleschReadingEase).toBeGreaterThan(dense.fleschReadingEase);
    expect(simple.fleschKincaidGrade).toBeLessThan(dense.fleschKincaidGrade);
  });

  it('detects passive-voice clauses', () => {
    const stats = analyzeReadability(
      'The report was written by the committee. The results were carefully reviewed.'
    );
    expect(stats.passiveVoiceCount).toBe(2);
  });

  it('returns stable readability metrics for a known short passage', () => {
    const stats = analyzeReadability('The cat sat on the mat. The dog ran fast.');
    expect(stats).toMatchObject({
      words: 10,
      sentences: 2,
      syllables: 10,
      avgSentenceLength: 5,
      fleschReadingEase: 117.2,
      fleschKincaidGrade: 0
    });
  });

  it('treats smart apostrophes as single contractions', () => {
    const stats = analyzeReadability('It’s simple and we don’t fail.');
    expect(stats.words).toBe(6);
  });

  it('returns zero scores for empty or non-English-only input', () => {
    expect(analyzeReadability('   123 !!!')).toMatchObject({
      words: 0,
      sentences: 0,
      syllables: 0,
      avgSentenceLength: 0,
      fleschReadingEase: 0,
      fleschKincaidGrade: 0,
      passiveVoiceCount: 0
    });
  });
});
