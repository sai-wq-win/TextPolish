import { describe, expect, it } from 'vitest';
import { formatBibEntry, normaliseBibTitle, parseBibTeX } from './bibtex-parser';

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
