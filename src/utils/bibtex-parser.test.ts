import { describe, expect, it } from 'vitest';
import { formatBibEntry, normaliseBibTitle, parseBibTeX, findProtectedSegments, applySentenceCaseWithProtection, normalizePageRange, detectKeyConflicts } from './bibtex-parser';

describe('bibtex-parser', () => {
  it('parses multiple BibTeX entries and ignores @comment blocks', () => {
    const raw = `
      @comment{This should be skipped}
      @ARTICLE{smith2024,
        Title = {Local-First {PDF} Tools},
        Author = {Smith, Jane and Doe, John},
        Year = {2024},
        DOI = {10.1000/xyz}
      }
      @book{jones2021,
        author = "Jones, Alex",
        title = "Privacy by Design",
        year = 2021
      }
    `;

    const entries = parseBibTeX(raw);
    expect(entries).toHaveLength(2);
    expect(entries[0].type).toBe('article');
    expect(entries[0].key).toBe('smith2024');
    expect(entries[0].fields.get('title')).toBe('Local-First {PDF} Tools');
    expect(entries[1].fields.get('year')).toBe('2021');
  });

  it('formats entries with consistent field order', () => {
    const [entry] = parseBibTeX(`@article{k1, year={2024}, title={Demo}, author={Lee, Kim}}`);
    const formatted = formatBibEntry(entry);
    const authorPos = formatted.indexOf('author =');
    const titlePos = formatted.indexOf('title =');
    const yearPos = formatted.indexOf('year =');
    expect(authorPos).toBeLessThan(titlePos);
    expect(titlePos).toBeLessThan(yearPos);
  });

  it('normalises titles for duplicate comparison including Unicode scripts', () => {
    expect(normaliseBibTitle('{A} Study: Local-First!')).toBe('a study local first');
    expect(normaliseBibTitle('{Étude sur l’IA}')).toBe('étude sur l ia');
    expect(normaliseBibTitle('{日本語の論文}')).toBe('日本語の論文');
  });

  it('handles escaped braces, UTF-8 BOM, and zero-field entries', () => {
    const raw = '\uFEFF@article{esc2024, title={Set \\{A\\} & \\{B\\}}, year={2024}}\n@misc{empty2024,}';
    const entries = parseBibTeX(raw);
    expect(entries).toHaveLength(2);
    expect(entries[0].fields.get('title')).toBe('Set \\{A\\} & \\{B\\}');
    expect(formatBibEntry(entries[1])).toBe('@misc{empty2024}');
  });

  it('expands @string macros, # concatenation, % comments with @, and braces containing quotes', () => {
    const raw = `
      % contact user@example.org about {macros}
      @string{icml = "International Conference on Machine Learning"}
      @inproceedings{kim2024,
        author = {Kim, Min},
        title = "The {"Quoted"} Study on \\{Trees\\}",
        booktitle = icml,
        month = jan # " 2024",
        year = 2024
      }
    `;
    const entries = parseBibTeX(raw);
    expect(entries).toHaveLength(1);
    expect(entries[0].fields.get('title')).toBe('The {"Quoted"} Study on \\{Trees\\}');
    expect(entries[0].fields.get('booktitle')).toBe('International Conference on Machine Learning');
    expect(entries[0].fields.get('month')).toBe('January 2024');
  });
});

