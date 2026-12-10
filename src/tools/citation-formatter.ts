import type { CslItem, CslName } from 'citeproc';
import { t } from '../i18n';
import { parseBibTeX, type BibEntry } from '../utils/bibtex-parser';
import { createSimpleDocxBlob } from '../utils/docx-writer';
import { normalizeDoi, readTextFromFile } from '../utils/format';
import type { CitationStyleId } from './csl/styles';
import type { Tool } from './types';

const NAME_SUFFIX_RE = /^(?:Jr\.?|Sr\.?|II|III|IV|V|Ph\.?D\.?)$/i;

function splitBibTopLevelAnd(raw: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '{') depth++;
    else if (ch === '}' && depth > 0) depth--;
    else if (depth === 0) {
      const rest = raw.slice(i);
      const match = rest.match(/^\s+and\s+/i);
      if (match && (i === 0 || !/[A-Za-z0-9]/.test(raw[i - 1]) || /^\s/.test(rest))) {
        parts.push(raw.slice(start, i));
        i += match[0].length - 1;
        start = i + 1;
      }
    }
  }
  parts.push(raw.slice(start));
  return parts.map(s => s.trim()).filter(Boolean);
}

function splitPlainAuthorList(raw: string): string[] {
  // First split explicit " & " / " and " / "; " connectors
  const chunks = raw
    .split(/\s*;\s*|\s*,\s*&\s+|\s+(?:and|&)\s+/i)
    .map(s => s.trim())
    .filter(Boolean);

  // Within each chunk, detect repeated APA "Surname, Initials., Surname2, Initials2." pairs
  const expanded: string[] = [];
  for (const chunk of chunks) {
    const apaMulti = chunk.match(/(?:[^,]+,\s*(?:[A-Z]\.(?:\s*[A-Z]\.)*|[^,]+))/g);
    if (apaMulti && apaMulti.length > 1 && apaMulti.join('').replace(/[\s,]+/g, '').length >= chunk.replace(/[\s,]+/g, '').length * 0.85) {
      for (const item of apaMulti) {
        const cleaned = item.replace(/^[,\s]+|[,\s]+$/g, '');
        if (cleaned) expanded.push(cleaned);
      }
    } else {
      expanded.push(chunk.replace(/,+$/, '').trim());
    }
  }
  return expanded.filter(Boolean);
}

function parseSingleCslName(name: string): CslName {
  if (/^\{.+\}$/.test(name)) {
    return { literal: name.slice(1, -1).trim() };
  }
  if (name.includes(',')) {
    const parts = name.split(',').map(s => s.replace(/[{}]/g, '').trim()).filter(Boolean);
    if (parts.length >= 3) {
      // Handle both BibTeX "Last, Jr., First" and colloquial "Last, First, Jr."
      if (NAME_SUFFIX_RE.test(parts[1])) {
        return { family: parts[0], suffix: parts[1], given: parts.slice(2).join(' ') };
      }
      if (NAME_SUFFIX_RE.test(parts[parts.length - 1])) {
        return { family: parts[0], given: parts.slice(1, -1).join(' '), suffix: parts[parts.length - 1] };
      }
    }
    return { family: parts[0] ?? '', given: parts[1] ?? '' };
  }
  const cleanName = name.replace(/[{}]/g, '').trim();
  const tokens = cleanName.split(/\s+/);
  if (tokens.length === 1) return { family: tokens[0] };
  const family = tokens.pop()!;
  return { family, given: tokens.join(' ') };
}

function parseAuthorList(raw: string, isBibTeX = false): CslName[] {
  const parts = isBibTeX ? splitBibTopLevelAnd(raw) : splitPlainAuthorList(raw);
  return parts.map(parseSingleCslName);
}

