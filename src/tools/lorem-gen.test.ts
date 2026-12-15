import { describe, expect, it } from 'vitest';
import { generateLoremText, LOREM_LIMITS, loremGenTool } from './lorem-gen';

describe('lorem-gen (Placeholder Text Generator)', () => {
  it('generates exact requested word, sentence, and paragraph counts', () => {
    const wordsText = generateLoremText({ unit: 'words', count: 12, startWithClassic: true });
    expect(wordsText.replace(/\.$/, '').split(/\s+/)).toHaveLength(12);
    expect(wordsText.startsWith('Lorem ipsum dolor sit amet')).toBe(true);

    const sentText = generateLoremText({ unit: 'sentences', count: 4, startWithClassic: true });
    expect(sentText.split('. ').length).toBe(4);
    expect(sentText.endsWith('.')).toBe(true);

    const paraText = generateLoremText({ unit: 'paragraphs', count: 3, startWithClassic: true });
    expect(paraText.split('\n\n')).toHaveLength(3);
  });

  it('supports randomized starting phrase and respects min/max bounds', () => {
    const maxPara = generateLoremText({
      unit: 'paragraphs',
      count: LOREM_LIMITS.paragraphs.max,
      startWithClassic: false
    });
    expect(maxPara.split('\n\n')).toHaveLength(LOREM_LIMITS.paragraphs.max);

    expect(() => generateLoremText({ unit: 'paragraphs', count: 0, startWithClassic: true })).toThrow();
    expect(() =>
      generateLoremText({ unit: 'paragraphs', count: LOREM_LIMITS.paragraphs.max + 1, startWithClassic: true })
    ).toThrow();
    expect(() =>
      generateLoremText({ unit: 'words', count: LOREM_LIMITS.words.max + 1, startWithClassic: true })
    ).toThrow();
  });

  it('runs cleanly through loremGenTool with txt export', async () => {
    const result = await loremGenTool.run([], {
      values: { unit: 'sentences', count: '2', startWithClassic: true }
    });
    expect(result.outputs[0].name).toBe('lorem-ipsum.txt');
    expect(result.previewText.startsWith('Lorem ipsum')).toBe(true);
  });
});

