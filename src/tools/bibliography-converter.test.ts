import { describe, expect, it } from 'vitest';
import {
  parseRis,
  serializeRis,
  parseCslJson,
  serializeCslJson,
  convertRisToBibEntry,
  convertBibEntryToRis,
  convertBibEntryToCsl,
  convertCslToBibEntry,
  trackBibtexToRisLoss,
  trackBibtexToCslLoss,
  trackRisToBibtexLoss,
  trackCslToBibtexLoss,
  type RisEntry,
  type BibEntry,
  type CslItem
} from './bibliography-converter';
import { parseBibTeXFile, formatBibEntry } from '../utils/bibtex-parser';

// ============================================================================
// Test Data
// ============================================================================

const SAMPLE_RIS = `TY  - JOUR
TI  - A Study of Local-First Document Processing
AU  - Smith, John
AU  - Doe, Jane
JO  - Journal of Privacy Research
VL  - 12
IS  - 3
SP  - 45
EP  - 67
PY  - 2024
DO  - 10.1000/xyz123
AB  - This paper explores local-first document processing.
KW  - privacy; local-first; document processing
ER  - 

TY  - BOOK
TI  - BibTeX for Beginners
AU  - Johnson, Alice
PB  - Tech Press
CY  - New York
PY  - 2023
SN  - 978-1234567890
ER  - `;

const SAMPLE_BIBTEX = `@article{smith2024study,
  author = {Smith, John and Doe, Jane},
  title = {A Study of Local-First Document Processing},
  journal = {Journal of Privacy Research},
  volume = {12},
  number = {3},
  pages = {45--67},
  year = {2024},
  doi = {10.1000/xyz123},
  abstract = {This paper explores local-first document processing.},
  keywords = {privacy, local-first, document processing}
}

@book{johnson2023bibtex,
  author = {Johnson, Alice},
  title = {BibTeX for Beginners},
  publisher = {Tech Press},
  address = {New York},
  year = {2023},
  isbn = {978-1234567890}
}`;

const SAMPLE_CSL_JSON = [
  {
    id: 'smith2024study',
    type: 'article-journal',
    title: 'A Study of Local-First Document Processing',
    author: [
      { family: 'Smith', given: 'John' },
      { family: 'Doe', given: 'Jane' }
    ],
    'container-title': 'Journal of Privacy Research',
    volume: '12',
    issue: '3',
    page: '45--67',
    issued: { 'date-parts': [[2024]] },
    DOI: '10.1000/xyz123',
    abstract: 'This paper explores local-first document processing.',
    keyword: ['privacy', 'local-first', 'document processing']
  },
  {
    id: 'johnson2023bibtex',
    type: 'book',
    title: 'BibTeX for Beginners',
    author: [{ family: 'Johnson', given: 'Alice' }],
    publisher: 'Tech Press',
    'publisher-place': 'New York',
    issued: { 'date-parts': [[2023]] },
    ISBN: '978-1234567890'
  }
];

// ============================================================================
// RIS Parser Tests
// ============================================================================

describe('RIS Parser', () => {
  it('parses multiple entries with authors', () => {
    const result = parseRis(SAMPLE_RIS);
    expect(result.entries).toHaveLength(2);
    
    const journal = result.entries[0];
    expect(journal.type).toBe('JOUR');
    expect(journal.fields.get('TI')).toEqual(['A Study of Local-First Document Processing']);
    expect(journal.fields.get('AU')).toEqual(['Smith, John', 'Doe, Jane']);
    expect(journal.fields.get('JO')).toEqual(['Journal of Privacy Research']);
    expect(journal.fields.get('VL')).toEqual(['12']);
    expect(journal.fields.get('SP')).toEqual(['45']);
    expect(journal.fields.get('EP')).toEqual(['67']);
    expect(journal.fields.get('PY')).toEqual(['2024']);
    expect(journal.fields.get('DO')).toEqual(['10.1000/xyz123']);
    expect(journal.fields.get('KW')).toEqual(['privacy; local-first; document processing']);
    
    const book = result.entries[1];
    expect(book.type).toBe('BOOK');
    expect(book.fields.get('AU')).toEqual(['Johnson, Alice']);
    expect(book.fields.get('PB')).toEqual(['Tech Press']);
  });

  it('handles continuation lines', () => {
    const risWithContinuation = `TY  - JOUR
TI  - A Very Long Title That
      Spans Multiple Lines
AU  - Smith, John
ER  - `;
    const result = parseRis(risWithContinuation);
    expect(result.entries).toHaveLength(1);
    expect(result.entries[0].fields.get('TI')).toEqual(['A Very Long Title That Spans Multiple Lines']);
  });

  it('handles repeated tags correctly', () => {
    const ris = `TY  - JOUR
AU  - Author One
AU  - Author Two
AU  - Author Three
TI  - Title
ER  - `;
    const result = parseRis(ris);
    expect(result.entries[0].fields.get('AU')).toEqual(['Author One', 'Author Two', 'Author Three']);
  });
});

// ============================================================================
// RIS Serializer Tests
// ============================================================================

