import { describe, expect, it } from 'vitest';
import { parseReferenceInputToCslItems } from './citation-formatter';

describe('citation-formatter parsing', () => {
  it('converts BibTeX input into CSL items', () => {
    const bib = `
      @article{ada2025,
        author = {Lovelace, Ada and Turing, Alan},
        title = {Computing Privately},
        journal = {Journal of Local Tools},
        year = {2025},
        volume = {12},
        pages = {10--25},
        doi = {10.1234/local.2025}
      }
    `;

    const items = parseReferenceInputToCslItems(bib);
    expect(items).toHaveLength(1);
    expect(items[0].id).toBe('ada2025');
    expect(items[0].type).toBe('article-journal');
    expect(items[0].author).toEqual([
      { family: 'Lovelace', given: 'Ada' },
      { family: 'Turing', given: 'Alan' }
    ]);
    expect(items[0].issued?.['date-parts']).toEqual([[2025]]);
    expect(items[0].DOI).toBe('10.1234/local.2025');
  });

  it('falls back to line-by-line parsing for plain-text pasted references', () => {
    const pasted = 'Smith, J. (2023). Offline Writing Tools. Academic Press.';
    const items = parseReferenceInputToCslItems(pasted);
    expect(items).toHaveLength(1);
    expect(items[0].issued?.['date-parts']).toEqual([[2023]]);
    expect(items[0].title).toContain('Offline Writing Tools');
  });

  it('keeps the title after an APA-style author and year marker', () => {
    const items = parseReferenceInputToCslItems(
      'Smith, J. A. & Doe, R. (2023). Privacy-first document processing in browsers. Journal of Local Software, 12(2), 10–25.'
    );
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe('Privacy-first document processing in browsers');
    expect(items[0].issued?.['date-parts']).toEqual([[2023]]);
    expect(items[0].author).toEqual([
      { family: 'Smith', given: 'J. A.' },
      { family: 'Doe', given: 'R.' }
    ]);
  });

  it('preserves braced corporate authors and disambiguates duplicate keys', () => {
    const bib = `
      @techreport{who2024, author={{World Health Organization}}, title={Guidelines.}, year={2024}}
      @article{who2024, author={Lee, Min}, title={Follow-up}, year={2025}}
    `;
    const items = parseReferenceInputToCslItems(bib);
    expect(items).toHaveLength(2);
    expect(items[0].author).toEqual([{ literal: 'World Health Organization' }]);
    expect(items[0].title).toBe('Guidelines');
    expect(items[0].id).not.toBe(items[1].id);
  });
});
