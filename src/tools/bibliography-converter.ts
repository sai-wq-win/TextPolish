import { t } from '../i18n';
import {
  parseBibTeXFile,
  formatBibEntry,
  type BibEntry,
  normalizePageRange,
  findProtectedSegments,
  applySentenceCaseWithProtection,
  detectKeyConflicts
} from '../utils/bibtex-parser';
import { readTextFromFile } from '../utils/format';
import type { Tool } from './types';
import { UserInputError } from '../utils/pdf-utils';

// Re-export types and utilities for testing
export type { BibEntry };
export { normalizePageRange, findProtectedSegments, applySentenceCaseWithProtection, detectKeyConflicts };

// ============================================================================
// RIS Parser and Serializer
// ============================================================================

export interface RisEntry {
  type: string;
  /** Original RIS tags as keys (e.g., 'AU', 'TI', 'JO'), values are arrays for repeated tags */
  fields: Map<string, string[]>;
}

export interface RisFile {
  entries: RisEntry[];
}

/** Maps original RIS tags to internal normalized field names for conversion */
const RIS_TAG_TO_FIELD: Record<string, string> = {
  'AU': 'author',
  'A1': 'author',
  'A2': 'author',
  'A3': 'author',
  'A4': 'author',
  'ED': 'editor',
  'TI': 'title',
  'T1': 'title',
  'T2': 'journal',
  'T3': 'booktitle',
  'JO': 'journal',
  'JF': 'journal',
  'JA': 'journal',
  'VL': 'volume',
  'IS': 'number',
  'SP': 'pages',
  'EP': 'pages',
  'PY': 'year',
  'YR': 'year',
  'DA': 'date',
  'PB': 'publisher',
  'CY': 'address',
  'DO': 'doi',
  'UR': 'url',
  'AB': 'note', // abstract -> note in BibTeX
  'N1': 'note',
  'N2': 'abstract',
  'KW': 'keywords',
  'K1': 'keywords',
  'K2': 'keywords',
  'SN': 'issn',
  'BN': 'isbn',
  'LA': 'language',
  'ET': 'edition',
  'ID': 'key',
  'ER': 'end'
} as const;

/** Reverse mapping for serialization: internal field -> primary RIS tag */
const FIELD_TO_PRIMARY_RIS_TAG: Record<string, string> = {
  'author': 'AU',
  'editor': 'ED',
  'title': 'TI',
  'journal': 'JO',
  'booktitle': 'T3',
  'volume': 'VL',
  'number': 'IS',
  'pages': 'SP',
  'year': 'PY',
  'publisher': 'PB',
  'address': 'CY',
  'doi': 'DO',
  'url': 'UR',
  'note': 'N1',
  'abstract': 'N2',
  'keywords': 'KW',
  'issn': 'SN',
  'isbn': 'BN',
  'language': 'LA',
  'edition': 'ET',
  'key': 'ID'
} as const;

// Suppress unused variable warnings (kept for reference and future use)
void RIS_TAG_TO_FIELD;
void FIELD_TO_PRIMARY_RIS_TAG;

const BIB_TO_RIS_TYPE: Record<string, string> = {
  'article': 'JOUR',
  'book': 'BOOK',
  'incollection': 'CHAP',
  'inproceedings': 'CONF',
  'conference': 'CONF',
  'phdthesis': 'THES',
  'mastersthesis': 'THES',
  'techreport': 'RPRT',
  'misc': 'GEN',
  'unpublished': 'UNPB',
  'proceedings': 'CONF',
  'inbook': 'CHAP',
  'manual': 'GEN'
};

/** RIS continuation line prefix (6 spaces) */
const RIS_CONTINUATION = '      ';

function parseRis(rawInput: string): RisFile {
  const entries: RisEntry[] = [];
  const lines = rawInput.replace(/\r\n?/g, '\n').split('\n');
  let currentEntry: RisEntry | null = null;
  let lastTag = '';

  for (const rawLine of lines) {
    if (rawLine.length < 6) continue;

    // Handle continuation lines (start with 6 spaces)
    if (rawLine.startsWith(RIS_CONTINUATION)) {
      if (currentEntry && lastTag) {
        const content = rawLine.slice(6).trim();
        if (content) {
          const existing = currentEntry.fields.get(lastTag) ?? [];
          // Append to the last value for this tag (continuation)
          const lastIndex = existing.length - 1;
          if (lastIndex >= 0) {
            existing[lastIndex] = existing[lastIndex] + ' ' + content;
          } else {
            existing.push(content);
          }
          currentEntry.fields.set(lastTag, existing);
        }
      }
      continue;
    }

    const tag = rawLine.slice(0, 2);
    const content = rawLine.slice(6).trim();

    if (tag === 'TY') {
      if (currentEntry) entries.push(currentEntry);
      currentEntry = { type: content, fields: new Map() };
      lastTag = '';
    } else if (tag === 'ER') {
      if (currentEntry) entries.push(currentEntry);
      currentEntry = null;
      lastTag = '';
    } else if (currentEntry && content) {
      // Store with original RIS tag
      const existing = currentEntry.fields.get(tag) ?? [];
      existing.push(content);
      currentEntry.fields.set(tag, existing);
      lastTag = tag;
    }
  }

  return { entries };
}

