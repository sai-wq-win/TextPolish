import type { CslItem, CslName } from 'citeproc';
import { parseBibTeX, type BibEntry } from '../utils/bibtex-parser';
import { createSimpleDocxBlob } from '../utils/docx-writer';
import type { CitationStyleId } from './csl/styles';
import type { Tool } from './types';

function parseAuthorList(raw: string): CslName[] {
  return raw
    .split(/\s+(?:and|&)\s+/i)
    .map(part => part.trim())
    .filter(Boolean)
    .map(name => {
      if (/^\{.+\}$/.test(name)) {
        return { literal: name.slice(1, -1).trim() };
      }
      if (name.includes(',')) {
        const [family, given] = name.split(',').map(s => s.replace(/[{}]/g, '').trim());
        return { family, given };
      }
      const cleanName = name.replace(/[{}]/g, '').trim();
      const tokens = cleanName.split(/\s+/);
      if (tokens.length === 1) return { family: tokens[0] };
      const family = tokens.pop()!;
      return { family, given: tokens.join(' ') };
    });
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

  if (f.get('author')) item.author = parseAuthorList(f.get('author')!);
  if (f.get('editor')) item.editor = parseAuthorList(f.get('editor')!);
  if (yearMatch) item.issued = { 'date-parts': [[Number(yearMatch[0])]] };
  if (f.get('journal') || f.get('booktitle')) {
    item['container-title'] = f.get('journal') ?? f.get('booktitle');
  }
  if (f.get('publisher')) item.publisher = f.get('publisher');
  if (f.get('volume')) item.volume = f.get('volume');
  if (f.get('number')) item.issue = f.get('number');
  if (f.get('pages')) item.page = f.get('pages')!.replace('--', '–');
  if (f.get('doi')) item.DOI = f.get('doi');
  if (f.get('url')) item.URL = f.get('url');

  return item;
}

export function parseReferenceInputToCslItems(raw: string): CslItem[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];

  if (trimmed.includes('@') && trimmed.includes('{')) {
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
    // and the period after "(2023)." otherwise make the title position ambiguous.
    const apaMatch = line.match(/^(.+?)\s+\(((?:19|20)\d{2}[a-z]?)\)\.\s*(.+)$/i);
    const yearMatch = line.match(/\((\d{4})\)|\b((?:19|20)\d{2})\b/);
    const year = apaMatch
      ? Number(apaMatch[2].slice(0, 4))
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
      title = titleParts[0].trim();
      containerTitle = titleParts[1]?.trim() ?? '';
    } else {
      const parts = line
        .split(/\.\s+/)
        .filter(part => !/^\(?\d{4}[a-z]?\)?\.?$/.test(part.trim()));
      const firstPart = parts[0] ?? '';
      if (parts.length >= 2 && firstPart.length < 90) {
        authorText = firstPart.replace(/\(\d{4}\)/g, '').trim();
        title = parts[1].replace(/\(\d{4}\)/g, '').trim();
        containerTitle = parts[2]?.trim() ?? '';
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
    if (doiMatch) item.DOI = doiMatch[0];

    return item;
  });
}

function stripHtml(html: string): string {
  return html
    .replace(/<\/?(div|p|br)[^>]*>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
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
        { value: 'docx', label: 'Word document (.docx)' }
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
      parts.push(await file.text());
    }
    const pasted = String(options.values.pastedRefs ?? '').trim();
    if (pasted) parts.push(pasted);

    const combined = parts.join('\n\n').trim();
    if (!combined) {
      return {
        summary: 'Select a .bib file or paste references below to format.',
        previewText:
          'Paste BibTeX entries or one reference per line in the configuration field above.\n\nReminder: Always check formatted citations against your institution\'s style guide.',
        outputs: []
      };
    }

    const items = parseReferenceInputToCslItems(combined);
    if (items.length === 0) {
      throw new Error('No references could be parsed. Check your BibTeX or pasted lines.');
    }

    const styleKey = (String(options.values.style ?? 'apa') as CitationStyleId) || 'apa';
    const format = String(options.values.format ?? 'txt');

    options.onProgress?.('Loading citation engine…');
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
      throw new Error('Could not generate a bibliography from the provided input.');
    }

    const notice =
      'NOTE: Automated citation output may miss edge cases. Always check your references against your institution\'s official style guide.';

    const bodyText = formattedLines.join('\n\n');
    const refUnit = formattedLines.length === 1 ? 'reference' : 'references';
    const previewText = `${notice}\n\n=== ${styleDef.label} (${formattedLines.length} ${refUnit}) ===\n\n${bodyText}`;

    let blob: Blob;
    let outName: string;

    if (format === 'docx') {
      options.onProgress?.('Building Word (.docx) file…');
      blob = await createSimpleDocxBlob(`References (${styleDef.label})`, formattedLines);
      outName = `references-${styleKey}.docx`;
    } else if (format === 'md') {
      const md = `# References (${styleDef.label})\n\n${formattedLines.map(l => `- ${l}`).join('\n')}\n`;
      blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
      outName = `references-${styleKey}.md`;
    } else {
      blob = new Blob([`${bodyText}\n`], { type: 'text/plain;charset=utf-8' });
      outName = `references-${styleKey}.txt`;
    }

    return {
      summary: `Formatted ${formattedLines.length} reference${formattedLines.length === 1 ? '' : 's'} in ${styleDef.label}.`,
      previewText,
      outputs: [{ name: outName, blob }]
    };
  }
};
