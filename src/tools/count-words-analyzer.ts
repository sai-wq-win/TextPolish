/**
 * count-words-analyzer.ts
 *
 * Non-breaking enhancement patch for production `count-words.ts`.
 * Adds: paragraph counting, top repeated words, Intl.Segmenter-based multilingual word counting.
 *
 * Designed to be merged into production `src/tools/count-words.ts` without changing
 * the tool ID (`count-words`), `accepts`, or `needs`. Existing behavior is preserved.
 */

export interface EnhancedWordAnalysis {
  words: number;
  chars: number;
  charsNoSpaces: number;
  sentences: number;
  paragraphs: number;
  readingMinutes: number;
  topWords: Array<{ word: string; count: number }>;
  segmenterUsed: boolean;
}

/**
 * Count paragraphs using blank-line delimitation (one or more empty lines).
 * A paragraph is a block of non-empty text separated by blank lines.
 */
export function countParagraphs(text: string): number {
  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const blocks = normalized.split(/\n\s*\n/);
  let count = 0;
  for (const block of blocks) {
    if (block.trim().length > 0) count++;
  }
  return count;
}

/**
 * Return the top N repeated words (case-insensitive, ignoring short stop-words optional).
 * Words are extracted via Unicode-aware tokenization when possible.
 */
export function topRepeatedWords(text: string, limit: number): Array<{ word: string; count: number }> {
  if (limit <= 0) return [];

  // Tokenize: sequences of letters/digits including Unicode, apostrophes inside words.
  const tokens = text.match(/[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu) ?? [];

  const freq = new Map<string, number>();
  for (const token of tokens) {
    const word = token.toLowerCase();
    freq.set(word, (freq.get(word) ?? 0) + 1);
  }

  const entries = Array.from(freq.entries()).map(([word, count]) => ({ word, count }));
  entries.sort((a, b) => b.count - a.count || a.word.localeCompare(b.word));
  return entries.slice(0, limit);
}

/**
 * Count words using Intl.Segmenter when available (grapheme/word-aware for CJK and
 * other scripts), falling back to the production regex-based counter otherwise.
 *
 * Intl.Segmenter with granularity: 'word' correctly handles languages that do not
 * use spaces between words (e.g., Japanese, Chinese, Thai).
 */
export function countWordsWithSegmenter(text: string): { count: number; segmenterUsed: boolean } {
  const trimmed = text.replace(/\s+/g, ' ').trim();
  if (!trimmed) return { count: 0, segmenterUsed: false };

  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter !== 'undefined') {
    try {
      const segmenter = new Intl.Segmenter(undefined, { granularity: 'word' });
      let count = 0;
      for (const segment of segmenter.segment(trimmed)) {
        const s = segment.segment.trim();
        // Count only segments containing at least one letter or digit.
        if (/[\p{L}\p{N}]/u.test(s)) count++;
      }
      if (count > 0) return { count, segmenterUsed: true };
    } catch {
      // Fall through to regex fallback.
    }
  }

  // Production-compatible fallback: same logic as src/utils/format.ts countWordsInString
  const cjkMatches = trimmed.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu);
  const cjkCount = cjkMatches ? cjkMatches.length : 0;
  const withoutCjk = trimmed.replace(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]+/gu, ' ').trim();
  if (!withoutCjk) return { count: cjkCount, segmenterUsed: false };
  const nonCjkTokens = withoutCjk.split(/\s+/).filter(token => /[\p{L}\p{N}]/u.test(token));
  return { count: cjkCount + nonCjkTokens.length, segmenterUsed: false };
}

/**
 * Combined enhanced word analysis.
 * Falls back gracefully if Intl.Segmenter is unavailable.
 */
export function analyzeWordsEnhanced(
  text: string,
  options: { useSegmenter?: boolean; includeParagraphs?: boolean; topWordsLimit?: number }
): EnhancedWordAnalysis {
  const { useSegmenter = true, includeParagraphs = true, topWordsLimit = 10 } = options;

  const wordsResult = useSegmenter ? countWordsWithSegmenter(text) : { count: 0, segmenterUsed: false };
  const words = wordsResult.count > 0 ? wordsResult.count : countWordsFallback(text);

  const chars = text.length;
  const charsNoSpaces = text.replace(/\s/g, '').length;
  const paragraphs = includeParagraphs ? countParagraphs(text) : 0;
  const top = topWordsLimit > 0 ? topRepeatedWords(text, topWordsLimit) : [];

  // Approximate sentences (same heuristic as production countSentencesInString)
  const sentenceMatches = text.match(/[^.!?。！？？]+[.!?。！？？]+/g);
  const sentenceCount = sentenceMatches ? sentenceMatches.length : text.trim().length > 0 ? 1 : 0;

  const readingMinutes = words === 0 ? 0 : Math.max(1, Math.ceil(words / 225));

  return {
    words,
    chars,
    charsNoSpaces,
    sentences: sentenceCount,
    paragraphs,
    readingMinutes,
    topWords: top,
    segmenterUsed: wordsResult.segmenterUsed
  };
}

/**
 * Production-compatible word count fallback (matches src/utils/format.ts countWordsInString).
 */
function countWordsFallback(text: string): number {
  const cleaned = text.replace(/^\uFEFF/, '').trim();
  if (!cleaned) return 0;
  const cjkMatches = cleaned.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu);
  const cjkCount = cjkMatches ? cjkMatches.length : 0;
  const withoutCjk = cleaned.replace(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]+/gu, ' ').trim();
  if (!withoutCjk) return cjkCount;
  const nonCjkTokens = withoutCjk.split(/\s+/).filter(token => /[\p{L}\p{N}]/u.test(token));
  return cjkCount + nonCjkTokens.length;
}