function serializeRis(entries: RisEntry[]): string {
  const lines: string[] = [];
  for (const entry of entries) {
    lines.push(`TY  - ${entry.type}`);
    
    // Output in standard RIS order
    const orderedTags = [
      'ID', 'TI', 'T1', 'T2', 'T3', 'AU', 'A1', 'A2', 'A3', 'A4',
      'ED', 'JO', 'JF', 'JA', 'VL', 'IS', 'SP', 'EP',
      'PY', 'YR', 'DA', 'PB', 'CY', 'DO', 'UR',
      'AB', 'N1', 'N2', 'KW', 'K1', 'K2', 'SN', 'BN', 'LA', 'ET'
    ];
    
    const seen = new Set<string>();
    for (const tag of orderedTags) {
      const values = entry.fields.get(tag);
      if (values) {
        for (const value of values) {
          lines.push(`${tag.padEnd(2)}  - ${value}`);
        }
        seen.add(tag);
      }
    }
    // Any remaining tags not in ordered list
    for (const [tag, values] of entry.fields) {
      if (!seen.has(tag) && tag !== 'TY' && tag !== 'ER') {
        for (const value of values) {
          lines.push(`${tag.padEnd(2)}  - ${value}`);
        }
      }
    }
    
    lines.push('ER  - ');
    lines.push(''); // blank line between entries
  }
  return lines.join('\n');
}

// ============================================================================
// CSL-JSON Parser and Serializer (using standard CSL-JSON property names)
// ============================================================================

/** CSL-JSON item using standard property names (kebab-case) */
export interface CslItem {
  id?: string;
  type?: string;
  title?: string;
  author?: Array<{ family?: string; given?: string; literal?: string; 'non-dropping-particle'?: string }>;
  editor?: Array<{ family?: string; given?: string; literal?: string; 'non-dropping-particle'?: string }>;
  'container-title'?: string;
  'container-title-short'?: string;
  volume?: string;
  issue?: string;
  page?: string;
  issued?: { 'date-parts'?: number[][] };
  publisher?: string;
  'publisher-place'?: string;
  DOI?: string;
  URL?: string;
  note?: string;
  abstract?: string;
  keyword?: string | string[];
  language?: string;
  edition?: string;
  ISSN?: string;
  ISBN?: string;
  'page-first'?: string;
  'number-of-pages'?: string;
  [key: string]: unknown;
}

/** Convert standard CSL-JSON (kebab-case) to internal camelCase for processing */
function normalizeCslItem(item: CslItem): Record<string, unknown> {
  const normalized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(item)) {
    // Convert kebab-case to camelCase for internal use
    const camelKey = key.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
    normalized[camelKey] = value;
  }
  return normalized;
}

/** Convert internal camelCase to standard CSL-JSON kebab-case */
function denormalizeCslItem(item: Record<string, unknown>): CslItem {
  const denormalized: CslItem = {};
  // Fields that should remain uppercase in CSL-JSON
  const uppercaseFields = new Set(['DOI', 'URL', 'ISSN', 'ISBN', 'PMID', 'PMCID', 'DOI', 'ORCID']);
  for (const [key, value] of Object.entries(item)) {
    // Convert camelCase to kebab-case for output, but preserve known uppercase fields
    let kebabKey: string;
    if (uppercaseFields.has(key)) {
      kebabKey = key;
    } else {
      kebabKey = key.replace(/([A-Z])/g, '-$1').toLowerCase();
    }
    denormalized[kebabKey] = value as any;
  }
  return denormalized;
}

