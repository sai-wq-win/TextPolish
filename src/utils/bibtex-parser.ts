export interface BibEntry {
  type: string;
  key: string;
  /** Resolved text per field (macros expanded, `#` parts joined). Used for matching and citations. */
  fields: Map<string, string>;
  /**
   * Original BibTeX expression for fields that use a macro or `#` concatenation
   * (e.g. `jcp`, `jan`, `"Smith, A" # " and Jones, B"`). formatBibEntry writes these back
   * unchanged, because wrapping them in braces would turn macro names into literal text.
   */
  expressions?: Map<string, string>;
}

export interface BibFile {
  entries: BibEntry[];
  /** `@string` definitions in source order; must be written back or macro references break. */
  strings: Array<{ name: string; expression: string }>;
  /** Verbatim `@preamble{...}` and `@comment{...}` blocks (LaTeX macros, JabRef group data). */
  verbatim: string[];
}

const MONTH_MACROS: Record<string, string> = {
  jan: 'January', feb: 'February', mar: 'March', apr: 'April', may: 'May', jun: 'June',
  jul: 'July', aug: 'August', sep: 'September', oct: 'October', nov: 'November', dec: 'December'
};

export const BIB_FIELD_ORDER = [
  'author',
  'editor',
  'title',
  'booktitle',
  'journal',
  'year',
  'volume',
  'number',
  'pages',
  'month',
  'publisher',
  'address',
  'doi',
  'url',
  'isbn',
  'issn',
  'note'
];

