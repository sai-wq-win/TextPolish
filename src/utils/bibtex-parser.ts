export interface BibEntry {
  type: string;
  key: string;
  fields: Map<string, string>;
}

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

const DEFAULT_BIB_STRINGS: Record<string, string> = {
  jan: 'January',
  feb: 'February',
  mar: 'March',
  apr: 'April',
  may: 'May',
  jun: 'June',
  jul: 'July',
  aug: 'August',
  sep: 'September',
  oct: 'October',
  nov: 'November',
  dec: 'December'
};

function isEscapedAt(input: string, index: number): boolean {
  let backslashes = 0;
  for (let p = index - 1; p >= 0 && input[p] === '\\'; p--) {
    backslashes += 1;
  }
  return backslashes % 2 === 1;
}

export function parseBibTeX(rawInput: string): BibEntry[] {
  const input = rawInput.replace(/^\uFEFF/, '');
  const entries: BibEntry[] = [];
  const stringMacros = new Map<string, string>(Object.entries(DEFAULT_BIB_STRINGS));
  let i = 0;
  const len = input.length;

  const skipSpaces = () => {
    while (i < len && /\s/.test(input[i])) i++;
  };

  const readSingleValuePart = (closeChar: string): string => {
    skipSpaces();
    if (i >= len) return '';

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
      const val = input.slice(valStart, i);
      if (input[i] === '}') i++;
      return val;
    }

    if (input[i] === '"') {
      i++;
      let braceDepth = 0;
      const valStart = i;
      while (i < len) {
        const ch = input[i];
        const escaped = isEscapedAt(input, i);
        if (!escaped) {
          if (ch === '{') braceDepth++;
          else if (ch === '}' && braceDepth > 0) braceDepth--;
          else if (ch === '"' && braceDepth === 0) break;
        }
        i++;
      }
      const val = input.slice(valStart, i);
      if (input[i] === '"') i++;
      return val;
    }

    const valStart = i;
    while (i < len && input[i] !== ',' && input[i] !== closeChar && input[i] !== '#') i++;
    const rawAtom = input.slice(valStart, i).trim();
    if (/^\d+$/.test(rawAtom)) return rawAtom;
    const macroVal = stringMacros.get(rawAtom.toLowerCase());
    return macroVal ?? rawAtom;
  };

  const readFieldValue = (closeChar: string): string => {
    const parts: string[] = [readSingleValuePart(closeChar)];
    while (true) {
      skipSpaces();
      if (i < len && input[i] === '#') {
        i++;
        parts.push(readSingleValuePart(closeChar));
      } else {
        break;
      }
    }
    return cleanBibValue(parts.join(''));
  };

  while (i < len) {
    // Skip prose and % line comments cleanly until the next @ entry start.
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
      const macroName = input.slice(nameStart, i).trim().toLowerCase();
      skipSpaces();
      if (macroName && input[i] === '=') {
        i++;
        const macroValue = readFieldValue(closeChar);
        if (macroValue) {
          stringMacros.set(macroName, macroValue);
        }
      }
      let depth = 1;
      while (i < len && depth > 0) {
        const ch = input[i];
        if (!isEscapedAt(input, i)) {
          if (ch === openChar) depth++;
          else if (ch === closeChar) depth--;
        }
        i++;
      }
      continue;
    }

    if (type === 'comment' || type === 'preamble') {
      let depth = 1;
      while (i < len && depth > 0) {
        const ch = input[i];
        if (!isEscapedAt(input, i)) {
          if (ch === openChar) depth++;
          else if (ch === closeChar) depth--;
        }
        i++;
      }
      continue;
    }

    skipSpaces();
    const keyStart = i;
    while (i < len && input[i] !== ',' && input[i] !== closeChar) i++;
    const key = input.slice(keyStart, i).trim();
    if (input[i] === ',') i++;

    const fields = new Map<string, string>();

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
      const cleanedVal = readFieldValue(closeChar);
      if (cleanedVal) {
        fields.set(fieldName, cleanedVal);
      }

      skipSpaces();
      if (input[i] === ',') i++;
    }

    if (key) {
      entries.push({ type, key, fields });
    }
  }

  return entries;
}

export function formatBibEntry(entry: BibEntry): string {
  const orderedNames = [
    ...BIB_FIELD_ORDER.filter(name => entry.fields.has(name)),
    ...Array.from(entry.fields.keys())
      .filter(name => !BIB_FIELD_ORDER.includes(name))
      .sort()
  ];

  const fieldLines = orderedNames.map(name => `  ${name} = {${entry.fields.get(name) ?? ''}}`);
  if (fieldLines.length === 0) {
    return `@${entry.type}{${entry.key}}`;
  }
  return `@${entry.type}{${entry.key},\n${fieldLines.join(',\n')}\n}`;
}
