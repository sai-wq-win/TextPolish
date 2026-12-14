import { t } from '../i18n';
import { readTextFromFile } from '../utils/format';
import type { Tool } from './types';

interface AuthorAffiliation {
  name: string;
  affiliations: string[];
  email?: string;
  orcid?: string;
  equalContribution?: boolean;
  corresponding?: boolean;
}

function parseAuthorLine(line: string): AuthorAffiliation | null {
  const trimmed = line.trim();
  if (!trimmed) return null;

  // Try to parse various formats:
  // "Name^1,2" or "Name [1,2]" or "Name (affiliation)" or "Name; affiliation"
  // Also support: "Name^1^*" for corresponding, "Name^1^†" for equal contribution

  let name = trimmed;
  let affiliations: string[] = [];
  let email: string | undefined;
  let orcid: string | undefined;
  let equalContribution = false;
  let corresponding = false;

  // Extract email if present
  const emailMatch = name.match(/<([^>]+@[^>]+)>/);
  if (emailMatch) {
    email = emailMatch[1];
    name = name.replace(/<[^>]+@[^>]+>/, '').trim();
  }

  // Extract ORCID if present
  const orcidMatch = name.match(/ORCID[:\s]*(\d{4}-\d{4}-\d{4}-\d{3}[\dX])/i);
  if (orcidMatch) {
    orcid = orcidMatch[1];
    name = name.replace(/ORCID[:\s]*\d{4}-\d{4}-\d{4}-\d{3}[\dX]/i, '').trim();
  }

  // Extract superscript numbers (^1, ^2, etc.) or [1,2] or (1,2)
  const supMatch = name.match(/[\^\[\(]([\d,\s]+)[\^\]\)]/);
  if (supMatch) {
    affiliations = supMatch[1].split(',').map(s => s.trim()).filter(Boolean);
    name = name.replace(/[\^\[\(][\d,\s]+[\^\]\)]/, '').trim();
  }

  // Check for equal contribution (†, *, ‡) and corresponding (✉, *)
  if (name.endsWith('†') || name.endsWith('‡')) {
    equalContribution = true;
    name = name.slice(0, -1).trim();
  }
  if (name.endsWith('*') || name.endsWith('✉')) {
    corresponding = true;
    name = name.slice(0, -1).trim();
  }

  // If still no affiliations and line contains semicolon, split
  if (affiliations.length === 0 && name.includes(';')) {
    const parts = name.split(';').map(s => s.trim()).filter(Boolean);
    name = parts[0];
    if (parts.length > 1) affiliations = [parts.slice(1).join('; ')];
  }

  return { name, affiliations, email, orcid, equalContribution, corresponding };
}

function formatAuthorsStandard(authors: AuthorAffiliation[], affiliationList: string[]): string {
  const lines: string[] = [];
  for (const author of authors) {
    let line = author.name;
    if (author.equalContribution) line += '†';
    if (author.corresponding) line += '*';
    if (author.affiliations.length > 0) {
      const sup = author.affiliations.map(a => {
        const idx = affiliationList.indexOf(a);
        return idx >= 0 ? String(idx + 1) : a;
      }).join(',');
      line += `^${sup}`;
    }
    lines.push(line);
  }
  return lines.join(', ');
}

function formatAuthorsGrouped(authors: AuthorAffiliation[]): string {
  // Group by affiliation
  const groups = new Map<string, AuthorAffiliation[]>();
  for (const author of authors) {
    const key = author.affiliations.length > 0 ? author.affiliations.join(',') : 'No affiliation';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(author);
  }

  const lines: string[] = [];
  for (const [affKey, groupAuthors] of groups) {
    const authorNames = groupAuthors.map(a => {
      let name = a.name;
      if (a.equalContribution) name += '†';
      if (a.corresponding) name += '*';
      return name;
    }).join(', ');
    lines.push(`${authorNames}${affKey !== 'No affiliation' ? ` [${affKey}]` : ''}`);
  }
  return lines.join('\n');
}

function formatAffiliationList(affiliationList: string[], includeNumbers: boolean): string {
  return affiliationList.map((aff, i) => `${includeNumbers ? `${i + 1}. ` : ''}${aff}`).join('\n');
}

