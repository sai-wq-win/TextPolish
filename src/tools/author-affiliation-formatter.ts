import { t } from '../i18n';
import { readTextFromFile } from '../utils/format';
import type { Tool } from './types';

interface AuthorAffiliation {
  name: string;
  affiliationIndices: number[]; // 0-based indices into affiliationList
  email?: string;
  orcid?: string;
  equalContribution?: boolean;
  corresponding?: boolean;
}

function validateOrcid(orcid: string): boolean {
  // ORCID format: 0000-0000-0000-000X (X can be 0-9 or X)
  const cleaned = orcid.replace(/-/g, '').toUpperCase();
  if (!/^\d{15}[\dX]$/.test(cleaned)) return false;

  // Calculate checksum per ISO 7064 MOD 11,2
  let sum = 0;
  for (let i = 0; i < 15; i++) {
    sum = (sum + parseInt(cleaned[i], 10)) * 2;
  }
  const remainder = sum % 11;
  const checkDigit = (12 - remainder) % 11;
  const expectedChar = checkDigit === 10 ? 'X' : String(checkDigit);
  return cleaned[15] === expectedChar;
}

function escapeLatex(text: string): string {
  return text
    .replace(/\\/g, '\\textbackslash{}')
    .replace(/&/g, '\\&')
    .replace(/%/g, '\\%')
    .replace(/\$/g, '\\$')
    .replace(/#/g, '\\#')
    .replace(/_/g, '\\_')
    .replace(/\{/g, '\\{')
    .replace(/\}/g, '\\}')
    .replace(/~/g, '\\textasciitilde{}')
    .replace(/\^/g, '\\textasciicircum{}');
}

function parseAuthorLine(line: string, affiliationList: string[]): AuthorAffiliation | null {
  const trimmed = line.trim();
  if (!trimmed) return null;

  let name = trimmed;
  const affiliationIndices: number[] = [];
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
    const candidate = orcidMatch[1].toUpperCase();
    if (validateOrcid(candidate)) {
      orcid = candidate;
    }
    name = name.replace(/ORCID[:\s]*\d{4}-\d{4}-\d{4}-\d{3}[\dX]/i, '').trim();
  }

  // Extract trailing markers (†, ‡, *, ✉) BEFORE extracting numeric affiliations
  const trailingMarkers: string[] = [];
  while (true) {
    const markerMatch = name.match(/([†‡*✉])$/);
    if (!markerMatch) break;
    trailingMarkers.push(markerMatch[1]);
    name = name.slice(0, -1).trim();
  }
  for (const marker of trailingMarkers) {
    if (marker === '†' || marker === '‡') equalContribution = true;
    if (marker === '*' || marker === '✉') corresponding = true;
  }

  // Extract superscript numbers: ^1, ^1,2, ^1^2, [1], [1,2], (1), (1,2)
  // Matches: ^ followed by digits/commas (optionally ending with ^), or [...] or (...) containing digits/commas
  const supRegex = /(\^[\d,\s]+\^?|\[[\d,\s]+\]|\([\d,\s]+\))/g;
  const supMatches = name.match(supRegex);
  if (supMatches) {
    for (const supMatch of supMatches) {
      let nums: string[] = [];
      if (supMatch.startsWith('^')) {
        // Caret format: ^1,2 or ^1^ or ^1 (remove leading ^ and trailing ^ if present)
        const inner = supMatch.slice(1).replace(/\^$/, '');
        nums = inner.split(',').map(s => s.trim()).filter(Boolean);
      } else if (supMatch.startsWith('[') || supMatch.startsWith('(')) {
        // Bracket/paren format: [1,2] or (1,2)
        const inner = supMatch.slice(1, -1);
        nums = inner.split(',').map(s => s.trim()).filter(Boolean);
      }
      for (const numStr of nums) {
        const num = parseInt(numStr, 10);
        if (!isNaN(num) && num > 0) {
          // Convert to 0-based index
          affiliationIndices.push(num - 1);
        }
      }
    }
    name = name.replace(supRegex, '').trim();
  }

  // If still no affiliations and line contains semicolon, split
  if (affiliationIndices.length === 0 && name.includes(';')) {
    const parts = name.split(';').map(s => s.trim()).filter(Boolean);
    name = parts[0];
    if (parts.length > 1) {
      // The affiliation text after semicolon - add to affiliationList if new
      const affText = parts.slice(1).join('; ');
      let idx = affiliationList.indexOf(affText);
      if (idx === -1) {
        idx = affiliationList.length;
        affiliationList.push(affText);
      }
      affiliationIndices.push(idx);
    }
  }

  return { name, affiliationIndices, email, orcid, equalContribution, corresponding };
}