/** Validates a CSL-JSON item has minimum required structure */
function validateCslItem(item: unknown, index: number): CslItem {
  if (!item || typeof item !== 'object') {
    throw new UserInputError(`CSL-JSON item at index ${index} is not a valid object`);
  }
  
  const obj = item as Record<string, unknown>;
  
  // Check for required/meaningful fields - at least title or id should be present
  const hasTitle = typeof obj.title === 'string' && obj.title.trim().length > 0;
  const hasId = typeof obj.id === 'string' && obj.id.trim().length > 0;
  
  if (!hasTitle && !hasId) {
    throw new UserInputError(`CSL-JSON item at index ${index} missing required field: must have 'title' or 'id'`);
  }
  
  // Validate author structure if present
  if (obj.author !== undefined) {
    if (!Array.isArray(obj.author)) {
      throw new UserInputError(`CSL-JSON item at index ${index}: 'author' must be an array`);
    }
    for (let i = 0; i < obj.author.length; i++) {
      const author = obj.author[i];
      if (author && typeof author === 'object') {
        const hasFamily = typeof (author as any).family === 'string';
        const hasGiven = typeof (author as any).given === 'string';
        const hasLiteral = typeof (author as any).literal === 'string';
        if (!hasFamily && !hasGiven && !hasLiteral) {
          throw new UserInputError(`CSL-JSON item at index ${index}, author[${i}]: must have 'family', 'given', or 'literal'`);
        }
      } else if (author !== null && author !== undefined) {
        throw new UserInputError(`CSL-JSON item at index ${index}, author[${i}]: must be an object or null`);
      }
    }
  }
  
  // Validate editor structure if present
  if (obj.editor !== undefined) {
    if (!Array.isArray(obj.editor)) {
      throw new UserInputError(`CSL-JSON item at index ${index}: 'editor' must be an array`);
    }
    for (let i = 0; i < obj.editor.length; i++) {
      const editor = obj.editor[i];
      if (editor && typeof editor === 'object') {
        const hasFamily = typeof (editor as any).family === 'string';
        const hasGiven = typeof (editor as any).given === 'string';
        const hasLiteral = typeof (editor as any).literal === 'string';
        if (!hasFamily && !hasGiven && !hasLiteral) {
          throw new UserInputError(`CSL-JSON item at index ${index}, editor[${i}]: must have 'family', 'given', or 'literal'`);
        }
      } else if (editor !== null && editor !== undefined) {
        throw new UserInputError(`CSL-JSON item at index ${index}, editor[${i}]: must be an object or null`);
      }
    }
  }
  
  // Validate issued structure if present
  if (obj.issued !== undefined) {
    if (typeof obj.issued !== 'object' || obj.issued === null) {
      throw new UserInputError(`CSL-JSON item at index ${index}: 'issued' must be an object`);
    }
    const issued = obj.issued as Record<string, unknown>;
    if (issued['date-parts'] !== undefined) {
      if (!Array.isArray(issued['date-parts'])) {
        throw new UserInputError(`CSL-JSON item at index ${index}: 'issued.date-parts' must be an array`);
      }
      for (const parts of issued['date-parts']) {
        if (!Array.isArray(parts) || !parts.every(p => typeof p === 'number')) {
          throw new UserInputError(`CSL-JSON item at index ${index}: 'issued.date-parts' must contain arrays of numbers`);
        }
      }
    }
  }
  
  // Validate container-title if present
  if (obj['container-title'] !== undefined && typeof obj['container-title'] !== 'string') {
    throw new UserInputError(`CSL-JSON item at index ${index}: 'container-title' must be a string`);
  }
  
  // Validate publisher-place if present
  if (obj['publisher-place'] !== undefined && typeof obj['publisher-place'] !== 'string') {
    throw new UserInputError(`CSL-JSON item at index ${index}: 'publisher-place' must be a string`);
  }
  
  // Validate DOI if present
  if (obj.DOI !== undefined && typeof obj.DOI !== 'string') {
    throw new UserInputError(`CSL-JSON item at index ${index}: 'DOI' must be a string`);
  }
  
  // Validate URL if present
  if (obj.URL !== undefined && typeof obj.URL !== 'string') {
    throw new UserInputError(`CSL-JSON item at index ${index}: 'URL' must be a string`);
  }
  
  // Validate keyword if present
  if (obj.keyword !== undefined) {
    if (typeof obj.keyword === 'string') {
      // Single string is OK
    } else if (Array.isArray(obj.keyword)) {
      for (const kw of obj.keyword) {
        if (typeof kw !== 'string') {
          throw new UserInputError(`CSL-JSON item at index ${index}: 'keyword' array must contain only strings`);
        }
      }
    } else {
      throw new UserInputError(`CSL-JSON item at index ${index}: 'keyword' must be a string or array`);
    }
  }
  
  return obj as CslItem;
}

function parseCslJson(rawInput: string): CslItem[] {
  const trimmed = rawInput.trim();
  if (!trimmed) return [];
  const parsed = JSON.parse(trimmed);
  
  // Validate top-level structure
  if (!Array.isArray(parsed) && !(parsed && typeof parsed === 'object')) {
    throw new UserInputError('CSL-JSON root must be an array or object');
  }
  
  const items = Array.isArray(parsed) ? parsed : [parsed];
  
  // Validate and normalize each item
  const normalizedItems: CslItem[] = [];
  for (let i = 0; i < items.length; i++) {
    const validated = validateCslItem(items[i], i);
    normalizedItems.push(normalizeCslItem(validated));
  }
  
  return normalizedItems;
}

function serializeCslJson(items: CslItem[]): string {
  // Convert back to standard kebab-case for output
  const standardItems = items.map(denormalizeCslItem);
  return JSON.stringify(standardItems, null, 2);
}

// ============================================================================
// Conversion Functions
// ============================================================================

interface ConversionLoss {
  field: string;
  reason: string;
}

function cslNameToString(name: { family?: string; given?: string; literal?: string; 'non-dropping-particle'?: string }): string {
  if (name.literal) return name.literal;
  const parts: string[] = [];
  if (name.family) {
    if (name['non-dropping-particle']) parts.push(name['non-dropping-particle']);
    parts.push(name.family);
  }
  if (name.given) parts.push(name.given);
  return parts.join(', ');
}