export function cleanBibValue(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

export function normaliseBibTitle(value: string): string {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[{}]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function isEscapedAt(input: string, index: number): boolean {
  let backslashes = 0;
  for (let p = index - 1; p >= 0 && input[p] === '\\'; p--) backslashes += 1;
  return backslashes % 2 === 1;
}

export function parseBibTeX(rawInput: string): BibEntry[] {
  return parseBibTeXFile(rawInput).entries;
}

export function parseBibTeXFile(rawInput: string, seededMacros?: Map<string, string>): BibFile {
  const input = rawInput.replace(/^\uFEFF/, '');
  const entries: BibEntry[] = [];
  const strings: BibFile['strings'] = [];
  const verbatim: string[] = [];
  const macros = new Map<string, string>(seededMacros ?? Object.entries(MONTH_MACROS));
  let i = 0;
  const len = input.length;

  const skipSpaces = () => {
    while (i < len && /\s/.test(input[i])) i++;
  };

  /** Reads one value (braced, quoted, number or macro) and any `#`-joined parts that follow. */
  const readValue = (closeChar: string): { resolved: string; expression: string; simple: boolean } => {
    const parts: Array<{ text: string; source: string; literal: boolean }> = [];
    for (;;) {
      skipSpaces();
      if (input[i] === '{') {
        i++;
        let depth = 1;
        const valStart = i;
        while (i < len && depth > 0) {
          const ch = input[i];
          const escaped = isEscapedAt(input, i);
          if (!escaped && ch === '{') depth++;
          else if (!escaped && ch === '}') depth--;
          if (depth > 0) i++;
        }
        const body = input.slice(valStart, i);
        if (input[i] === '}') i++;
        parts.push({ text: body, source: `{${body}}`, literal: true });
      } else if (input[i] === '"') {
        i++;
        const valStart = i;
        let depth = 0;
        while (i < len) {
          const ch = input[i];
          const escaped = isEscapedAt(input, i);
          if (ch === '{' && !escaped) depth++;
          else if (ch === '}' && !escaped) depth = Math.max(0, depth - 1);
          else if (ch === '"' && !escaped && depth === 0) break;
          i++;
        }
        const body = input.slice(valStart, i);
        if (input[i] === '"') i++;
        parts.push({ text: body, source: `"${body}"`, literal: true });
      } else {
        const valStart = i;
        while (i < len && input[i] !== ',' && input[i] !== closeChar && input[i] !== '#') i++;
        const token = input.slice(valStart, i).trim();
        if (token) {
          const isNumber = /^\d+$/.test(token);
          const known = macros.get(token.toLowerCase());
          parts.push({
            text: isNumber ? token : (known ?? token),
            source: token,
            literal: isNumber
          });
        }
      }
      skipSpaces();
      if (input[i] === '#') {
        i++;
        continue;
      }
      break;
    }
    const resolved = parts.map(p => p.text).join('');
    const simple = parts.length <= 1 && parts.every(p => p.literal);
    return { resolved, expression: parts.map(p => p.source).join(' # '), simple };
  };

  const skipBlock = (openChar: string, closeChar: string): void => {
    let depth = 1;
    while (i < len && depth > 0) {
      if (input[i] === openChar) depth++;
      else if (input[i] === closeChar) depth--;
      i++;
    }
  };

  while (i < len) {
    // Skip prose and % line comments (a commented-out "% @article{...}" must not become an entry).
    while (i < len && input[i] !== '@') {
      if (input[i] === '%') {
        while (i < len && input[i] !== '\n') i++;
      } else {
        i++;
      }
    }
    if (i >= len) break;
    i += 1;

    const typeStart = i;
    while (i < len && /[A-Za-z0-9_-]/.test(input[i])) i++;
    const type = input.slice(typeStart, i).trim().toLowerCase();
    skipSpaces();

    if (!type || (input[i] !== '{' && input[i] !== '(')) continue;
    const openChar = input[i];
    const closeChar = openChar === '{' ? '}' : ')';
    i++;

    if (type === 'string') {
      skipSpaces();
      const nameStart = i;
      while (i < len && /[A-Za-z0-9_:-]/.test(input[i])) i++;
      const name = input.slice(nameStart, i);
      skipSpaces();
      if (name && input[i] === '=') {
        i++;
        const value = readValue(closeChar);
        macros.set(name.toLowerCase(), value.resolved);
        strings.push({ name, expression: value.expression });
      }
      while (i < len && input[i] !== closeChar) i++;
      i++;
      continue;
    }

    if (type === 'comment' || type === 'preamble') {
      const blockStart = i;
      skipBlock(openChar, closeChar);
      verbatim.push(`@${type}${openChar}${input.slice(blockStart, i - 1)}${closeChar}`);
      continue;
    }

    skipSpaces();
    const keyStart = i;
    while (i < len && input[i] !== ',' && input[i] !== closeChar) i++;
    const key = input.slice(keyStart, i).trim();
    if (input[i] === ',') i++;

    const fields = new Map<string, string>();
    const expressions = new Map<string, string>();

    while (i < len) {
      skipSpaces();
      if (i >= len || input[i] === closeChar) {
        i++;
        break;
      }

      const nameStart = i;
      while (i < len && /[A-Za-z0-9_:-]/.test(input[i])) i++;
      const fieldName = input.slice(nameStart, i).trim().toLowerCase();
      skipSpaces();

      if (!fieldName || input[i] !== '=') {
        while (i < len && input[i] !== ',' && input[i] !== closeChar) i++;
        if (input[i] === ',') i++;
        continue;
      }
      i++;

      const value = readValue(closeChar);
      const cleanedVal = cleanBibValue(value.resolved);
      if (cleanedVal) {
        fields.set(fieldName, cleanedVal);
        if (!value.simple) expressions.set(fieldName, value.expression);
        else expressions.delete(fieldName);
      }

      skipSpaces();
      if (input[i] === ',') i++;
    }

    if (key) {
      entries.push({ type, key, fields, ...(expressions.size ? { expressions } : {}) });
    }
  }

  // BibTeX allows an @string to be defined AFTER the entries that use it. The first pass collected
  // every definition, so parse once more with them known (only when needed, and never recursively).
  if (!seededMacros && strings.length > 0) return parseBibTeXFile(rawInput, macros);
  return { entries, strings, verbatim };
}

export function formatBibEntry(entry: BibEntry): string {
  const orderedNames = [
    ...BIB_FIELD_ORDER.filter(name => entry.fields.has(name)),
    ...Array.from(entry.fields.keys())
      .filter(name => !BIB_FIELD_ORDER.includes(name))
      .sort()
  ];

  const fieldLines = orderedNames.map(
    name => `  ${name} = ${entry.expressions?.get(name) ?? `{${entry.fields.get(name) ?? ''}}`}`
  );
  if (fieldLines.length === 0) {
    return `@${entry.type}{${entry.key}}`;
  }
  return `@${entry.type}{${entry.key},\n${fieldLines.join(',\n')}\n}`;
}

/**
 * Detects brace-protected segments in a title that should not be case-modified.
 * Returns an array of { start, end, text } for each protected segment.
 */
export function findProtectedSegments(title: string): Array<{ start: number; end: number; text: string }> {
  const segments: Array<{ start: number; end: number; text: string }> = [];
  let depth = 0;
  let segmentStart = -1;

  for (let i = 0; i < title.length; i++) {
    const ch = title[i];
    const escaped = isEscapedAt(title, i);

    if (!escaped && ch === '{') {
      if (depth === 0) {
        segmentStart = i;
      }
      depth++;
    } else if (!escaped && ch === '}') {
      if (depth > 0) {
        depth--;
        if (depth === 0 && segmentStart >= 0) {
          segments.push({
            start: segmentStart,
            end: i + 1,
            text: title.slice(segmentStart, i + 1)
          });
          segmentStart = -1;
        }
      }
    }
  }
  return segments;
}

/**
 * Finds LaTeX command segments (e.g., \emph{...}, \textbf{...}, \textit{...}, \url{...})
 * that should not be case-modified.
 */
function findLatexCommandSegments(title: string): Array<{ start: number; end: number; text: string }> {
  const segments: Array<{ start: number; end: number; text: string }> = [];
  const latexCommandRegex = /\\(?:emph|textbf|textit|textsc|textrm|texttt|textsf|url|href|doi|cite|ref|label|footnote|footnotemark|footnotetext|parencite|textcite|autocite|Cite|TextCite)\s*\{/g;
  
  let match;
  while ((match = latexCommandRegex.exec(title)) !== null) {
    const start = match.index;
    // Find the matching closing brace
    let depth = 0;
    let end = -1;
    for (let i = match.index + match[0].length - 1; i < title.length; i++) {
      const ch = title[i];
      if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) {
          end = i + 1;
          break;
        }
      }
    }
    if (end > start) {
      segments.push({ start, end, text: title.slice(start, end) });
    }
  }
  return segments;
}

/**
 * Applies sentence case to a title while preserving:
 * - Brace-protected segments (e.g., {NASA}, {XPS}, {SnO2})
 * - LaTeX commands (e.g., \emph{...}, \textbf{...}, \url{...})
 * Protected segments are left unchanged.
 */
export function applySentenceCaseWithProtection(title: string): string {
  const braceProtected = findProtectedSegments(title);
  const latexProtected = findLatexCommandSegments(title);
  
  // Merge and sort all protected segments by start position
  const allProtected = [...braceProtected, ...latexProtected]
    .sort((a, b) => a.start - b.start);
  
  // Merge overlapping segments
  const merged: Array<{ start: number; end: number; text: string }> = [];
  for (const seg of allProtected) {
    if (merged.length === 0 || seg.start >= merged[merged.length - 1].end) {
      merged.push(seg);
    } else {
      // Overlapping - extend the previous segment
      const last = merged[merged.length - 1];
      last.end = Math.max(last.end, seg.end);
      last.text = title.slice(last.start, last.end);
    }
  }

  if (merged.length === 0) {
    // No protection needed, apply standard sentence case
    return title.charAt(0).toUpperCase() + title.slice(1).toLowerCase();
  }

  let result = '';
  let lastEnd = 0;

  for (const seg of merged) {
    // Process unprotected text before this segment
    const before = title.slice(lastEnd, seg.start);
    if (before) {
      if (lastEnd === 0) {
        // First segment - capitalize first letter
        result += before.charAt(0).toUpperCase() + before.slice(1).toLowerCase();
      } else {
        result += before.toLowerCase();
      }
    }
    // Add protected segment unchanged
    result += seg.text;
    lastEnd = seg.end;
  }

  // Process any remaining text after last protected segment
  const after = title.slice(lastEnd);
  if (after) {
    result += after.toLowerCase();
  }

  return result;
}

/**
 * Normalizes page ranges in a BibTeX entry's pages field.
 * Converts hyphens to en-dashes (--), expands shorthand ranges (e.g., 112-8 → 112--118),
 * and detects reversed or suspicious ranges.
 * Does NOT modify article numbers, eLocators, DOI values or non-page fields.
 * Returns { normalized: string; warnings: string[] }.
 */
export function normalizePageRange(pages: string): { normalized: string; warnings: string[] } {
  const warnings: string[] = [];
  let normalized = pages.trim();

  // Handle multiple page ranges separated by commas (e.g., "1-5, 8, 10-12")
  const parts = normalized.split(',').map(p => p.trim());
  const processedParts: string[] = [];

  for (const part of parts) {
    if (!part) continue;

    // Check for article number / eLocator patterns (e.g., "12345", "e12345", "S123", "A123")
    // These are typically longer numbers or alphanumeric identifiers, not page ranges
    const articleNumberMatch = part.match(/^(?:e|E|S|A|L)?\d{5,}$/);
    if (articleNumberMatch) {
      processedParts.push(part);
      continue;
    }

    // Check for en-dash or hyphen as range separator
    const rangeMatch = part.match(/^(\d+)\s*[–-]\s*(\d+)$/);
    if (rangeMatch) {
      const start = parseInt(rangeMatch[1], 10);
      const end = parseInt(rangeMatch[2], 10);
      const startStr = String(start);
      const endStr = String(end);
      // Shorthand: end has fewer digits than start (e.g., 112-8, 112-18)
      const isShorthand = endStr.length < startStr.length;

      if (isShorthand) {
        // Likely shorthand like 112-8 (meaning 112-118) or 112-18 (meaning 112-118)
        // Expansion: take the common prefix from start, append end
        // e.g., 112-8 → "11" + "8" = 118; 112-18 → "1" + "18" = 118
        const prefixLen = startStr.length - endStr.length;
        const expandedEnd = parseInt(startStr.slice(0, prefixLen) + endStr, 10);
        if (expandedEnd >= start && expandedEnd < start + Math.pow(10, endStr.length)) {
          processedParts.push(`${start}--${expandedEnd}`);
        } else {
          processedParts.push(`${start}--${end}`);
          warnings.push(`Ambiguous shorthand range: ${part}, kept as-is`);
        }
      } else if (start > end) {
        warnings.push(`Reversed page range: ${part} (start > end)`);
        // Keep original but normalize separator
        processedParts.push(`${start}--${end}`);
      } else {
        processedParts.push(`${start}--${end}`);
      }
    } else {
      // Single page number or non-numeric (e.g., article number, eLocator)
      processedParts.push(part);
    }
  }

  normalized = processedParts.join(', ');
  return { normalized, warnings };
}

/**
 * Detects conflicting or suspicious citation keys among entries.
 * Returns an array of warning messages.
 */
export function detectKeyConflicts(entries: BibEntry[]): string[] {
  const warnings: string[] = [];
  const keyMap = new Map<string, BibEntry[]>();

  for (const entry of entries) {
    const lowerKey = entry.key.toLowerCase();
    if (!keyMap.has(lowerKey)) {
      keyMap.set(lowerKey, []);
    }
    keyMap.get(lowerKey)!.push(entry);
  }

  for (const [, entries] of keyMap) {
    if (entries.length > 1) {
      // Case-insensitive key conflict
      warnings.push(`Case-insensitive key conflict: ${entries.map(e => e.key).join(', ')}`);
    }
  }

  // Check for suspiciously similar keys (e.g., smith2024 vs smith2024a)
  const allKeys = entries.map(e => e.key).sort();
  for (let i = 0; i < allKeys.length - 1; i++) {
    const a = allKeys[i];
    const b = allKeys[i + 1];
    // If one key is a prefix of another with just a letter/number suffix
    if (b.startsWith(a) && /^[a-z0-9]+$/i.test(b.slice(a.length))) {
      warnings.push(`Potentially related keys: ${a}, ${b}`);
    }
  }

  return warnings;
}
