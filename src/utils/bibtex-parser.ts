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

export function parseBibTeX(rawInput: string): BibEntry[] {
  const input = rawInput.replace(/^\uFEFF/, '');
  const entries: BibEntry[] = [];
  let i = 0;
  const len = input.length;

  const skipSpaces = () => {
    while (i < len && /\s/.test(input[i])) i++;
  };

  while (i < len) {
    const atIndex = input.indexOf('@', i);
    if (atIndex === -1) break;
    i = atIndex + 1;

    const typeStart = i;
    while (i < len && /[A-Za-z0-9_-]/.test(input[i])) i++;
    const type = input.slice(typeStart, i).trim().toLowerCase();
    skipSpaces();

    if (!type || (input[i] !== '{' && input[i] !== '(')) continue;
    const openChar = input[i];
    const closeChar = openChar === '{' ? '}' : ')';
    i++;

    if (type === 'comment' || type === 'preamble' || type === 'string') {
      let depth = 1;
      while (i < len && depth > 0) {
        if (input[i] === openChar) depth++;
        else if (input[i] === closeChar) depth--;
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
      skipSpaces();

      let value = '';
      if (input[i] === '{') {
        i++;
        let depth = 1;
        const valStart = i;
        while (i < len && depth > 0) {
          const ch = input[i];
          const escaped = i > 0 && input[i - 1] === '\\';
          if (!escaped && ch === '{') depth++;
          else if (!escaped && ch === '}') depth--;
          if (depth > 0) i++;
        }
        value = input.slice(valStart, i);
        if (input[i] === '}') i++;
      } else if (input[i] === '"') {
        i++;
        const valStart = i;
        while (i < len) {
          if (input[i] === '"' && input[i - 1] !== '\\') break;
          i++;
        }
        value = input.slice(valStart, i);
        if (input[i] === '"') i++;
      } else {
        const valStart = i;
        while (i < len && input[i] !== ',' && input[i] !== closeChar) i++;
        value = input.slice(valStart, i);
      }

      const cleanedVal = cleanBibValue(value);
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