function bibtexToCslNames(bibtexNames: string): Array<{ family?: string; given?: string; literal?: string }> {
  if (!bibtexNames) return [];
  return bibtexNames.split(/\s+and\s+/i).map(name => {
    const trimmed = name.trim();
    if (trimmed.includes(',')) {
      const [family, given] = trimmed.split(',').map(s => s.trim());
      return { family, given };
    }
    return { literal: trimmed };
  });
}

function convertBibEntryToCsl(entry: BibEntry): CslItem {
  const f = entry.fields;
  const typeMap: Record<string, string> = {
    'article': 'article-journal',
    'book': 'book',
    'inproceedings': 'paper-conference',
    'conference': 'paper-conference',
    'incollection': 'chapter',
    'phdthesis': 'thesis',
    'mastersthesis': 'thesis',
    'techreport': 'report',
    'misc': 'webpage',
    'unpublished': 'manuscript'
  };

  const item: CslItem = {
    id: entry.key,
    type: typeMap[entry.type] ?? 'article',
    title: f.get('title') ?? ''
  };

  if (f.get('author')) item.author = bibtexToCslNames(f.get('author')!);
  if (f.get('editor')) item.editor = bibtexToCslNames(f.get('editor')!);
  if (f.get('journal') || f.get('booktitle')) {
    item['container-title'] = f.get('journal') ?? f.get('booktitle');
  }
  if (f.get('publisher')) item.publisher = f.get('publisher');
  if (f.get('address')) item['publisher-place'] = f.get('address');
  if (f.get('volume')) item.volume = f.get('volume');
  if (f.get('number')) item.issue = f.get('number');
  if (f.get('pages')) item.page = f.get('pages')!.replace('--', '–');
  if (f.get('year')) {
    const yearMatch = f.get('year')!.match(/\d{4}/);
    if (yearMatch) item.issued = { 'date-parts': [[Number(yearMatch[0])]] };
  }
  if (f.get('doi')) item.DOI = f.get('doi');
  if (f.get('url')) item.URL = f.get('url');
  if (f.get('note')) item.note = f.get('note');
  if (f.get('abstract')) item.abstract = f.get('abstract');
  if (f.get('keywords')) item.keyword = f.get('keywords')!.split(',').map(s => s.trim());
  if (f.get('language')) item.language = f.get('language');
  if (f.get('edition')) item.edition = f.get('edition');
  if (f.get('issn')) item.ISSN = f.get('issn');
  if (f.get('isbn')) item.ISBN = f.get('isbn');

  return item;
}

function convertCslToBibEntry(item: CslItem): BibEntry {
  const typeMap: Record<string, string> = {
    'article-journal': 'article',
    'article': 'article',
    'book': 'book',
    'paper-conference': 'inproceedings',
    'chapter': 'incollection',
    'thesis': 'phdthesis',
    'report': 'techreport',
    'webpage': 'misc',
    'manuscript': 'unpublished',
    'article-magazine': 'article',
    'article-newspaper': 'article'
  };

  // Handle both kebab-case (standard) and camelCase (internal) property names
  const getProp = (obj: CslItem, ...keys: string[]): unknown => {
    for (const key of keys) {
      // Check exact key first (kebab-case)
      if (key in obj) return obj[key as keyof CslItem];
      // Also check camelCase version (from normalizeCslItem)
      const camelKey = key.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
      if (camelKey in obj) return obj[camelKey as keyof CslItem];
    }
    return undefined;
  };

  const type = typeMap[item.type ?? 'article'] ?? 'article';
  const key = (getProp(item, 'id') as string) ?? `entry${Date.now()}`;
  const fields = new Map<string, string>();

  if (getProp(item, 'title')) fields.set('title', getProp(item, 'title') as string);
  
  // Handle author - can be array of objects or string
  const author = getProp(item, 'author');
  if (author) {
    if (Array.isArray(author)) {
      fields.set('author', author.map(cslNameToString).join(' and '));
    } else if (typeof author === 'string') {
      try {
        const authors = JSON.parse(author) as Array<{ family?: string; given?: string; literal?: string }>;
        if (authors.length > 0) {
          fields.set('author', authors.map(cslNameToString).join(' and '));
        }
      } catch {
        fields.set('author', author);
      }
    }
  }
  
  const editor = getProp(item, 'editor');
  if (editor) {
    if (Array.isArray(editor)) {
      fields.set('editor', editor.map(cslNameToString).join(' and '));
    } else if (typeof editor === 'string') {
      try {
        const editors = JSON.parse(editor) as Array<{ family?: string; given?: string; literal?: string }>;
        if (editors.length > 0) {
          fields.set('editor', editors.map(cslNameToString).join(' and '));
        }
      } catch {
        fields.set('editor', editor);
      }
    }
  }

  // container-title is standard CSL-JSON
  const containerTitle = getProp(item, 'container-title');
  if (containerTitle) fields.set('journal', containerTitle as string);
  
  if (getProp(item, 'volume')) fields.set('volume', getProp(item, 'volume') as string);
  if (getProp(item, 'issue')) fields.set('number', getProp(item, 'issue') as string);
  if (getProp(item, 'page')) fields.set('pages', (getProp(item, 'page') as string).replace('–', '--'));
  
  // issued.date-parts - issued is an object, not a string
  const issued = getProp(item, 'issued');
  if (issued && typeof issued === 'object') {
    const issuedObj = issued as Record<string, unknown>;
    // Check both kebab-case and camelCase
    const dateParts = (issuedObj['date-parts'] ?? issuedObj['dateParts']) as number[][] | undefined;
    if (dateParts?.[0]?.[0]) {
      fields.set('year', String(dateParts[0][0]));
    }
  }
  
  if (getProp(item, 'publisher')) fields.set('publisher', getProp(item, 'publisher') as string);
  if (getProp(item, 'publisher-place')) fields.set('address', getProp(item, 'publisher-place') as string);
  if (getProp(item, 'DOI')) fields.set('doi', getProp(item, 'DOI') as string);
  if (getProp(item, 'URL')) fields.set('url', getProp(item, 'URL') as string);
  if (getProp(item, 'note')) fields.set('note', getProp(item, 'note') as string);
  if (getProp(item, 'abstract')) fields.set('abstract', getProp(item, 'abstract') as string);
  
  const keyword = getProp(item, 'keyword');
  if (keyword) {
    if (Array.isArray(keyword)) {
      fields.set('keywords', keyword.join(', '));
    } else if (typeof keyword === 'string') {
      try {
        const keywords = JSON.parse(keyword) as string[];
        fields.set('keywords', keywords.join(', '));
      } catch {
        fields.set('keywords', keyword);
      }
    }
  }
  
  if (getProp(item, 'language')) fields.set('language', getProp(item, 'language') as string);
  if (getProp(item, 'edition')) fields.set('edition', getProp(item, 'edition') as string);
  if (getProp(item, 'ISSN')) fields.set('issn', getProp(item, 'ISSN') as string);
  if (getProp(item, 'ISBN')) fields.set('isbn', getProp(item, 'ISBN') as string);

  return { type, key, fields };
}