export const authorAffiliationFormatterTool: Tool = {
  id: 'author-affiliation-formatter',
  name: 'Author & Affiliation Formatter',
  accepts: ['.txt', '.md', '.json'],
  needs: 0,
  allowEmptyFiles: true,
  allowClear: true,
  desc: 'Format author lists with affiliations, emails, ORCIDs, and contribution markers for manuscripts',
  icon: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/><path d="M12 17v4"/><path d="M8 21h8"/>',
  optionFields: [
    {
      type: 'select',
      key: 'outputStyle',
      label: 'Output style',
      defaultValue: 'standard',
      choices: [
        { value: 'standard', label: 'Standard (Name^1, Name^2, …)' },
        { value: 'grouped', label: 'Grouped by affiliation' },
        { value: 'numbered', label: 'Numbered list (1. Name^1, 2. Name^2, …)' },
        { value: 'latex', label: 'LaTeX \\author/\\affil format' },
        { value: 'apa', label: 'APA style (Name, A. A.^1, Name, B. B.^2)' },
        { value: 'json', label: 'Structured JSON' }
      ]
    },
    {
      type: 'checkbox',
      key: 'includeAffiliationNumbers',
      label: 'Number affiliations in output',
      defaultValue: true
    },
    {
      type: 'checkbox',
      key: 'includeEmails',
      label: 'Include email addresses',
      defaultValue: true
    },
    {
      type: 'checkbox',
      key: 'includeOrcids',
      label: 'Include ORCID IDs',
      defaultValue: true
    },
    {
      type: 'checkbox',
      key: 'markEqualContribution',
      label: 'Mark equal contribution (†)',
      defaultValue: true
    },
    {
      type: 'checkbox',
      key: 'markCorresponding',
      label: 'Mark corresponding author (*)',
      defaultValue: true
    },
    {
      type: 'textarea',
      key: 'textInput',
      label: 'Author list (one per line, or paste JSON array)',
      defaultValue: '',
      placeholder: 'Jane Doe^1 <jane@example.com> ORCID: 0000-0000-0000-0001\nJohn Smith^2 <john@example.com>\n^1 Department of Biology, University A\n^2 Department of Chemistry, University B'
    }
  ],

  async run(files, options) {
    const outputStyle = String(options.values.outputStyle ?? 'standard');
    const includeAffiliationNumbers = Boolean(options.values.includeAffiliationNumbers);
    const includeEmails = Boolean(options.values.includeEmails);
    const includeOrcids = Boolean(options.values.includeOrcids);
    const markEqualContribution = Boolean(options.values.markEqualContribution);
    const markCorresponding = Boolean(options.values.markCorresponding);
    const textInput = String(options.values.textInput ?? '');

    const rawParts: string[] = [];
    for (const file of files) {
      rawParts.push(await readTextFromFile(file, options.onProgress, options.signal));
    }
    if (files.length === 0 && textInput.trim().length > 0) {
      rawParts.push(textInput);
    }

    const combined = rawParts.join('\n');
    if (!combined.trim()) {
      throw new Error('No author data provided. Paste author list or select a file.');
    }

    let authors: AuthorAffiliation[] = [];
    let affiliationList: string[] = [];

    // Try to parse as JSON first
    const trimmed = combined.trim();
    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          authors = parsed.map((a: any) => ({
            name: String(a.name ?? '').trim(),
            affiliations: Array.isArray(a.affiliations) ? a.affiliations.map(String) : (a.affiliation ? [String(a.affiliation)] : []),
            email: a.email ? String(a.email) : undefined,
            orcid: a.orcid ? String(a.orcid) : undefined,
            equalContribution: Boolean(a.equalContribution),
            corresponding: Boolean(a.corresponding)
          })).filter(a => a.name);
        }
      } catch {
        // Not valid JSON, fall through to line-by-line parsing
      }
    }

    // Line-by-line parsing if JSON failed or not provided
    if (authors.length === 0) {
      const lines = combined.split('\n').map(l => l.trim()).filter(Boolean);
      const authorLines: string[] = [];

      for (const line of lines) {
        if (line.match(/^[\^\[\(]\d/)) {
          // Line starts with affiliation marker
          const match = line.match(/^[\^\[\(](\d+)[\^\]\)]\s*(.+)/);
          if (match) {
            const idx = parseInt(match[1], 10) - 1;
            const aff = match[2].trim();
            while (affiliationList.length <= idx) affiliationList.push('');
            affiliationList[idx] = aff;
          }
        } else {
          authorLines.push(line);
        }
      }

      for (const line of authorLines) {
        const parsed = parseAuthorLine(line);
        if (parsed) authors.push(parsed);
      }
    }

    // Collect unique affiliations from authors
    for (const author of authors) {
      for (const aff of author.affiliations) {
        if (!affiliationList.includes(aff)) affiliationList.push(aff);
      }
    }

    let output = '';
    let outputs: Array<{ name: string; blob: Blob }> = [];

    switch (outputStyle) {
      case 'standard': {
        const authorLine = formatAuthorsStandard(authors, affiliationList);
        const affLines = formatAffiliationList(affiliationList, includeAffiliationNumbers);
        output = authorLine + '\n\n' + affLines;
        if (includeEmails) {
          const emails = authors.filter(a => a.email).map(a => `${a.name}: ${a.email}`).join('\n');
          if (emails) output += '\n\nEmails:\n' + emails;
        }
        if (includeOrcids) {
          const orcids = authors.filter(a => a.orcid).map(a => `${a.name}: ${a.orcid}`).join('\n');
          if (orcids) output += '\n\nORCIDs:\n' + orcids;
        }
        outputs.push({ name: 'authors-formatted.txt', blob: new Blob([output], { type: 'text/plain;charset=utf-8' }) });
        break;
      }
      case 'grouped': {
        const grouped = formatAuthorsGrouped(authors);
        const affLines = formatAffiliationList(affiliationList, includeAffiliationNumbers);
        output = grouped + '\n\n' + affLines;
        outputs.push({ name: 'authors-grouped.txt', blob: new Blob([output], { type: 'text/plain;charset=utf-8' }) });
        break;
      }
      case 'numbered': {
        const lines = authors.map((a, i) => {
          let line = `${i + 1}. ${a.name}`;
          if (a.equalContribution && markEqualContribution) line += '†';
          if (a.corresponding && markCorresponding) line += '*';
          if (a.affiliations.length > 0) {
            const sup = a.affiliations.map(aff => {
              const idx = affiliationList.indexOf(aff);
              return idx >= 0 ? String(idx + 1) : aff;
            }).join(',');
            line += `^${sup}`;
          }
          return line;
        }).join('\n');
        const affLines = formatAffiliationList(affiliationList, includeAffiliationNumbers);
        output = lines + '\n\n' + affLines;
        outputs.push({ name: 'authors-numbered.txt', blob: new Blob([output], { type: 'text/plain;charset=utf-8' }) });
        break;
      }
      case 'latex': {
        const authorCmds = authors.map(a => {
          let cmd = `\\author{${a.name}`;
          if (a.equalContribution && markEqualContribution) cmd += '$^\\dagger$';
          if (a.corresponding && markCorresponding) cmd += '$^\\ast$';
          if (a.affiliations.length > 0) {
            const sup = a.affiliations.map(aff => {
              const idx = affiliationList.indexOf(aff);
              return idx >= 0 ? String(idx + 1) : aff;
            }).join(',');
            cmd += `$^${sup}$`;
          }
          cmd += '}';
          return cmd;
        }).join('\n');
        const affCmds = affiliationList.map((aff, i) => `\\affil[${i + 1}]{${aff}}`).join('\n');
        output = authorCmds + '\n\n' + affCmds;
        outputs.push({ name: 'authors-latex.tex', blob: new Blob([output], { type: 'text/plain;charset=utf-8' }) });
        break;
      }
      case 'apa': {
        const lines = authors.map((a) => {
          const nameParts = a.name.trim().split(/\s+/);
          const surname = nameParts.pop() ?? '';
          const initials = nameParts.map(p => p.charAt(0).toUpperCase() + '.').join(' ');
          let line = `${surname}, ${initials}`;
          if (a.affiliations.length > 0) {
            const sup = a.affiliations.map(aff => {
              const idx = affiliationList.indexOf(aff);
              return idx >= 0 ? String(idx + 1) : aff;
            }).join(',');
            line += `$^{${sup}}$`;
          }
          return line;
        }).join(', ') + '.';
        const affLines = formatAffiliationList(affiliationList, includeAffiliationNumbers);
        output = lines + '\n\n' + affLines;
        outputs.push({ name: 'authors-apa.txt', blob: new Blob([output], { type: 'text/plain;charset=utf-8' }) });
        break;
      }
      case 'json': {
        const json = JSON.stringify({
          authors: authors.map(a => ({
            name: a.name,
            affiliations: a.affiliations,
            email: a.email,
            orcid: a.orcid,
            equalContribution: a.equalContribution,
            corresponding: a.corresponding
          })),
          affiliations: affiliationList
        }, null, 2);
        output = json;
        outputs.push({ name: 'authors.json', blob: new Blob([json], { type: 'application/json;charset=utf-8' }) });
        break;
      }
    }

    const previewLines: string[] = [
      t('prev.affHeader'),
      t('prev.affAuthors', { count: authors.length }),
      t('prev.affAffiliations', { count: affiliationList.length }),
      '',
      output.length > 2000 ? `${output.slice(0, 2000)}…` : output
    ];

    return {
      summary: t('sum.affFormatted', { authors: authors.length, affiliations: affiliationList.length, style: outputStyle }),
      previewText: previewLines.join('\n'),
      copyableItems: [output],
      outputs
    };
  }
};