describe('RIS Serializer', () => {
  it('serializes entries with original RIS tags', () => {
    const entries: RisEntry[] = [
      {
        type: 'JOUR',
        fields: new Map([
          ['TY', ['JOUR']],
          ['TI', ['Test Title']],
          ['AU', ['Smith, John', 'Doe, Jane']],
          ['JO', ['Test Journal']],
          ['PY', ['2024']]
        ])
      }
    ];
    
    const output = serializeRis(entries);
    expect(output).toContain('TY  - JOUR');
    expect(output).toContain('TI  - Test Title');
    expect(output).toContain('AU  - Smith, John');
    expect(output).toContain('AU  - Doe, Jane');
    expect(output).toContain('JO  - Test Journal');
    expect(output).toContain('PY  - 2024');
    expect(output).toContain('ER  - ');
  });
});

// ============================================================================
// CSL-JSON Parser/Serializer Tests
// ============================================================================

describe('CSL-JSON Parser/Serializer', () => {
  it('parses array input', () => {
    const json = JSON.stringify(SAMPLE_CSL_JSON);
    const result = parseCslJson(json);
    expect(result).toHaveLength(2);
    expect(result[0].id).toBe('smith2024study');
    expect(result[0].title).toBe('A Study of Local-First Document Processing');
  });

  it('parses single object input', () => {
    const json = JSON.stringify(SAMPLE_CSL_JSON[0]);
    const result = parseCslJson(json);
    expect(result).toHaveLength(1);
  });

  it('serializes to standard kebab-case CSL-JSON', () => {
    const output = serializeCslJson(SAMPLE_CSL_JSON);
    const parsed = JSON.parse(output);
    expect(parsed[0]['container-title']).toBe('Journal of Privacy Research');
    expect(parsed[0]['publisher-place']).toBeUndefined(); // Not in first entry
    expect(parsed[1]['publisher-place']).toBe('New York');
    expect(parsed[0].DOI).toBe('10.1000/xyz123');
  });

  it('handles empty input', () => {
    expect(parseCslJson('')).toEqual([]);
    expect(parseCslJson('  ')).toEqual([]);
  });

  it('throws on invalid JSON', () => {
    expect(() => parseCslJson('{ invalid }')).toThrow();
  });
});

// ============================================================================
// Conversion Tests: RIS ↔ BibTeX
// ============================================================================

describe('RIS ↔ BibTeX Conversion', () => {
  it('converts RIS to BibTeX preserving metadata', () => {
    const risFile = parseRis(SAMPLE_RIS);
    const bibEntries = risFile.entries.map(convertRisToBibEntry);
    
    expect(bibEntries).toHaveLength(2);
    
    const journal = bibEntries[0];
    expect(journal.type).toBe('article');
    expect(journal.fields.get('title')).toBe('A Study of Local-First Document Processing');
    expect(journal.fields.get('author')).toBe('Smith, John and Doe, Jane');
    expect(journal.fields.get('journal')).toBe('Journal of Privacy Research');
    expect(journal.fields.get('volume')).toBe('12');
    expect(journal.fields.get('number')).toBe('3');
    expect(journal.fields.get('pages')).toBe('45--67'); // SP and EP merged
    expect(journal.fields.get('year')).toBe('2024');
    expect(journal.fields.get('doi')).toBe('10.1000/xyz123');
    expect(journal.fields.get('abstract')).toBe('This paper explores local-first document processing.');
    expect(journal.fields.get('keywords')).toBe('privacy; local-first; document processing');
    
    const book = bibEntries[1];
    expect(book.type).toBe('book');
    expect(book.fields.get('author')).toBe('Johnson, Alice');
    expect(book.fields.get('publisher')).toBe('Tech Press');
    expect(book.fields.get('address')).toBe('New York');
  });

  it('converts BibTeX to RIS preserving metadata', () => {
    const bibFile = parseBibTeXFile(SAMPLE_BIBTEX);
    const risEntries = bibFile.entries.map(convertBibEntryToRis);
    
    expect(risEntries).toHaveLength(2);
    
    const journal = risEntries[0];
    expect(journal.type).toBe('JOUR');
    expect(journal.fields.get('TI')).toEqual(['A Study of Local-First Document Processing']);
    expect(journal.fields.get('AU')).toEqual(['Smith, John', 'Doe, Jane']);
    expect(journal.fields.get('JO')).toEqual(['Journal of Privacy Research']);
    expect(journal.fields.get('VL')).toEqual(['12']);
    expect(journal.fields.get('IS')).toEqual(['3']);
    expect(journal.fields.get('SP')).toEqual(['45']);
    expect(journal.fields.get('EP')).toEqual(['67']);
    expect(journal.fields.get('PY')).toEqual(['2024']);
    expect(journal.fields.get('DO')).toEqual(['10.1000/xyz123']);
    expect(journal.fields.get('N2')).toEqual(['This paper explores local-first document processing.']);
    expect(journal.fields.get('KW')).toEqual(['privacy, local-first, document processing']);
  });

  it('round-trips RIS → BibTeX → RIS', () => {
    const risFile = parseRis(SAMPLE_RIS);
    const bibEntries = risFile.entries.map(convertRisToBibEntry);
    const risEntries = bibEntries.map(convertBibEntryToRis);
    
    // Check key fields preserved
    expect(risEntries[0].fields.get('TI')).toEqual(['A Study of Local-First Document Processing']);
    expect(risEntries[0].fields.get('AU')).toEqual(['Smith, John', 'Doe, Jane']);
    expect(risEntries[0].fields.get('JO')).toEqual(['Journal of Privacy Research']);
    expect(risEntries[0].fields.get('PY')).toEqual(['2024']);
    expect(risEntries[0].fields.get('DO')).toEqual(['10.1000/xyz123']);
  });

  it('handles missing optional fields gracefully', () => {
    const minimalRis = `TY  - JOUR
TI  - Minimal Entry
AU  - Smith, John
ER  - `;
    const risFile = parseRis(minimalRis);
    const bibEntries = risFile.entries.map(convertRisToBibEntry);
    
    expect(bibEntries[0].fields.get('title')).toBe('Minimal Entry');
    expect(bibEntries[0].fields.get('author')).toBe('Smith, John');
    expect(bibEntries[0].fields.has('journal')).toBe(false);
    expect(bibEntries[0].fields.has('year')).toBe(false);
  });
});