describe('bibtex-parser new utilities', () => {

  describe('findProtectedSegments', () => {
    it('finds simple brace-protected segments', () => {
      const segments = findProtectedSegments('Study of {NASA} and {XPS}');
      expect(segments).toHaveLength(2);
      expect(segments[0].text).toBe('{NASA}');
      expect(segments[1].text).toBe('{XPS}');
    });

    it('handles nested braces', () => {
      const segments = findProtectedSegments('Study of {{NASA}} data');
      expect(segments).toHaveLength(1);
      expect(segments[0].text).toBe('{{NASA}}');
    });

    it('handles escaped braces', () => {
      const segments = findProtectedSegments('Title with \\{escaped\\} braces');
      expect(segments).toHaveLength(0);
    });

    it('returns empty array for no braces', () => {
      const segments = findProtectedSegments('No protection here');
      expect(segments).toHaveLength(0);
    });
  });

  describe('applySentenceCaseWithProtection', () => {
    it('applies sentence case to unprotected text', () => {
      const result = applySentenceCaseWithProtection('STUDY OF DATA');
      expect(result).toBe('Study of data');
    });

    it('preserves brace-protected terms', () => {
      const result = applySentenceCaseWithProtection('STUDY OF {NASA} AND {XPS}');
      expect(result).toBe('Study of {NASA} and {XPS}');
    });

    it('preserves nested braces', () => {
      const result = applySentenceCaseWithProtection('STUDY OF {{NASA}} DATA');
      expect(result).toBe('Study of {{NASA}} data');
    });

    it('preserves LaTeX commands', () => {
      const result = applySentenceCaseWithProtection('\\emph{IMPORTANT} STUDY');
      expect(result).toBe('\\emph{IMPORTANT} study');
    });

    it('preserves multiple LaTeX commands', () => {
      const result = applySentenceCaseWithProtection('\\textbf{BOLD} AND \\textit{ITALIC} TEXT');
      expect(result).toBe('\\textbf{BOLD} and \\textit{ITALIC} text');
    });

    it('preserves LaTeX commands with braces', () => {
      const result = applySentenceCaseWithProtection('\\emph{VERY IMPORTANT} STUDY');
      expect(result).toBe('\\emph{VERY IMPORTANT} study');
    });

    it('handles mixed protection and LaTeX', () => {
      const result = applySentenceCaseWithProtection('STUDY OF {NASA} WITH \\emph{EMPHASIS}');
      expect(result).toBe('Study of {NASA} with \\emph{EMPHASIS}');
    });

    it('handles unicode', () => {
      const result = applySentenceCaseWithProtection('ÉTUDE DE {NASA}');
      expect(result).toBe('Étude de {NASA}');
    });

    it('capitalizes first letter of first unprotected segment', () => {
      const result = applySentenceCaseWithProtection('{NASA} STUDY');
      expect(result).toBe('{NASA} study');
    });
  });

  describe('normalizePageRange', () => {
    it('converts hyphens to en-dashes', () => {
      const { normalized } = normalizePageRange('45-67');
      expect(normalized).toBe('45--67');
    });

    it('converts en-dashes to en-dashes (idempotent)', () => {
      const { normalized } = normalizePageRange('45--67');
      expect(normalized).toBe('45--67');
    });

    it('expands shorthand ranges (112-8 → 112--118)', () => {
      const { normalized } = normalizePageRange('112-8');
      expect(normalized).toBe('112--118');
    });

    it('handles multiple ranges', () => {
      const { normalized } = normalizePageRange('1-5, 8, 10-12');
      expect(normalized).toBe('1--5, 8, 10--12');
    });

    it('detects reversed ranges', () => {
      const { warnings } = normalizePageRange('67-45');
      expect(warnings.some(w => w.includes('Reversed'))).toBe(true);
    });

    it('detects ambiguous shorthand', () => {
      // Test a case where shorthand expansion would be out of valid range
      // 199-2 would expand to 192 (since prefix "19" + "2" = 192), but 192 < 199
      const { warnings } = normalizePageRange('199-2');
      expect(warnings.some(w => w.includes('Ambiguous'))).toBe(true);
    });

    it('preserves article numbers (5+ digits)', () => {
      const { normalized } = normalizePageRange('12345');
      expect(normalized).toBe('12345');
    });

    it('preserves eLocators (e + digits)', () => {
      const { normalized } = normalizePageRange('e12345');
      expect(normalized).toBe('e12345');
    });

    it('preserves alphanumeric article identifiers', () => {
      const { normalized } = normalizePageRange('S123');
      expect(normalized).toBe('S123');
    });

    it('preserves non-numeric identifiers', () => {
      const { normalized } = normalizePageRange('A123');
      expect(normalized).toBe('A123');
    });

    it('handles mixed ranges and article numbers', () => {
      const { normalized } = normalizePageRange('1-5, 12345, 10-12');
      expect(normalized).toBe('1--5, 12345, 10--12');
    });
  });

  describe('detectKeyConflicts', () => {
    it('detects case-insensitive key conflicts', () => {
      const entries = [
        { type: 'article', key: 'dup', fields: new Map() },
        { type: 'article', key: 'DUP', fields: new Map() }
      ] as any;
      const warnings = detectKeyConflicts(entries);
      expect(warnings.some(w => w.includes('Case-insensitive key conflict'))).toBe(true);
    });

    it('detects suspicious key patterns (prefix with suffix)', () => {
      const entries = [
        { type: 'article', key: 'smith2024', fields: new Map() },
        { type: 'article', key: 'smith2024a', fields: new Map() }
      ] as any;
      const warnings = detectKeyConflicts(entries);
      expect(warnings.some(w => w.includes('Potentially related keys'))).toBe(true);
    });

    it('does not flag unrelated keys', () => {
      const entries = [
        { type: 'article', key: 'smith2024', fields: new Map() },
        { type: 'article', key: 'jones2023', fields: new Map() }
      ] as any;
      const warnings = detectKeyConflicts(entries);
      expect(warnings.length).toBe(0);
    });
  });
});