export function bibEntryToCslItem(entry: BibEntry, uniqueId?: string): CslItem {
  const f = entry.fields;
  const typeMap: Record<string, string> = {
    article: 'article-journal',
    book: 'book',
    inproceedings: 'paper-conference',
    conference: 'paper-conference',
    incollection: 'chapter',
    phdthesis: 'thesis',
    mastersthesis: 'thesis',
    techreport: 'report',
    misc: 'webpage'
  };

  const yearMatch = (f.get('year') ?? '').match(/\d{4}/);
  const item: CslItem = {
    id: uniqueId ?? entry.key,
    type: typeMap[entry.type] ?? 'article',
    title: (f.get('title') ?? '').replace(/[{}]/g, '').replace(/\.+$/, '').trim()
  };

  if (f.get('author')) item.author = parseAuthorList(f.get('author')!, true);
  if (f.get('editor')) item.editor = parseAuthorList(f.get('editor')!, true);
  if (yearMatch) item.issued = { 'date-parts': [[Number(yearMatch[0])]] };
  if (f.get('journal') || f.get('booktitle')) {
    item['container-title'] = f.get('journal') ?? f.get('booktitle');
  }
  if (f.get('publisher')) item.publisher = f.get('publisher');
  if (f.get('address')) item['publisher-place'] = f.get('address');
  if (f.get('volume')) item.volume = f.get('volume');
  if (f.get('number')) item.issue = f.get('number');
  if (f.get('pages')) item.page = f.get('pages')!.replace('--', '–');
  if (f.get('doi')) {
    const cleanDoi = normalizeDoi(f.get('doi'));
    if (cleanDoi) item.DOI = cleanDoi;
  }
  if (f.get('url')) item.URL = f.get('url');

  return item;
}

export function parseReferenceInputToCslItems(raw: string): CslItem[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];

  if (/@[A-Za-z0-9_-]+\s*[{(]/.test(trimmed)) {
    const bibEntries = parseBibTeX(trimmed);
    if (bibEntries.length > 0) {
      const seenIds = new Set<string>();
      return bibEntries.map(entry => {
        let id = entry.key;
        let suffix = 2;
        while (seenIds.has(id)) {
          id = `${entry.key}-${suffix++}`;
        }
        seenIds.add(id);
        return bibEntryToCslItem(entry, id);
      });
    }
  }

  // Fallback for pasted plain-text references (one per non-empty line)
  const lines = trimmed
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean);

  return lines.map((line, index) => {
    const doiMatch = line.match(/\b10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+\b/);
    // Match the APA author/year boundary before splitting on periods, because initials
    // and the period after "(2023)." or "(n.d.)." otherwise make the title position ambiguous.
    const apaMatch = line.match(/^(.+?)\s+\(((?:19|20)\d{2}[a-z]?|n\.d\.)\)\.\s*(.+)$/i);
    const yearMatch = line.match(/\((\d{4})\)|\b((?:19|20)\d{2})\b/);
    const year = apaMatch
      ? /^\d{4}/.test(apaMatch[2])
        ? Number(apaMatch[2].slice(0, 4))
        : undefined
      : yearMatch
        ? Number(yearMatch[1] ?? yearMatch[2])
        : undefined;

    let authorText = '';
    let title = line;
    let containerTitle = '';

    if (apaMatch) {
      authorText = apaMatch[1].trim();
      const remainder = apaMatch[3].trim();
      const titleParts = remainder.split(/\.\s+/);
      title = titleParts[0].replace(/\.+$/, '').trim();
      containerTitle = titleParts[1]?.replace(/\.+$/, '').trim() ?? '';
    } else {
      const parts = line
        .split(/\.\s+/)
        .filter(part => !/^\(?\d{4}[a-z]?\)?\.?$/.test(part.trim()));
      const firstPart = parts[0] ?? '';
      if (parts.length >= 2 && firstPart.length < 90) {
        authorText = firstPart.replace(/\(\d{4}\)/g, '').trim();
        title = parts[1].replace(/\(\d{4}\)/g, '').replace(/\.+$/, '').trim();
        containerTitle = parts[2]?.replace(/\.+$/, '').trim() ?? '';
      }
    }

    const item: CslItem = {
      id: `ref-${index + 1}`,
      type: 'article-journal',
      title
    };

    if (authorText) item.author = parseAuthorList(authorText);
    if (year) item.issued = { 'date-parts': [[year]] };
    if (containerTitle) item['container-title'] = containerTitle;
    if (doiMatch) {
      const cleanDoi = normalizeDoi(doiMatch[0]);
      if (cleanDoi) item.DOI = cleanDoi;
    }

    return item;
  });
}

function stripHtml(html: string): string {
  const named: Record<string, string> = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: ' ',
    ndash: '–',
    mdash: '—',
    lsquo: '‘',
    rsquo: '’',
    ldquo: '“',
    rdquo: '”'
  };
  return html
    .replace(/<\/?(div|p|br)[^>]*>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&([a-zA-Z]+);/g, (full, name: string) => named[name.toLowerCase()] ?? full)
    .replace(/\s+/g, ' ')
    .trim();
}