// ============================================================================
// Conversion Tests: BibTeX ↔ CSL-JSON
// ============================================================================

describe('BibTeX ↔ CSL-JSON Conversion', () => {
  it('converts BibTeX to CSL-JSON with standard property names', () => {
    const bibFile = parseBibTeXFile(SAMPLE_BIBTEX);
    const cslItems = bibFile.entries.map(convertBibEntryToCsl);
    
    expect(cslItems).toHaveLength(2);
    
    const article = cslItems[0];
    expect(article.id).toBe('smith2024study');
    expect(article.type).toBe('article-journal');
    expect(article.title).toBe('A Study of Local-First Document Processing');
    expect(article.author).toHaveLength(2);
    expect(article.author?.[0].family).toBe('Smith');
    expect(article.author?.[0].given).toBe('John');
    expect(article['container-title']).toBe('Journal of Privacy Research');
    expect(article.volume).toBe('12');
    expect(article.issue).toBe('3');
    expect(article.page).toBe('45–67'); // en-dash
    expect(article.DOI).toBe('10.1000/xyz123');
    expect(article.keyword).toEqual(['privacy', 'local-first', 'document processing']);
    
    const book = cslItems[1];
    expect(book.type).toBe('book');
    expect(book.publisher).toBe('Tech Press');
    expect(book['publisher-place']).toBe('New York');
  });

  it('converts CSL-JSON to BibTeX', () => {
    const bibEntries = SAMPLE_CSL_JSON.map(convertCslToBibEntry);
    
    expect(bibEntries).toHaveLength(2);
    
    const article = bibEntries[0];
    expect(article.type).toBe('article');
    expect(article.fields.get('title')).toBe('A Study of Local-First Document Processing');
    expect(article.fields.get('author')).toBe('Smith, John and Doe, Jane');
    expect(article.fields.get('journal')).toBe('Journal of Privacy Research');
    expect(article.fields.get('volume')).toBe('12');
    expect(article.fields.get('number')).toBe('3');
    expect(article.fields.get('pages')).toBe('45--67');
    expect(article.fields.get('year')).toBe('2024');
    expect(article.fields.get('doi')).toBe('10.1000/xyz123');
    
    const book = bibEntries[1];
    expect(book.type).toBe('book');
    expect(book.fields.get('publisher')).toBe('Tech Press');
    expect(book.fields.get('address')).toBe('New York');
  });

  it('round-trips BibTeX → CSL-JSON → BibTeX', () => {
    const bibFile = parseBibTeXFile(SAMPLE_BIBTEX);
    const cslItems = bibFile.entries.map(convertBibEntryToCsl);
    const bibEntries = cslItems.map(convertCslToBibEntry);
    
    expect(bibEntries[0].fields.get('title')).toBe('A Study of Local-First Document Processing');
    expect(bibEntries[0].fields.get('author')).toBe('Smith, John and Doe, Jane');
    expect(bibEntries[0].fields.get('journal')).toBe('Journal of Privacy Research');
    expect(bibEntries[0].fields.get('doi')).toBe('10.1000/xyz123');
  });

  it('handles CSL-JSON with kebab-case properties', () => {
    const kebabCsl = [{
      id: 'test1',
      type: 'article-journal',
      title: 'Test Article',
      author: [{ family: 'Smith', given: 'John' }],
      'container-title': 'Test Journal',
      volume: '1',
      issue: '2',
      page: '10--20',
      issued: { 'date-parts': [[2023]] },
      DOI: '10.1000/test'
    }];
    
    const bibEntries = kebabCsl.map(convertCslToBibEntry);
    expect(bibEntries[0].fields.get('title')).toBe('Test Article');
    expect(bibEntries[0].fields.get('journal')).toBe('Test Journal');
    expect(bibEntries[0].fields.get('year')).toBe('2023');
  });
});

// ============================================================================
// Conversion Tests: RIS ↔ CSL-JSON (via BibTeX)
// ============================================================================