function convertBibEntryToRis(entry: BibEntry): RisEntry {
  const risType = BIB_TO_RIS_TYPE[entry.type] ?? 'GEN';
  const fields = new Map<string, string[]>();

  const addField = (risTag: string, value: string | undefined) => {
    if (value) fields.set(risTag, [value]);
  };

  const addMultiField = (risTag: string, values: string | undefined, splitter = ' and ') => {
    if (values) {
      const parts = values.split(splitter).map(s => s.trim()).filter(Boolean);
      if (parts.length > 0) fields.set(risTag, parts);
    }
  };

  fields.set('TY', [risType]);
  fields.set('ID', [entry.key]);

  // Handle author - can be string or already parsed from CSL-JSON
  const author = entry.fields.get('author');
  if (author) {
    // Check if it's already in CSL format (contains commas and "and")
    if (author.includes(',') && author.includes(' and ')) {
      addMultiField('AU', author);
    } else {
      // Assume it's a simple string, split by " and "
      addMultiField('AU', author);
    }
  }
  
  const editor = entry.fields.get('editor');
  if (editor) {
    if (editor.includes(',') && editor.includes(' and ')) {
      addMultiField('ED', editor);
    } else {
      addMultiField('ED', editor);
    }
  }

  addField('TI', entry.fields.get('title'));
  addField('JO', entry.fields.get('journal'));
  addField('T3', entry.fields.get('booktitle'));
  addField('VL', entry.fields.get('volume'));
  addField('IS', entry.fields.get('number'));
  
  // Handle pages - split into SP and EP if range
  const pages = entry.fields.get('pages');
  if (pages) {
    // Check for range pattern (en-dash, em-dash, or double hyphen)
    const rangeMatch = pages.match(/^(.+?)\s*(?:–|—|--)\s*(.+)$/);
    if (rangeMatch) {
      addField('SP', rangeMatch[1].trim());
      addField('EP', rangeMatch[2].trim());
    } else {
      addField('SP', pages);
    }
  }
  
  addField('PY', entry.fields.get('year'));
  addField('PB', entry.fields.get('publisher'));
  addField('CY', entry.fields.get('address'));
  addField('DO', entry.fields.get('doi'));
  addField('UR', entry.fields.get('url'));
  addField('N1', entry.fields.get('note'));
  addField('N2', entry.fields.get('abstract'));
  addField('KW', entry.fields.get('keywords'));
  addField('SN', entry.fields.get('issn'));
  addField('BN', entry.fields.get('isbn'));
  addField('LA', entry.fields.get('language'));
  addField('ET', entry.fields.get('edition'));

  return { type: risType, fields };
}

