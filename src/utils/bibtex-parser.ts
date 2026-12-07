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