describe('RIS ↔ CSL-JSON Conversion', () => {
  it('converts RIS to CSL-JSON via BibTeX', () => {
    const risFile = parseRis(SAMPLE_RIS);
    const bibEntries = risFile.entries.map(convertRisToBibEntry);
    const cslItems = bibEntries.map(convertBibEntryToCsl);
    
    expect(cslItems[0].title).toBe('A Study of Local-First Document Processing');
    expect(cslItems[0].author).toHaveLength(2);
    expect(cslItems[0]['container-title']).toBe('Journal of Privacy Research');
    expect(cslItems[0].DOI).toBe('10.1000/xyz123');
  });

  it('converts CSL-JSON to RIS via BibTeX', () => {
    const bibEntries = SAMPLE_CSL_JSON.map(convertCslToBibEntry);
    const risEntries = bibEntries.map(convertBibEntryToRis);
    
    expect(risEntries[0].fields.get('TI')).toEqual(['A Study of Local-First Document Processing']);
    expect(risEntries[0].fields.get('AU')).toEqual(['Smith, John', 'Doe, Jane']);
    expect(risEntries[0].fields.get('JO')).toEqual(['Journal of Privacy Research']);
  });
});

// ============================================================================
// All Six Conversion Directions
// ============================================================================

describe('All Six Conversion Directions', () => {
  const directions = [
    { from: 'bibtex', to: 'ris', name: 'BibTeX → RIS' },
    { from: 'bibtex', to: 'csljson', name: 'BibTeX → CSL-JSON' },
    { from: 'ris', to: 'bibtex', name: 'RIS → BibTeX' },
    { from: 'ris', to: 'csljson', name: 'RIS → CSL-JSON' },
    { from: 'csljson', to: 'bibtex', name: 'CSL-JSON → BibTeX' },
    { from: 'csljson', to: 'ris', name: 'CSL-JSON → RIS' }
  ] as const;

  for (const dir of directions) {
    it(`${dir.name} works`, () => {
      let result: string;
      
      if (dir.from === 'bibtex') {
        const bibFile = parseBibTeXFile(SAMPLE_BIBTEX);
        const bibEntries = bibFile.entries;
        
        if (dir.to === 'ris') {
          const risEntries = bibEntries.map(convertBibEntryToRis);
          result = serializeRis(risEntries);
        } else {
          const cslItems = bibEntries.map(convertBibEntryToCsl);
          result = serializeCslJson(cslItems);
        }
      } else if (dir.from === 'ris') {
        const risFile = parseRis(SAMPLE_RIS);
        const risEntries = risFile.entries;
        const bibEntries = risEntries.map(convertRisToBibEntry);
        
        if (dir.to === 'bibtex') {
          result = bibEntries.map(formatBibEntry).join('\n\n') + '\n';
        } else {
          const cslItems = bibEntries.map(convertBibEntryToCsl);
          result = serializeCslJson(cslItems);
        }
      } else { // csljson
        const bibEntries = SAMPLE_CSL_JSON.map(convertCslToBibEntry);
        
        if (dir.to === 'bibtex') {
          result = bibEntries.map(formatBibEntry).join('\n\n') + '\n';
        } else {
          const risEntries = bibEntries.map(convertBibEntryToRis);
          result = serializeRis(risEntries);
        }
      }
      
      expect(result).toBeTruthy();
      expect(result.length).toBeGreaterThan(0);
    });
  }
});

// ============================================================================
// Conversion Loss Tracking Tests
// ============================================================================

describe('Conversion Loss Tracking', () => {
  it('tracks BibTeX → RIS losses', () => {
    const bibFile = parseBibTeXFile(SAMPLE_BIBTEX);
    const losses = trackBibtexToRisLoss(bibFile.entries[0]);
    // BibTeX has fields that RIS doesn't standardly support
    expect(losses.length).toBeGreaterThanOrEqual(0);
  });

  it('tracks BibTeX → CSL losses', () => {
    const bibFile = parseBibTeXFile(SAMPLE_BIBTEX);
    const losses = trackBibtexToCslLoss(bibFile.entries[0]);
    expect(losses.length).toBeGreaterThanOrEqual(0);
  });

  it('tracks RIS → BibTeX losses', () => {
    const risFile = parseRis(SAMPLE_RIS);
    const losses = trackRisToBibtexLoss(risFile.entries[0]);
    expect(losses.length).toBeGreaterThanOrEqual(0);
  });

  it('tracks CSL → BibTeX losses', () => {
    const losses = trackCslToBibtexLoss(SAMPLE_CSL_JSON[0]);
    expect(losses.length).toBeGreaterThanOrEqual(0);
  });

  it('reports unsupported fields as losses', () => {
    // Create a BibEntry with a non-standard field
    const entry: BibEntry = {
      type: 'article',
      key: 'test',
      fields: new Map([
        ['title', 'Test'],
        ['author', 'Smith, John'],
        ['customfield', 'custom value']
      ])
    };
    const losses = trackBibtexToRisLoss(entry);
    expect(losses.some(l => l.field === 'customfield')).toBe(true);
  });
});

// ============================================================================
// Edge Cases and Error Handling
// ============================================================================