function convertRisToBibEntry(risEntry: RisEntry): BibEntry {
  const typeMap: Record<string, string> = {
    'JOUR': 'article',
    'BOOK': 'book',
    'CHAP': 'incollection',
    'CONF': 'inproceedings',
    'THES': 'phdthesis',
    'RPRT': 'techreport',
    'GEN': 'misc',
    'UNPB': 'unpublished'
  };

  const type = typeMap[risEntry.type] ?? 'misc';
  const key = risEntry.fields.get('ID')?.[0] ?? `entry${Date.now()}`;
  const fields = new Map<string, string>();

  const getFirst = (tag: string) => risEntry.fields.get(tag)?.[0];
  const getAllJoined = (tag: string, joiner = ' and ') => risEntry.fields.get(tag)?.join(joiner);

  if (getFirst('TI')) fields.set('title', getFirst('TI')!);
  if (getAllJoined('AU')) fields.set('author', getAllJoined('AU')!);
  if (getAllJoined('ED')) fields.set('editor', getAllJoined('ED')!);
  if (getFirst('JO') || getFirst('JF') || getFirst('JA')) {
    fields.set('journal', getFirst('JO') ?? getFirst('JF') ?? getFirst('JA')!);
  }
  if (getFirst('T3')) fields.set('booktitle', getFirst('T3')!);
  if (getFirst('VL')) fields.set('volume', getFirst('VL')!);
  if (getFirst('IS')) fields.set('number', getFirst('IS')!);
  
  // Handle SP and EP for page ranges
  const sp = getFirst('SP');
  const ep = getFirst('EP');
  if (sp && ep) {
    fields.set('pages', `${sp}--${ep}`);
  } else if (sp) {
    fields.set('pages', sp);
  }
  
  if (getFirst('PY') || getFirst('YR') || getFirst('DA')) {
    fields.set('year', getFirst('PY') ?? getFirst('YR') ?? getFirst('DA')!);
  }
  if (getFirst('PB')) fields.set('publisher', getFirst('PB')!);
  if (getFirst('CY')) fields.set('address', getFirst('CY')!);
  if (getFirst('DO')) fields.set('doi', getFirst('DO')!);
  if (getFirst('UR')) fields.set('url', getFirst('UR')!);
  if (getFirst('N1')) fields.set('note', getFirst('N1')!);
  if (getFirst('N2')) fields.set('abstract', getFirst('N2')!);
  if (getFirst('AB')) fields.set('abstract', getFirst('AB')!);
  if (getFirst('KW') || getFirst('K1') || getFirst('K2')) {
    const kw = getFirst('KW') ?? getFirst('K1') ?? getFirst('K2')!;
    fields.set('keywords', kw);
  }
  if (getFirst('SN')) fields.set('issn', getFirst('SN')!);
  if (getFirst('BN')) fields.set('isbn', getFirst('BN')!);
  if (getFirst('LA')) fields.set('language', getFirst('LA')!);
  if (getFirst('ET')) fields.set('edition', getFirst('ET')!);

  return { type, key, fields };
}

// ============================================================================
// Conversion Loss Tracking
// ============================================================================

function trackBibtexToRisLoss(entry: BibEntry): ConversionLoss[] {
  const losses: ConversionLoss[] = [];
  const supportedFields = new Set(['author', 'editor', 'title', 'journal', 'booktitle', 'volume', 'number', 'pages', 'year', 'publisher', 'address', 'doi', 'url', 'note', 'abstract', 'keywords', 'issn', 'isbn', 'language', 'edition']);
  for (const field of entry.fields.keys()) {
    if (!supportedFields.has(field)) {
      losses.push({ field, reason: 'RIS has no standard tag for this field' });
    }
  }
  // RIS has limited type support
  if (!BIB_TO_RIS_TYPE[entry.type]) {
    losses.push({ field: 'type', reason: `BibTeX type "${entry.type}" mapped to generic RIS type` });
  }
  return losses;
}

function trackBibtexToCslLoss(entry: BibEntry): ConversionLoss[] {
  const losses: ConversionLoss[] = [];
  // CSL-JSON is quite comprehensive, but some BibTeX fields don't map directly
  const specialFields = new Set(['crossref', 'key', 'month', 'series', 'chapter', 'organization', 'school', 'institution', 'howpublished', 'annote']);
  for (const field of entry.fields.keys()) {
    if (specialFields.has(field)) {
      losses.push({ field, reason: 'No direct CSL-JSON equivalent; may be lost' });
    }
  }
  return losses;
}

function trackRisToBibtexLoss(risEntry: RisEntry): ConversionLoss[] {
  const losses: ConversionLoss[] = [];
  // RIS has many tags that don't map cleanly to BibTeX
  // Check against the original RIS tags in the entry
  const supportedTags = new Set(['TY', 'ID', 'AU', 'A1', 'A2', 'A3', 'A4', 'ED', 'TI', 'T1', 'T2', 'T3', 'JO', 'JF', 'JA', 'VL', 'IS', 'SP', 'EP', 'PY', 'YR', 'DA', 'PB', 'CY', 'DO', 'UR', 'AB', 'N1', 'N2', 'KW', 'K1', 'K2', 'SN', 'BN', 'LA', 'ET']);
  for (const tag of risEntry.fields.keys()) {
    if (!supportedTags.has(tag)) {
      losses.push({ field: tag, reason: 'No standard BibTeX equivalent' });
    }
  }
  return losses;
}

function trackRisToCslLoss(risEntry: RisEntry): ConversionLoss[] {
  // Similar to RIS->BibTeX, then BibTeX->CSL
  return trackRisToBibtexLoss(risEntry);
}