export const citationFormatterTool: Tool = {
  id: 'citation-formatter',
  name: 'Citation formatter',
  accepts: ['.bib', '.txt', '.md'],
  needs: 0,
  allowEmptyFiles: true,
  desc: 'APA 7, MLA 9, Harvard, IEEE & Chicago',
  icon: '<path d="M3 21c3 0 7-1 7-8V5c0-1.25-.756-2.017-2-2H4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2 1 0 1 0 1 1v1c0 1-1 2-2 2s-1 .008-1 1.031V20c0 1 0 1 1 1z"/><path d="M15 21c3 0 7-1 7-8V5c0-1.25-.757-2.017-2-2h-4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2h.75c0 2.25.25 4-2.75 4v3c0 1 0 1 1 1z"/>',
  optionFields: [
    {
      type: 'select',
      key: 'style',
      label: 'Citation style',
      defaultValue: 'apa',
      choices: [
        { value: 'apa', label: 'APA 7' },
        { value: 'mla', label: 'MLA 9' },
        { value: 'harvard', label: 'Harvard' },
        { value: 'ieee', label: 'IEEE' },
        { value: 'chicago', label: 'Chicago (Author-Date)' }
      ]
    },
    {
      type: 'select',
      key: 'format',
      label: 'Export format',
      defaultValue: 'txt',
      choices: [
        { value: 'txt', label: 'Plain text (.txt)' },
        { value: 'md', label: 'Markdown (.md)' },
        { value: 'docx', label: 'Word document (.docx)' },
        { value: 'json', label: 'CSL-JSON (.json)' }
      ]
    },
    {
      type: 'textarea',
      key: 'pastedRefs',
      label: 'Paste BibTeX or references (optional if .bib file selected)',
      defaultValue: '',
      placeholder: '@article{smith2024, author={Smith, Jane}, title={Local-First Tools}, journal={Journal of Privacy}, year={2024}}'
    }
  ],

  async run(files, options) {
    const parts: string[] = [];
    for (const file of files) {
      parts.push(await readTextFromFile(file, options.onProgress, options.signal));
    }
    const pasted = String(options.values.pastedRefs ?? '').trim();
    if (pasted) parts.push(pasted);

    const combined = parts.join('\n\n').trim();
    if (!combined) {
      return {
        summary: t('sum.citationPrompt'),
        previewText: t('note.citationEmptyPrompt'),
        outputs: []
      };
    }

    const items = parseReferenceInputToCslItems(combined);
    if (items.length === 0) {
      throw new Error(t('err.noRefsParsed'));
    }

    const styleKey = (String(options.values.style ?? 'apa') as CitationStyleId) || 'apa';
    const format = String(options.values.format ?? 'txt');

    options.onProgress?.(t('engine.citation'));
    const [{ default: CSL }, { CSL_STYLES, EN_US_LOCALE_XML }] = await Promise.all([
      import('citeproc'),
      import('./csl/styles')
    ]);

    const styleDef = CSL_STYLES[styleKey] ?? CSL_STYLES.apa;
    const itemMap = new Map<string, CslItem>(items.map(it => [it.id, it]));

    const engine = new CSL.Engine(
      {
        retrieveLocale: () => EN_US_LOCALE_XML,
        retrieveItem: id => itemMap.get(id)!
      },
      styleDef.xml,
      'en-US'
    );

    engine.updateItems(items.map(it => it.id));
    const bibResult = engine.makeBibliography();
    const formattedLines = bibResult ? bibResult[1].map(stripHtml).filter(Boolean) : [];

    if (formattedLines.length === 0) {
      throw new Error(t('err.noBibGenerated'));
    }

    const notice = t('note.citationNotice');

    const bodyText = formattedLines.join('\n\n');
    const previewText = `${notice}\n\n${t('prev.citHeader', { style: styleDef.label, count: formattedLines.length })}\n\n${bodyText}`;

    let blob: Blob;
    let outName: string;

    if (format === 'docx') {
      options.onProgress?.(t('engine.docxBuild'));
      blob = await createSimpleDocxBlob(`References (${styleDef.label})`, formattedLines);
      outName = `references-${styleKey}.docx`;
    } else if (format === 'json') {
      blob = new Blob([JSON.stringify(items, null, 2)], { type: 'application/json;charset=utf-8' });
      outName = `references-${styleKey}.csl.json`;
    } else if (format === 'md') {
      const md = `# References (${styleDef.label})\n\n${formattedLines.map(l => `- ${l}`).join('\n')}\n`;
      blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
      outName = `references-${styleKey}.md`;
    } else {
      blob = new Blob([`${bodyText}\n`], { type: 'text/plain;charset=utf-8' });
      outName = `references-${styleKey}.txt`;
    }

    return {
      summary: t('sum.citationFormatted', { count: formattedLines.length, style: styleDef.label }),
      previewText,
      outputs: [{ name: outName, blob }]
    };
  }
};