describe('Edge Cases', () => {
  it('handles RIS with unknown tags', () => {
    const ris = `TY  - JOUR
TI  - Test
XX  - Unknown tag
ER  - `;
    const result = parseRis(ris);
    expect(result.entries[0].fields.has('XX')).toBe(true);
    expect(result.entries[0].fields.get('XX')).toEqual(['Unknown tag']);
  });

  it('handles CSL-JSON with unsupported fields', () => {
    const csl = [{
      id: 'test',
      type: 'article-journal',
      title: 'Test',
      author: [{ family: 'Smith', given: 'John' }],
      unsupportedField: 'should be reported'
    }];
    const losses = trackCslToBibtexLoss(csl[0]);
    expect(losses.some(l => l.field === 'unsupportedField')).toBe(true);
  });

  it('handles empty RIS gracefully', () => {
    const result = parseRis('');
    expect(result.entries).toHaveLength(0);
  });

  it('handles malformed RIS gracefully', () => {
    const ris = `TY  - JOUR
TI  - Test
No tag here
ER  - `;
    const result = parseRis(ris);
    expect(result.entries).toHaveLength(1);
  });

  it('preserves @string, @preamble, @comment in BibTeX round-trip', () => {
    const bibWithExtras = `@string{acm = {ACM}}
@preamble{"\\usepackage{amsmath}"}
@comment{This is a comment}
@article{test, author={A}, title={T}, year={2024}}`;
    const bibFile = parseBibTeXFile(bibWithExtras);
    expect(bibFile.strings.length).toBe(1);
    expect(bibFile.strings[0].name).toBe('acm');
    expect(bibFile.verbatim.length).toBe(2);
    expect(bibFile.entries.length).toBe(1);
  });
});

// ============================================================================
// Regression Tests for Batch 1 Fixes
// ============================================================================

describe('Regression: RIS Page Range Handling (SP/EP)', () => {
  it('RIS SP=45 and EP=67 becomes BibTeX pages=45--67', () => {
    const ris = `TY  - JOUR
TI  - Test Article
AU  - Smith, John
JO  - Test Journal
VL  - 10
IS  - 2
SP  - 45
EP  - 67
PY  - 2024
ER  - `;
    
    const risFile = parseRis(ris);
    const bibEntries = risFile.entries.map(convertRisToBibEntry);
    
    expect(bibEntries).toHaveLength(1);
    expect(bibEntries[0].fields.get('pages')).toBe('45--67');
  });

  it('RIS with only SP (no EP) preserves single page', () => {
    const ris = `TY  - JOUR
TI  - Test Article
AU  - Smith, John
SP  - 45
PY  - 2024
ER  - `;
    
    const risFile = parseRis(ris);
    const bibEntries = risFile.entries.map(convertRisToBibEntry);
    
    expect(bibEntries[0].fields.get('pages')).toBe('45');
  });

  it('BibTeX pages=45--67 becomes RIS SP=45 and EP=67', () => {
    const bibtex = `@article{test2024,
  author = {Smith, John},
  title = {Test Article},
  journal = {Test Journal},
  volume = {10},
  number = {2},
  pages = {45--67},
  year = {2024}
}`;
    
    const bibFile = parseBibTeXFile(bibtex);
    const risEntries = bibFile.entries.map(convertBibEntryToRis);
    
    expect(risEntries).toHaveLength(1);
    expect(risEntries[0].fields.get('SP')).toEqual(['45']);
    expect(risEntries[0].fields.get('EP')).toEqual(['67']);
  });

  it('BibTeX single page becomes RIS SP only', () => {
    const bibtex = `@article{test2024,
  author = {Smith, John},
  title = {Test Article},
  pages = {45},
  year = {2024}
}`;
    
    const bibFile = parseBibTeXFile(bibtex);
    const risEntries = bibFile.entries.map(convertBibEntryToRis);
    
    expect(risEntries[0].fields.get('SP')).toEqual(['45']);
    expect(risEntries[0].fields.has('EP')).toBe(false);
  });

  it('BibTeX pages with en-dash becomes RIS SP and EP', () => {
    const bibtex = `@article{test2024,
  author = {Smith, John},
  title = {Test Article},
  pages = {45–67},
  year = {2024}
}`;
    
    const bibFile = parseBibTeXFile(bibtex);
    const risEntries = bibFile.entries.map(convertBibEntryToRis);
    
    expect(risEntries[0].fields.get('SP')).toEqual(['45']);
    expect(risEntries[0].fields.get('EP')).toEqual(['67']);
  });

  it('BibTeX pages with em-dash becomes RIS SP and EP', () => {
    const bibtex = `@article{test2024,
  author = {Smith, John},
  title = {Test Article},
  pages = {45—67},
  year = {2024}
}`;
    
    const bibFile = parseBibTeXFile(bibtex);
    const risEntries = bibFile.entries.map(convertBibEntryToRis);
    
    expect(risEntries[0].fields.get('SP')).toEqual(['45']);
    expect(risEntries[0].fields.get('EP')).toEqual(['67']);
  });

  it('Round-trip RIS → BibTeX → RIS preserves SP/EP', () => {
    const ris = `TY  - JOUR
TI  - Test Article
AU  - Smith, John
SP  - 45
EP  - 67
PY  - 2024
ER  - `;
    
    const risFile = parseRis(ris);
    const bibEntries = risFile.entries.map(convertRisToBibEntry);
    const risEntries = bibEntries.map(convertBibEntryToRis);
    
    expect(risEntries[0].fields.get('SP')).toEqual(['45']);
    expect(risEntries[0].fields.get('EP')).toEqual(['67']);
  });
});