/** Convert a key to kebab-case for comparison with supported fields, preserving known uppercase fields */
function toKebabCaseForLossCheck(key: string): string {
  // Fields that should remain uppercase in CSL-JSON (matching denormalizeCslItem)
  const uppercaseFields = new Set(['DOI', 'URL', 'ISSN', 'ISBN', 'PMID', 'PMCID', 'ORCID']);
  if (uppercaseFields.has(key)) {
    return key;
  }
  // Convert camelCase to kebab-case
  return key.replace(/([A-Z])/g, '-$1').toLowerCase();
}

function trackCslToBibtexLoss(item: CslItem): ConversionLoss[] {
  const losses: ConversionLoss[] = [];
  // Check standard CSL-JSON kebab-case properties
  const supportedFields = new Set([
    'id', 'type', 'title', 'author', 'editor', 'container-title', 'container-title-short',
    'volume', 'issue', 'page', 'issued', 'publisher', 'publisher-place', 'DOI', 'URL',
    'note', 'abstract', 'keyword', 'language', 'edition', 'ISSN', 'ISBN',
    'page-first', 'number-of-pages'
  ]);
  for (const key of Object.keys(item)) {
    // Normalize key to kebab-case for comparison (handles both standard and normalized formats)
    const normalizedKey = toKebabCaseForLossCheck(key);
    if (!supportedFields.has(normalizedKey)) {
      losses.push({ field: key, reason: 'No standard BibTeX equivalent' });
    }
  }
  // CSL types that don't map cleanly
  const supportedTypes = new Set(['article-journal', 'article', 'book', 'paper-conference', 'chapter', 'thesis', 'report', 'webpage', 'manuscript', 'article-magazine', 'article-newspaper']);
  if (item.type && !supportedTypes.has(item.type)) {
    losses.push({ field: 'type', reason: `CSL type "${item.type}" mapped to generic BibTeX type` });
  }
  return losses;
}

function trackCslToRisLoss(item: CslItem): ConversionLoss[] {
  // CSL -> BibTeX -> RIS, so similar losses
  return trackCslToBibtexLoss(item);
}

function getFormatLabel(format: string, kind: 'input' | 'output'): string {
  const prefix = kind === 'input' ? 'opt.inputFormat.' : 'opt.outputFormat.';
  switch (format) {
    case 'bibtex': return t(`${prefix}bibtex`);
    case 'ris': return t(`${prefix}ris`);
    case 'csljson': return t(`${prefix}csljson`);
    default: return format;
  }
}

// ============================================================================
// Main Tool
// ============================================================================

