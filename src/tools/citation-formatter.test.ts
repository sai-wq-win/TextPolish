import { describe, expect, it } from 'vitest';
import { citationFormatterTool, parseReferenceInputToCslItems } from './citation-formatter';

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

  it('preserves 3-author APA plain text, BibTeX corporate & names, suffixes, and renders all 5 CSL styles cleanly', async () => {
    const apaThree =
      'Smith, J. A., Lee, K., & Doe, R. (2023). Privacy Tools in Practice. Journal of Testing, 4(1), 1-9.';
    const parsedApa = parseReferenceInputToCslItems(apaThree);
    expect(parsedApa[0].author).toHaveLength(3);
    expect(parsedApa[0].author?.[1]).toEqual({ family: 'Lee', given: 'K.' });

    const bib = new File(
      [
        `@article{corp2024,
          author = {{Procter & Gamble} and Smith, Jane, Jr.},
          title = {Local Citations},
          journal = {J. Tests},
          year = {2024},
          volume = {5},
          number = {2},
          pages = {10--20},
          doi = {10.1000/abc}
        }`
      ],
      'refs.bib'
    );

    const corpItems = parseReferenceInputToCslItems(await bib.text());
    expect(corpItems[0].author).toEqual([
      { literal: 'Procter & Gamble' },
      { family: 'Smith', given: 'Jane', suffix: 'Jr.' }
    ]);

    for (const style of ['apa', 'mla', 'harvard', 'ieee', 'chicago']) {
      const res = await citationFormatterTool.run([bib], {
        values: { style, format: 'txt', pastedRefs: '' }
      });
      const text = await res.outputs[0].blob.text();
      expect(text).not.toContain('undefined');
      expect(text).not.toContain('&#38;');
      expect(text).toContain('Local Citations');
    }

    // Parenthesis-delimited BibTeX, missing fields, and URL fallback across all 5 styles
    const edgeBib = new File(
      [
        `@misc{web2024, title={Web Guide}, url={https://example.org/guide}, year={2024}}
         @article(paren, author="Doe, John", title="Undated Paper", journal="J. Notes")`
      ],
      'edge.bib'
    );
    const parenParsed = parseReferenceInputToCslItems(`@article(p1, author="Kim, M.", title="Parens", year=2024)`);
    expect(parenParsed[0].author).toEqual([{ family: 'Kim', given: 'M.' }]);

    for (const style of ['apa', 'mla', 'harvard', 'ieee', 'chicago']) {
      const res = await citationFormatterTool.run([edgeBib], {
        values: { style, format: 'txt', pastedRefs: '' }
      });
      const text = await res.outputs[0].blob.text();
      expect(text).toContain('https://example.org/guide');
      expect(text).not.toContain('J. Notes,.');
      if (style === 'apa') expect(text).toContain('(n.d.)');
    }
  });

  it('normalises DOI URL prefixes, maps BibTeX address to publisher-place, and parses plain-text APA (n.d.)', async () => {
    const bib = new File(
      [
        `@book{press2024, author={Kim, Min}, title={Archival Care}, publisher={MIT Press}, address={Cambridge, MA}, doi={https://doi.org/10.1000/norm}, year={2024}}`
      ],
      'doi-address.bib'
    );
    const items = parseReferenceInputToCslItems(await bib.text());
    expect(items[0].DOI).toBe('10.1000/norm');
    expect(items[0]['publisher-place']).toBe('Cambridge, MA');

    const apaRes = await citationFormatterTool.run([bib], {
      values: { style: 'apa', format: 'txt', pastedRefs: '' }
    });
    const apaText = await apaRes.outputs[0].blob.text();
    expect(apaText).toContain('https://doi.org/10.1000/norm');
    expect(apaText).not.toContain('https://doi.org/https://doi.org/');

    const plainNd = parseReferenceInputToCslItems('Smith, J. (n.d.). Undated Paper. Journal of Notes.');
    expect(plainNd[0].author).toEqual([{ family: 'Smith', given: 'J.' }]);
    expect(plainNd[0].title).toBe('Undated Paper');
    expect(plainNd[0]['container-title']).toBe('Journal of Notes');
    expect(plainNd[0].issued).toBeUndefined();
  });
});