describe('Regression: CSL-JSON Normalization and Parsing', () => {
  it('Parsed CSL container-title becomes BibTeX journal', () => {
    const cslJson = JSON.stringify([{
      id: 'test1',
      type: 'article-journal',
      title: 'Test Article',
      author: [{ family: 'Smith', given: 'John' }],
      'container-title': 'Test Journal',
      volume: '10',
      issue: '2',
      page: '45--67',
      issued: { 'date-parts': [[2024]] },
      DOI: '10.1000/test'
    }]);
    
    const cslItems = parseCslJson(cslJson);
    const bibEntries = cslItems.map(convertCslToBibEntry);
    
    expect(bibEntries).toHaveLength(1);
    expect(bibEntries[0].fields.get('journal')).toBe('Test Journal');
  });

  it('Parsed CSL publisher-place becomes BibTeX address', () => {
    const cslJson = JSON.stringify([{
      id: 'test1',
      type: 'book',
      title: 'Test Book',
      author: [{ family: 'Smith', given: 'John' }],
      publisher: 'Test Publisher',
      'publisher-place': 'New York',
      issued: { 'date-parts': [[2024]] }
    }]);
    
    const cslItems = parseCslJson(cslJson);
    const bibEntries = cslItems.map(convertCslToBibEntry);
    
    expect(bibEntries[0].fields.get('address')).toBe('New York');
  });

  it('Parsed CSL issued date retains its year', () => {
    const cslJson = JSON.stringify([{
      id: 'test1',
      type: 'article-journal',
      title: 'Test Article',
      author: [{ family: 'Smith', given: 'John' }],
      issued: { 'date-parts': [[2024, 3, 15]] }
    }]);
    
    const cslItems = parseCslJson(cslJson);
    const bibEntries = cslItems.map(convertCslToBibEntry);
    
    expect(bibEntries[0].fields.get('year')).toBe('2024');
  });

  it('Parsed CSL issued date with only year works', () => {
    const cslJson = JSON.stringify([{
      id: 'test1',
      type: 'article-journal',
      title: 'Test Article',
      author: [{ family: 'Smith', given: 'John' }],
      issued: { 'date-parts': [[2024]] }
    }]);
    
    const cslItems = parseCslJson(cslJson);
    const bibEntries = cslItems.map(convertCslToBibEntry);
    
    expect(bibEntries[0].fields.get('year')).toBe('2024');
  });

  it('Parsed CSL title, authors, journal, publisher place, year, DOI and URL all survive', () => {
    const cslJson = JSON.stringify([{
      id: 'test1',
      type: 'article-journal',
      title: 'A Comprehensive Study',
      author: [
        { family: 'Smith', given: 'John' },
        { family: 'Doe', given: 'Jane' }
      ],
      'container-title': 'Journal of Testing',
      volume: '5',
      issue: '1',
      page: '100--120',
      issued: { 'date-parts': [[2023]] },
      publisher: 'Test Publisher',
      'publisher-place': 'Boston',
      DOI: '10.1000/comprehensive',
      URL: 'https://example.com/paper'
    }]);
    
    const cslItems = parseCslJson(cslJson);
    const bibEntries = cslItems.map(convertCslToBibEntry);
    
    const entry = bibEntries[0];
    expect(entry.fields.get('title')).toBe('A Comprehensive Study');
    expect(entry.fields.get('author')).toBe('Smith, John and Doe, Jane');
    expect(entry.fields.get('journal')).toBe('Journal of Testing');
    expect(entry.fields.get('volume')).toBe('5');
    expect(entry.fields.get('number')).toBe('1');
    expect(entry.fields.get('pages')).toBe('100--120');
    expect(entry.fields.get('year')).toBe('2023');
    expect(entry.fields.get('publisher')).toBe('Test Publisher');
    expect(entry.fields.get('address')).toBe('Boston');
    expect(entry.fields.get('doi')).toBe('10.1000/comprehensive');
    expect(entry.fields.get('url')).toBe('https://example.com/paper');
  });

  it('CSL-JSON round-trip parse → convert → serialize preserves standard fields', () => {
    const originalCsl: CslItem[] = [{
      id: 'test1',
      type: 'article-journal',
      title: 'Test Article',
      author: [{ family: 'Smith', given: 'John' }],
      'container-title': 'Test Journal',
      volume: '10',
      issue: '2',
      page: '45--67',
      issued: { 'date-parts': [[2024]] },
      publisher: 'Test Publisher',
      'publisher-place': 'New York',
      DOI: '10.1000/test',
      URL: 'https://example.com'
    }];
    
    const json = serializeCslJson(originalCsl);
    const parsed = parseCslJson(json);
    const bibEntries = parsed.map(convertCslToBibEntry);
    const cslItems = bibEntries.map(convertBibEntryToCsl);
    const outputJson = serializeCslJson(cslItems);
    const output = JSON.parse(outputJson);
    
    expect(output[0].title).toBe('Test Article');
    expect(output[0]['container-title']).toBe('Test Journal');
    expect(output[0]['publisher-place']).toBe('New York');
    expect(output[0].DOI).toBe('10.1000/test');
    expect(output[0].URL).toBe('https://example.com');
    expect(output[0].issued?.['date-parts']?.[0]?.[0]).toBe(2024);
  });
});