// Legacy functions kept for reference but not used in the new implementation
// They are replaced by the new display-index-based formatting functions below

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
    // Check for cancellation early
    if (options.signal?.aborted) {
      throw new Error('Operation cancelled');
    }

    const outputStyle = String(options.values.outputStyle ?? 'standard');
    const includeAffiliationNumbers = options.values.includeAffiliationNumbers !== false;
    const includeEmails = options.values.includeEmails !== false;
    const includeOrcids = options.values.includeOrcids !== false;
    const markEqualContribution = options.values.markEqualContribution !== false;
    const markCorresponding = options.values.markCorresponding !== false;
    const textInput = String(options.values.textInput ?? '');

    const rawParts: string[] = [];
    for (const file of files) {
      if (options.signal?.aborted) throw new Error('Operation cancelled');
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
          for (const a of parsed) {
            if (options.signal?.aborted) throw new Error('Operation cancelled');
            const name = String(a.name ?? '').trim();
            if (!name) continue;
            const affs: string[] = Array.isArray(a.affiliations) ? a.affiliations.map(String) : (a.affiliation ? [String(a.affiliation)] : []);
            const affiliationIndices: number[] = [];
            for (const aff of affs) {
              let idx = affiliationList.indexOf(aff);
              if (idx === -1) {
                idx = affiliationList.length;
                affiliationList.push(aff);
              }
              affiliationIndices.push(idx);
            }
            authors.push({
              name,
              affiliationIndices,
              email: a.email ? String(a.email) : undefined,
              orcid: a.orcid ? String(a.orcid).toUpperCase() : undefined,
              equalContribution: Boolean(a.equalContribution),
              corresponding: Boolean(a.corresponding)
            });
            // Validate ORCID
            if (authors[authors.length - 1].orcid && !validateOrcid(authors[authors.length - 1].orcid!)) {
              authors[authors.length - 1].orcid = undefined;
            }
          }
        }
      } catch {
        // Not valid JSON, fall through to line-by-line parsing
      }
    }

    // Line-by-line parsing if JSON failed or not provided
    if (authors.length === 0) {
      const lines = combined.split('\n').map(l => l.trim()).filter(Boolean);
      const authorLines: string[] = [];

      // First pass: collect affiliation definitions
      for (const line of lines) {
        if (options.signal?.aborted) throw new Error('Operation cancelled');
        // Affiliation definition lines start with ^, [, or ( followed by a number
        // Format: ^1 Department... or [1] Department... or (1) Department...
        if (line.match(/^[\^\[\(]\d/)) {
          const match = line.match(/^[\^\[\(](\d+)(?:[\^\]\)])?\s*(.+)/);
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

      // Second pass: parse author lines with resolved affiliations
      for (const line of authorLines) {
        if (options.signal?.aborted) throw new Error('Operation cancelled');
        const parsed = parseAuthorLine(line, affiliationList);
        if (parsed) authors.push(parsed);
      }
    }

    // Build a mapping from original affiliation index to display index
    // This preserves the original affiliation numbers even if some are missing
    const referencedIndices = new Set<number>();
    for (const author of authors) {
      for (const idx of author.affiliationIndices) {
        referencedIndices.add(idx);
      }
    }
    // Ensure affiliationList has entries for all referenced indices
    for (const idx of referencedIndices) {
      if (idx >= affiliationList.length || !affiliationList[idx]?.trim()) {
        while (affiliationList.length <= idx) affiliationList.push('');
        if (!affiliationList[idx]?.trim()) {
          affiliationList[idx] = `Affiliation ${idx + 1}`;
        }
      }
    }
    // Filter out truly empty affiliation entries (not referenced and not defined)
    const displayAffiliationList = affiliationList.filter((aff, i) => aff.trim().length > 0 || referencedIndices.has(i));
    
    // Create a mapping from original index to display index (1-based)
    const indexToDisplayNum = new Map<number, number>();
    let displayNum = 1;
    for (let i = 0; i < affiliationList.length; i++) {
      if (affiliationList[i]?.trim() || referencedIndices.has(i)) {
        indexToDisplayNum.set(i, displayNum);
        displayNum++;
      }
    }

    // Update author affiliation indices to use display numbers
    const authorsWithDisplayIndices = authors.map(author => ({
      ...author,
      affiliationIndices: author.affiliationIndices.map(idx => indexToDisplayNum.get(idx) ?? idx + 1)
    }));

    let output = '';
    let outputs: Array<{ name: string; blob: Blob }> = [];

    const formatOptions = {
      includeAffiliationNumbers,
      markEqualContribution,
      markCorresponding,
    };

    function getDisplaySuperscript(author: AuthorAffiliation): string {
      return author.affiliationIndices
        .map(idx => String(idx))
        .join(',');
    }

    function formatAuthorsStandardDisplay(authors: AuthorAffiliation[]): string {
      const lines: string[] = [];
      for (const author of authors) {
        let line = author.name;
        if (author.equalContribution && formatOptions.markEqualContribution) line += '†';
        if (author.corresponding && formatOptions.markCorresponding) line += '*';
        if (author.affiliationIndices.length > 0) {
          const sup = getDisplaySuperscript(author);
          line += `^${sup}`;
        }
        lines.push(line);
      }
      return lines.join(', ');
    }

    function formatAuthorsGroupedDisplay(authors: AuthorAffiliation[]): string {
      // Group by affiliation
      const groups = new Map<string, AuthorAffiliation[]>();
      for (const author of authors) {
        const key = author.affiliationIndices.length > 0
          ? author.affiliationIndices.map(i => displayAffiliationList[i - 1] || `Unknown(${i})`).join(',')
          : 'No affiliation';
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key)!.push(author);
      }

      const lines: string[] = [];
      for (const [affKey, groupAuthors] of groups) {
        const authorNames = groupAuthors.map(a => {
          let name = a.name;
          if (a.equalContribution && formatOptions.markEqualContribution) name += '†';
          if (a.corresponding && formatOptions.markCorresponding) name += '*';
          return name;
        }).join(', ');
        lines.push(`${authorNames}${affKey !== 'No affiliation' ? ` [${affKey}]` : ''}`);
      }
      return lines.join('\n');
    }

    function formatAffiliationListDisplay(includeNumbers: boolean): string {
      return displayAffiliationList.map((aff, i) => `${includeNumbers ? `${i + 1}. ` : ''}${aff}`).join('\n');
    }

    function formatLatexAuthorsDisplay(authors: AuthorAffiliation[]): string {
      const authorCmds = authors.map(a => {
        let name = escapeLatex(a.name);
        let cmd = `\\author{${name}`;
        if (a.equalContribution && formatOptions.markEqualContribution) cmd += '$^\\dagger$';
        if (a.corresponding && formatOptions.markCorresponding) cmd += '$^\\ast$';
        if (a.affiliationIndices.length > 0) {
          const sup = getDisplaySuperscript(a);
          cmd += `$^{${sup}}$`;
        }
        cmd += '}';
        // Add email and ORCID as comments if enabled
        const comments: string[] = [];
        if (includeEmails && a.email) comments.push(`% Email: ${a.email}`);
        if (includeOrcids && a.orcid) comments.push(`% ORCID: ${a.orcid}`);
        if (comments.length > 0) cmd += '\n' + comments.join('\n');
        return cmd;
      }).join('\n');
      
      const affCmds = displayAffiliationList.map((aff, i) => `\\affil[${i + 1}]{${escapeLatex(aff)}}`).join('\n');
      return authorCmds + '\n\n' + affCmds;
    }

    switch (outputStyle) {
      case 'standard': {
        const authorLine = formatAuthorsStandardDisplay(authorsWithDisplayIndices);
        const affLines = formatAffiliationListDisplay(includeAffiliationNumbers);
        output = authorLine + '\n\n' + affLines;
        if (includeEmails) {
          const emails = authorsWithDisplayIndices.filter(a => a.email).map(a => `${a.name}: ${a.email}`).join('\n');
          if (emails) output += '\n\nEmails:\n' + emails;
        }
        if (includeOrcids) {
          const orcids = authorsWithDisplayIndices.filter(a => a.orcid).map(a => `${a.name}: ${a.orcid}`).join('\n');
          if (orcids) output += '\n\nORCIDs:\n' + orcids;
        }
        outputs.push({ name: 'authors-formatted.txt', blob: new Blob([output], { type: 'text/plain;charset=utf-8' }) });
        break;
      }
      case 'grouped': {
        const grouped = formatAuthorsGroupedDisplay(authorsWithDisplayIndices);
        const affLines = formatAffiliationListDisplay(includeAffiliationNumbers);
        output = grouped + '\n\n' + affLines;
        if (includeEmails) {
          const emails = authorsWithDisplayIndices.filter(a => a.email).map(a => `${a.name}: ${a.email}`).join('\n');
          if (emails) output += '\n\nEmails:\n' + emails;
        }
        if (includeOrcids) {
          const orcids = authorsWithDisplayIndices.filter(a => a.orcid).map(a => `${a.name}: ${a.orcid}`).join('\n');
          if (orcids) output += '\n\nORCIDs:\n' + orcids;
        }
        outputs.push({ name: 'authors-grouped.txt', blob: new Blob([output], { type: 'text/plain;charset=utf-8' }) });
        break;
      }
      case 'numbered': {
        const lines = authorsWithDisplayIndices.map((a, i) => {
          let line = `${i + 1}. ${a.name}`;
          if (a.equalContribution && markEqualContribution) line += '†';
          if (a.corresponding && markCorresponding) line += '*';
          if (a.affiliationIndices.length > 0) {
            const sup = getDisplaySuperscript(a);
            line += `^${sup}`;
          }
          return line;
        }).join('\n');
        const affLines = formatAffiliationListDisplay(includeAffiliationNumbers);
        output = lines + '\n\n' + affLines;
        if (includeEmails) {
          const emails = authorsWithDisplayIndices.filter(a => a.email).map(a => `${a.name}: ${a.email}`).join('\n');
          if (emails) output += '\n\nEmails:\n' + emails;
        }
        if (includeOrcids) {
          const orcids = authorsWithDisplayIndices.filter(a => a.orcid).map(a => `${a.name}: ${a.orcid}`).join('\n');
          if (orcids) output += '\n\nORCIDs:\n' + orcids;
        }
        outputs.push({ name: 'authors-numbered.txt', blob: new Blob([output], { type: 'text/plain;charset=utf-8' }) });
        break;
      }
      case 'latex': {
        const latexOutput = formatLatexAuthorsDisplay(authorsWithDisplayIndices);
        output = latexOutput;
        outputs.push({ name: 'authors-latex.tex', blob: new Blob([output], { type: 'text/plain;charset=utf-8' }) });
        break;
      }
      case 'apa': {
        const lines = authorsWithDisplayIndices.map((a) => {
          // Extract clean name without superscripts for APA formatting
          const cleanName = a.name;
          const nameParts = cleanName.trim().split(/\s+/);
          const surname = nameParts.pop() ?? '';
          const initials = nameParts.map(p => p.charAt(0).toUpperCase() + '.').join(' ');
          let line = `${surname}, ${initials}`;
          if (a.affiliationIndices.length > 0) {
            const sup = getDisplaySuperscript(a);
            line += `$^{${sup}}$`;
          }
          return line;
        }).join(', ') + '.';
        const affLines = formatAffiliationListDisplay(includeAffiliationNumbers);
        output = lines + '\n\n' + affLines;
        if (includeEmails) {
          const emails = authorsWithDisplayIndices.filter(a => a.email).map(a => `${a.name}: ${a.email}`).join('\n');
          if (emails) output += '\n\nEmails:\n' + emails;
        }
        if (includeOrcids) {
          const orcids = authorsWithDisplayIndices.filter(a => a.orcid).map(a => `${a.name}: ${a.orcid}`).join('\n');
          if (orcids) output += '\n\nORCIDs:\n' + orcids;
        }
        outputs.push({ name: 'authors-apa.txt', blob: new Blob([output], { type: 'text/plain;charset=utf-8' }) });
        break;
      }
      case 'json': {
        const json = JSON.stringify({
          authors: authorsWithDisplayIndices.map(a => ({
            name: a.name,
            affiliations: a.affiliationIndices.map(idx => displayAffiliationList[idx - 1] || `Unknown(${idx})`),
            email: a.email,
            orcid: a.orcid,
            equalContribution: a.equalContribution,
            corresponding: a.corresponding
          })),
          affiliations: displayAffiliationList
        }, null, 2);
        output = json;
        outputs.push({ name: 'authors.json', blob: new Blob([json], { type: 'application/json;charset=utf-8' }) });
        break;
      }
    }

    const previewLines: string[] = [
      t('prev.affHeader'),
      t('prev.affAuthors', { count: authorsWithDisplayIndices.length }),
      t('prev.affAffiliations', { count: displayAffiliationList.length }),
      '',
      output.length > 2000 ? `${output.slice(0, 2000)}…` : output
    ];

    return {
      summary: t('sum.affFormatted', { authors: authorsWithDisplayIndices.length, affiliations: displayAffiliationList.length, style: outputStyle }),
      previewText: previewLines.join('\n'),
      copyableItems: [output],
      outputs
    };
  }
};