export const bibliographyConverterTool: Tool = {
  id: 'bibliography-converter',
  name: 'Bibliography format converter',
  accepts: ['.bib', '.ris', '.json'],
  needs: 0,
  allowEmptyFiles: true,
  desc: 'Convert between BibTeX, RIS, and CSL-JSON formats',
  icon: '<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/><path d="M14 5l-7 7 7 7"/><path d="M10 5l7 7-7 7"/>',
  optionFields: [
    {
      type: 'select',
      key: 'inputFormat',
      label: 'Input format',
      defaultValue: 'bibtex',
      choices: [
        { value: 'bibtex', label: 'BibTeX (.bib)' },
        { value: 'ris', label: 'RIS (.ris)' },
        { value: 'csljson', label: 'CSL-JSON (.json)' }
      ]
    },
    {
      type: 'select',
      key: 'outputFormat',
      label: 'Output format',
      defaultValue: 'ris',
      choices: [
        { value: 'bibtex', label: 'BibTeX (.bib)' },
        { value: 'ris', label: 'RIS (.ris)' },
        { value: 'csljson', label: 'CSL-JSON (.json)' }
      ]
    },
    {
      type: 'textarea',
      key: 'pastedInput',
      label: 'Paste bibliography data (optional if file selected)',
      defaultValue: '',
      placeholder: '@article{key, author={...}, title={...}, year={2024}}'
    },
    {
      type: 'checkbox',
      key: 'reportLoss',
      label: 'Report fields that cannot be converted',
      defaultValue: true
    }
  ],

  async run(files, options) {
    const inputFormat = String(options.values.inputFormat ?? 'bibtex');
    const outputFormat = String(options.values.outputFormat ?? 'ris');
    const reportLoss = Boolean(options.values.reportLoss);
    const pastedInput = String(options.values.pastedInput ?? '').trim();

    if (inputFormat === outputFormat) {
      throw new UserInputError(t('err.bibConvUnsupported', { inputFormat, outputFormat }));
    }

    // Collect input data
    const inputParts: string[] = [];
    for (const file of files) {
      inputParts.push(await readTextFromFile(file, options.onProgress, options.signal));
    }
    if (pastedInput) inputParts.push(pastedInput);

    const combinedInput = inputParts.join('\n\n').trim();
    if (!combinedInput) {
      throw new UserInputError(t('err.bibConvNoInput'));
    }

    let cslItems: CslItem[] = [];
    let bibEntries: BibEntry[] = [];
    let risEntries: RisEntry[] = [];
    let allLosses: ConversionLoss[] = [];

    try {
      // Parse input based on format
      switch (inputFormat) {
        case 'bibtex': {
          const bibFile = parseBibTeXFile(combinedInput);
          bibEntries = bibFile.entries;
          cslItems = bibEntries.map(convertBibEntryToCsl);
          if (reportLoss) {
            for (const entry of bibEntries) {
              allLosses.push(...trackBibtexToCslLoss(entry));
            }
          }
          break;
        }
        case 'ris': {
          const risFile = parseRis(combinedInput);
          risEntries = risFile.entries;
          bibEntries = risEntries.map(convertRisToBibEntry);
          cslItems = bibEntries.map(convertBibEntryToCsl);
          if (reportLoss) {
            for (const entry of risEntries) {
              allLosses.push(...trackRisToCslLoss(entry));
            }
          }
          break;
        }
        case 'csljson': {
          cslItems = parseCslJson(combinedInput);
          if (cslItems.length === 0) {
            throw new UserInputError(t('err.bibConvParse', { format: 'CSL-JSON', message: 'No valid items found' }));
          }
          bibEntries = cslItems.map(convertCslToBibEntry);
          if (reportLoss) {
            for (const item of cslItems) {
              allLosses.push(...trackCslToBibtexLoss(item));
            }
          }
          break;
        }
      }

      // Convert to output format
      let outputText = '';
      let outputMimeType = '';
      let outputExt = '';

      switch (outputFormat) {
        case 'bibtex': {
          // We already have bibEntries from parsing, or need to convert from CSL
          if (inputFormat !== 'bibtex') {
            // bibEntries already populated above
          }
          // Note: @string, @preamble, @comment are lost in conversion
          if (reportLoss && inputFormat !== 'bibtex') {
            allLosses.push({ field: '@string/@preamble/@comment', reason: 'Not preserved in intermediate formats' });
          }
          outputText = bibEntries.map(formatBibEntry).join('\n\n') + '\n';
          outputMimeType = 'application/x-bibtex;charset=utf-8';
          outputExt = 'bib';
          break;
        }
        case 'ris': {
          // Convert to RIS entries
          let risOutEntries: RisEntry[];
          if (inputFormat === 'bibtex') {
            risOutEntries = bibEntries.map(convertBibEntryToRis);
            if (reportLoss) {
              for (const entry of bibEntries) {
                allLosses.push(...trackBibtexToRisLoss(entry));
              }
            }
          } else if (inputFormat === 'csljson') {
            // CSL -> BibTeX -> RIS
            risOutEntries = bibEntries.map(convertBibEntryToRis);
            if (reportLoss) {
              for (const item of cslItems) {
                allLosses.push(...trackCslToRisLoss(item));
              }
            }
          } else {
            risOutEntries = risEntries;
          }
          outputText = serializeRis(risOutEntries);
          outputMimeType = 'application/x-research-info-systems;charset=utf-8';
          outputExt = 'ris';
          break;
        }
        case 'csljson': {
          outputText = serializeCslJson(cslItems);
          outputMimeType = 'application/json;charset=utf-8';
          outputExt = 'json';
          break;
        }
      }

      // Build preview
      const inputFormatLabel = getFormatLabel(inputFormat, 'input');
      const outputFormatLabel = getFormatLabel(outputFormat, 'output');
      const recordCount = cslItems.length || bibEntries.length || risEntries.length;

      const previewLines: string[] = [
        t('prev.bibConvHeader'),
        t('prev.bibConvInput', { format: inputFormatLabel, count: recordCount }),
        t('prev.bibConvOutput', { format: outputFormatLabel }),
        ''
      ];

      if (reportLoss && allLosses.length > 0) {
        previewLines.push(t('prev.bibConvWarnings'));
        // Group losses by field
        const lossMap = new Map<string, Set<string>>();
        for (const loss of allLosses) {
          if (!lossMap.has(loss.field)) lossMap.set(loss.field, new Set());
          lossMap.get(loss.field)!.add(loss.reason);
        }
        for (const [field] of lossMap) {
          previewLines.push(t('prev.bibConvLoss', { field, format: outputFormatLabel }));
        }
      }

      const previewText = previewLines.join('\n');

      return {
        summary: t('sum.bibConvConverted', {
          count: recordCount,
          inputFormat: inputFormatLabel,
          outputFormat: outputFormatLabel
        }),
        previewText,
        outputs: [
          {
            name: `bibliography-converted.${outputExt}`,
            blob: new Blob([outputText], { type: outputMimeType })
          }
        ]
      };

    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') throw error;
      if (error instanceof SyntaxError) {
        throw new UserInputError(t('err.bibConvParse', { format: getFormatLabel(inputFormat, 'input'), message: error.message }));
      }
      throw error;
    }
  }
};

// Re-export conversion utilities for testing
export {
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
  trackRisToCslLoss,
  trackCslToBibtexLoss,
  trackCslToRisLoss,
  type ConversionLoss
};