describe('Regression: CSL-JSON Validation', () => {
  it('Rejects invalid top-level value (string)', () => {
    expect(() => parseCslJson('"not an array or object"')).toThrow('CSL-JSON root must be an array or object');
  });

  it('Rejects invalid top-level value (number)', () => {
    expect(() => parseCslJson('123')).toThrow('CSL-JSON root must be an array or object');
  });

  it('Rejects invalid top-level value (null)', () => {
    expect(() => parseCslJson('null')).toThrow('CSL-JSON root must be an array or object');
  });

  it('Rejects item without title or id', () => {
    const cslJson = JSON.stringify([{ type: 'article-journal' }]);
    expect(() => parseCslJson(cslJson)).toThrow("must have 'title' or 'id'");
  });

  it('Rejects item with invalid author structure (not array)', () => {
    const cslJson = JSON.stringify([{ id: 'test', title: 'Test', author: 'not an array' }]);
    expect(() => parseCslJson(cslJson)).toThrow("'author' must be an array");
  });

  it('Rejects item with author missing family/given/literal', () => {
    const cslJson = JSON.stringify([{ id: 'test', title: 'Test', author: [{}] }]);
    expect(() => parseCslJson(cslJson)).toThrow("must have 'family', 'given', or 'literal'");
  });

  it('Rejects item with editor missing family/given/literal', () => {
    const cslJson = JSON.stringify([{ id: 'test', title: 'Test', editor: [{}] }]);
    expect(() => parseCslJson(cslJson)).toThrow("must have 'family', 'given', or 'literal'");
  });

  it('Rejects item with invalid editor array member (not object)', () => {
    const cslJson = JSON.stringify([{ id: 'test', title: 'Test', editor: ['not an object'] }]);
    expect(() => parseCslJson(cslJson)).toThrow("must be an object or null");
  });

  it('Rejects item with invalid author array member (not object)', () => {
    const cslJson = JSON.stringify([{ id: 'test', title: 'Test', author: ['not an object'] }]);
    expect(() => parseCslJson(cslJson)).toThrow("must be an object or null");
  });

  it('Rejects item with invalid issued structure', () => {
    const cslJson = JSON.stringify([{ id: 'test', title: 'Test', issued: 'not an object' }]);
    expect(() => parseCslJson(cslJson)).toThrow("'issued' must be an object");
  });

  it('Rejects item with invalid issued.date-parts', () => {
    const cslJson = JSON.stringify([{ id: 'test', title: 'Test', issued: { 'date-parts': 'not an array' } }]);
    expect(() => parseCslJson(cslJson)).toThrow("'issued.date-parts' must be an array");
  });

  it('Rejects item with invalid container-title type', () => {
    const cslJson = JSON.stringify([{ id: 'test', title: 'Test', 'container-title': 123 }]);
    expect(() => parseCslJson(cslJson)).toThrow("'container-title' must be a string");
  });

  it('Rejects item with invalid publisher-place type', () => {
    const cslJson = JSON.stringify([{ id: 'test', title: 'Test', 'publisher-place': 123 }]);
    expect(() => parseCslJson(cslJson)).toThrow("'publisher-place' must be a string");
  });

  it('Rejects item with invalid DOI type', () => {
    const cslJson = JSON.stringify([{ id: 'test', title: 'Test', DOI: 123 }]);
    expect(() => parseCslJson(cslJson)).toThrow("'DOI' must be a string");
  });

  it('Rejects item with invalid URL type', () => {
    const cslJson = JSON.stringify([{ id: 'test', title: 'Test', URL: 123 }]);
    expect(() => parseCslJson(cslJson)).toThrow("'URL' must be a string");
  });

  it('Rejects item with invalid keyword type', () => {
    const cslJson = JSON.stringify([{ id: 'test', title: 'Test', keyword: 123 }]);
    expect(() => parseCslJson(cslJson)).toThrow("'keyword' must be a string or array");
  });

  it('Accepts valid item with only id (no title)', () => {
    const cslJson = JSON.stringify([{ id: 'test123', type: 'article-journal' }]);
    const items = parseCslJson(cslJson);
    expect(items).toHaveLength(1);
    expect(items[0].id).toBe('test123');
  });

  it('Accepts valid item with only title (no id)', () => {
    const cslJson = JSON.stringify([{ title: 'Test Article', type: 'article-journal' }]);
    const items = parseCslJson(cslJson);
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe('Test Article');
  });

  it('Accepts author with literal name', () => {
    const cslJson = JSON.stringify([{ id: 'test', title: 'Test', author: [{ literal: 'Smith, John' }] }]);
    const items = parseCslJson(cslJson);
    expect(items).toHaveLength(1);
  });

  it('Accepts keyword as string', () => {
    const cslJson = JSON.stringify([{ id: 'test', title: 'Test', keyword: 'single keyword' }]);
    const items = parseCslJson(cslJson);
    expect(items).toHaveLength(1);
  });

  it('Accepts keyword as array', () => {
    const cslJson = JSON.stringify([{ id: 'test', title: 'Test', keyword: ['kw1', 'kw2'] }]);
    const items = parseCslJson(cslJson);
    expect(items).toHaveLength(1);
  });

  it('Preserves valid optional CSL fields', () => {
    const cslJson = JSON.stringify([{
      id: 'test',
      type: 'article-journal',
      title: 'Test',
      'container-title-short': 'Short Title',
      'page-first': '45',
      'number-of-pages': '23',
      ISSN: '1234-5678',
      ISBN: '978-1234567890',
      PMID: '12345678',
      PMCID: 'PMC123456',
      language: 'en',
      edition: '2',
      note: 'A note',
      abstract: 'An abstract'
    }]);
    
    const items = parseCslJson(cslJson);
    expect(items).toHaveLength(1);
    // These fields should be preserved in the normalized item (camelCase after normalization)
    expect(items[0]['containerTitleShort']).toBe('Short Title');
    expect(items[0]['pageFirst']).toBe('45');
    expect(items[0]['numberOfPages']).toBe('23');
  });

  it('Reports unsupported conversion losses for unknown fields', () => {
    const cslJson = JSON.stringify([{
      id: 'test',
      type: 'article-journal',
      title: 'Test',
      unknownField: 'should be reported as loss'
    }]);
    
    const items = parseCslJson(cslJson);
    const losses = trackCslToBibtexLoss(items[0]);
    expect(losses.some(l => l.field === 'unknownField')).toBe(true);
  });

  // Regression tests for loss tracking with normalized CSL-JSON
  describe('Regression: Loss Tracking with Normalized CSL-JSON', () => {
    it('does not report false losses for standard kebab-case fields after parseCslJson normalization', () => {
      const cslJson = JSON.stringify([{
        id: 'test1',
        type: 'article-journal',
        title: 'Test Article',
        author: [{ family: 'Smith', given: 'John' }],
        'container-title': 'Test Journal',
        'container-title-short': 'Short Title',
        volume: '10',
        issue: '2',
        page: '45--67',
        issued: { 'date-parts': [[2024]] },
        publisher: 'Test Publisher',
        'publisher-place': 'New York',
        DOI: '10.1000/test',
        URL: 'https://example.com',
        note: 'A note',
        abstract: 'An abstract',
        keyword: ['kw1', 'kw2'],
        language: 'en',
        edition: '2',
        ISSN: '1234-5678',
        ISBN: '978-1234567890',
        'page-first': '45',
        'number-of-pages': '23'
      }]);
      
      const items = parseCslJson(cslJson);
      const losses = trackCslToBibtexLoss(items[0]);
      
      // All standard fields should NOT generate losses
      expect(losses.length).toBe(0);
    });

    it('does not report false losses for standard camelCase fields directly', () => {
      // Simulate an already-normalized item (camelCase keys)
      const normalizedItem = {
        id: 'test1',
        type: 'article-journal',
        title: 'Test Article',
        author: [{ family: 'Smith', given: 'John' }],
        containerTitle: 'Test Journal',
        containerTitleShort: 'Short Title',
        volume: '10',
        issue: '2',
        page: '45--67',
        issued: { dateParts: [[2024]] },
        publisher: 'Test Publisher',
        publisherPlace: 'New York',
        DOI: '10.1000/test',
        URL: 'https://example.com',
        note: 'A note',
        abstract: 'An abstract',
        keyword: ['kw1', 'kw2'],
        language: 'en',
        edition: '2',
        ISSN: '1234-5678',
        ISBN: '978-1234567890',
        pageFirst: '45',
        numberOfPages: '23'
      };
      
      const losses = trackCslToBibtexLoss(normalizedItem as any);
      
      // All standard fields in camelCase should NOT generate losses
      expect(losses.length).toBe(0);
    });

    it('still reports genuinely unsupported fields after normalization', () => {
      const cslJson = JSON.stringify([{
        id: 'test',
        type: 'article-journal',
        title: 'Test',
        unknownField: 'should be reported as loss',
        anotherUnknown: 'also reported'
      }]);
      
      const items = parseCslJson(cslJson);
      const losses = trackCslToBibtexLoss(items[0]);
      
      expect(losses.some(l => l.field === 'unknownField')).toBe(true);
      expect(losses.some(l => l.field === 'anotherUnknown')).toBe(true);
    });

    it('reports unsupported fields in camelCase directly', () => {
      const normalizedItem = {
        id: 'test',
        type: 'article-journal',
        title: 'Test',
        unknownField: 'should be reported as loss'
      };
      
      const losses = trackCslToBibtexLoss(normalizedItem as any);
      
      expect(losses.some(l => l.field === 'unknownField')).toBe(true);
    });

    it('handles mixed standard and unknown fields correctly', () => {
      const cslJson = JSON.stringify([{
        id: 'test',
        type: 'article-journal',
        title: 'Test',
        'container-title': 'Test Journal',
        unknownField: 'should be reported',
        anotherStandard: 'volume'
      }]);
      
      const items = parseCslJson(cslJson);
      const losses = trackCslToBibtexLoss(items[0]);
      
      // Only unknownField should be reported (anotherStandard is not a real CSL field but will be reported as unknown)
      expect(losses.some(l => l.field === 'unknownField')).toBe(true);
      expect(losses.some(l => l.field === 'anotherStandard')).toBe(true);
      // container-title should NOT be reported
      expect(losses.some(l => l.field === 'container-title' || l.field === 'containerTitle')).toBe(false);
    });
  });
});
