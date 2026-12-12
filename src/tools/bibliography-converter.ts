import { t } from '../i18n';
import {
  parseBibTeXFile,
  formatBibEntry,
  type BibEntry
} from '../utils/bibtex-parser';
import { readTextFromFile } from '../utils/format';
import type { Tool } from './types';

// ============================================================================
// RIS Parser and Serializer
// ============================================================================

export interface RisEntry {
  type: string;
  fields: Map<string, string[]>;
}

export interface RisFile {
  entries: RisEntry[];
}

const RIS_FIELD_MAP: Record<string, string> = {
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
};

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

function parseRis(rawInput: string): RisFile {
  const entries: RisEntry[] = [];
  const lines = rawInput.replace(/\r\n?/g, '\n').split('\n');
  let currentEntry: RisEntry | null = null;

  for (const line of lines) {
    if (line.length < 6) continue;

    const tag = line.slice(0, 2);
    const content = line.slice(6).trim();

    if (tag === 'TY') {
      if (currentEntry) entries.push(currentEntry);
      currentEntry = { type: content, fields: new Map() };
    } else if (tag === 'ER') {
      if (currentEntry) entries.push(currentEntry);
      currentEntry = null;
    } else if (currentEntry && content) {
      const fieldName = RIS_FIELD_MAP[tag] ?? tag.toLowerCase();
      const existing = currentEntry.fields.get(fieldName) ?? [];
      existing.push(content);
      currentEntry.fields.set(fieldName, existing);
    }
  }

  return { entries };
}

function serializeRis(entries: RisEntry[]): string {
  const lines: string[] = [];
  for (const entry of entries) {
    lines.push(`TY  - ${entry.type}`);
    for (const [field, values] of entry.fields) {
      for (const value of values) {
        lines.push(`${field.padEnd(2)}  - ${value}`);
      }
    }
    lines.push('ER  - ');
    lines.push(''); // blank line between entries
  }
  return lines.join('\n');
}

// ============================================================================
// CSL-JSON Parser and Serializer
// ============================================================================

export interface CslItem {
  id?: string;
  type?: string;
  title?: string;
  author?: Array<{ family?: string; given?: string; literal?: string }>;
  editor?: Array<{ family?: string; given?: string; literal?: string }>;
  containerTitle?: string;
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
  [key: string]: unknown;
}

function parseCslJson(rawInput: string): CslItem[] {
  const trimmed = rawInput.trim();
  if (!trimmed) return [];
  const parsed = JSON.parse(trimmed);
  if (Array.isArray(parsed)) return parsed;
  if (parsed && typeof parsed === 'object') return [parsed];
  return [];
}

function serializeCslJson(items: CslItem[]): string {
  return JSON.stringify(items, null, 2);
}

// ============================================================================
// Conversion Functions
// ============================================================================

interface ConversionLoss {
  field: string;
  reason: string;
}

function cslNameToString(name: { family?: string; given?: string; literal?: string }): string {
  if (name.literal) return name.literal;
  const parts: string[] = [];
  if (name.family) parts.push(name.family);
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
    item.containerTitle = f.get('journal') ?? f.get('booktitle');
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

  const type = typeMap[item.type ?? 'article'] ?? 'article';
  const key = item.id ?? `entry${Date.now()}`;
  const fields = new Map<string, string>();

  if (item.title) fields.set('title', item.title);
  if (item.author && item.author.length > 0) {
    fields.set('author', item.author.map(cslNameToString).join(' and '));
  }
  if (item.editor && item.editor.length > 0) {
    fields.set('editor', item.editor.map(cslNameToString).join(' and '));
  }
  if (item.containerTitle) fields.set('journal', item.containerTitle);
  if (item.volume) fields.set('volume', item.volume);
  if (item.issue) fields.set('number', item.issue);
  if (item.page) fields.set('pages', item.page);
  if (item.issued?.['date-parts']?.[0]?.[0]) {
    fields.set('year', String(item.issued['date-parts'][0][0]));
  }
  if (item.publisher) fields.set('publisher', item.publisher);
  if (item['publisher-place']) fields.set('address', item['publisher-place']);
  if (item.DOI) fields.set('doi', item.DOI);
  if (item.URL) fields.set('url', item.URL);
  if (item.note) fields.set('note', item.note);
  if (item.abstract) fields.set('abstract', item.abstract);
  if (item.keyword) {
    const kw = Array.isArray(item.keyword) ? item.keyword.join(', ') : item.keyword;
    fields.set('keywords', kw);
  }
  if (item.language) fields.set('language', item.language);
  if (item.edition) fields.set('edition', item.edition);
  if (item.ISSN) fields.set('issn', item.ISSN);
  if (item.ISBN) fields.set('isbn', item.ISBN);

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

  addMultiField('AU', entry.fields.get('author'));
  addMultiField('ED', entry.fields.get('editor'));
  addField('TI', entry.fields.get('title'));
  addField('JO', entry.fields.get('journal'));
  addField('T3', entry.fields.get('booktitle'));
  addField('VL', entry.fields.get('volume'));
  addField('IS', entry.fields.get('number'));
  addField('SP', entry.fields.get('pages'));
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
  if (getFirst('SP')) fields.set('pages', getFirst('SP')!);
  if (getFirst('PY') || getFirst('YR') || getFirst('DA')) {
    fields.set('year', getFirst('PY') ?? getFirst('YR') ?? getFirst('DA')!);
  }
  if (getFirst('PB')) fields.set('publisher', getFirst('PB')!);
  if (getFirst('CY')) fields.set('address', getFirst('CY')!);
  if (getFirst('DO')) fields.set('doi', getFirst('DO')!);
  if (getFirst('UR')) fields.set('url', getFirst('UR')!);
  if (getFirst('N1')) fields.set('note', getFirst('N1')!);
  if (getFirst('N2')) fields.set('abstract', getFirst('N2')!);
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
  const supportedTags = new Set(['TY', 'ID', 'AU', 'ED', 'TI', 'JO', 'JF', 'JA', 'T3', 'VL', 'IS', 'SP', 'PY', 'YR', 'DA', 'PB', 'CY', 'DO', 'UR', 'N1', 'N2', 'KW', 'K1', 'K2', 'SN', 'BN', 'LA', 'ET']);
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

function trackCslToBibtexLoss(item: CslItem): ConversionLoss[] {
  const losses: ConversionLoss[] = [];
  const supportedFields = new Set(['id', 'type', 'title', 'author', 'editor', 'containerTitle', 'volume', 'issue', 'page', 'issued', 'publisher', 'publisher-place', 'DOI', 'URL', 'note', 'abstract', 'keyword', 'language', 'edition', 'ISSN', 'ISBN']);
  for (const key of Object.keys(item)) {
    if (!supportedFields.has(key)) {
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
      throw new Error(t('err.bibConvUnsupported', { inputFormat, outputFormat }));
    }

    // Collect input data
    const inputParts: string[] = [];
    for (const file of files) {
      inputParts.push(await readTextFromFile(file, options.onProgress, options.signal));
    }
    if (pastedInput) inputParts.push(pastedInput);

    const combinedInput = inputParts.join('\n\n').trim();
    if (!combinedInput) {
      throw new Error(t('err.bibConvNoInput'));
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
            throw new Error(t('err.bibConvParse', { format: 'CSL-JSON', message: 'No valid items found' }));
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
        throw new Error(t('err.bibConvParse', { format: getFormatLabel(inputFormat, 'input'), message: error.message }));
      }
      throw error;
    }
  }
};