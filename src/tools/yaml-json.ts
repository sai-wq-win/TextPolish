import { t } from '../i18n';
import { readTextFromFile } from '../utils/format';
import type { Tool } from './types';
import { UserInputError } from '../utils/pdf-utils';

export type YamlJsonDirection = 'yaml-to-json' | 'json-to-yaml';

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function setSafeProperty(target: Record<string, unknown>, key: string, value: unknown): void {
  // Always use defineProperty so __proto__ / constructor / prototype never mutate Object.prototype
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    configurable: true,
    writable: true
  });
}

function stripYamlComment(line: string): string {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "'" && !inDouble) {
      if (inSingle && line[i + 1] === "'") {
        i++;
        continue;
      }
      inSingle = !inSingle;
    } else if (ch === '"' && !inSingle) {
      if (ch === '"' && line[i - 1] !== '\\') {
        inDouble = !inDouble;
      } else if (line[i - 1] === '\\') {
        // Count preceding backslashes
        let bs = 0;
        for (let j = i - 1; j >= 0 && line[j] === '\\'; j--) bs++;
        if (bs % 2 === 0) inDouble = !inDouble;
      }
    } else if (ch === '#' && !inSingle && !inDouble) {
      if (i === 0 || /\s/.test(line[i - 1])) {
        return line.slice(0, i).replace(/\s+$/, '');
      }
    }
  }
  return line.replace(/\s+$/, '');
}

function parseQuotedString(raw: string): string {
  if (raw.startsWith("'") && raw.endsWith("'") && raw.length >= 2) {
    return raw.slice(1, -1).replace(/''/g, "'");
  }
  if (raw.startsWith('"') && raw.endsWith('"') && raw.length >= 2) {
    const inner = raw.slice(1, -1);
    return inner.replace(/\\(u[0-9a-fA-F]{4}|["\\/bfnrt])/g, (_m, esc: string) => {
      switch (esc[0]) {
        case '"': return '"';
        case '\\': return '\\';
        case '/': return '/';
        case 'b': return '\b';
        case 'f': return '\f';
        case 'n': return '\n';
        case 'r': return '\r';
        case 't': return '\t';
        case 'u': return String.fromCharCode(parseInt(esc.slice(1), 16));
        default: return esc;
      }
    });
  }
  return raw;
}

function checkUnsupportedYamlToken(token: string, lineNum: number): void {
  const trimmed = token.trim();
  if (!trimmed) return;
  if (trimmed.startsWith("'") || trimmed.startsWith('"')) return;
  if (/^&[A-Za-z0-9_-]+/.test(trimmed) || /\s&[A-Za-z0-9_-]+/.test(trimmed)) {
    throw new UserInputError(t('err.yamlUnsupported', { feature: `anchors (&) at line ${lineNum}` }));
  }
  if (/^\*[A-Za-z0-9_-]+/.test(trimmed)) {
    throw new UserInputError(t('err.yamlUnsupported', { feature: `aliases (*) at line ${lineNum}` }));
  }
  if (/^![^\s]*/.test(trimmed)) {
    throw new UserInputError(t('err.yamlUnsupported', { feature: `custom tags (!) at line ${lineNum}` }));
  }
}

function parseFlowCollection(raw: string, lineNum: number): unknown {
  const trimmed = raw.trim();
  checkUnsupportedYamlToken(trimmed, lineNum);
  // Flow collections in our subset reuse JSON-compatible syntax with single-quoted or unquoted keys/items
  // Tokenize safely without eval
  let i = 0;

  function skipWs(): void {
    while (i < trimmed.length && /\s/.test(trimmed[i])) i++;
  }

  function parseVal(): unknown {
    skipWs();
    if (i >= trimmed.length) throw new UserInputError(t('err.yamlSyntax', { line: lineNum }));
    const ch = trimmed[i];
    if (ch === '[') {
      i++;
      const arr: unknown[] = [];
      skipWs();
      if (trimmed[i] === ']') {
        i++;
        return arr;
      }
      while (i < trimmed.length) {
        arr.push(parseVal());
        skipWs();
        if (trimmed[i] === ',') {
          i++;
          skipWs();
          if (trimmed[i] === ']') {
            i++;
            return arr;
          }
          continue;
        }
        if (trimmed[i] === ']') {
          i++;
          return arr;
        }
        throw new UserInputError(t('err.yamlSyntax', { line: lineNum }));
      }
      throw new UserInputError(t('err.yamlSyntax', { line: lineNum }));
    }
    if (ch === '{') {
      i++;
      const obj: Record<string, unknown> = {};
      skipWs();
      if (trimmed[i] === '}') {
        i++;
        return obj;
      }
      while (i < trimmed.length) {
        skipWs();
        let key: string;
        if (trimmed[i] === '"' || trimmed[i] === "'") {
          key = parseFlowString();
        } else {
          const start = i;
          while (i < trimmed.length && trimmed[i] !== ':' && trimmed[i] !== ',' && trimmed[i] !== '}') i++;
          key = trimmed.slice(start, i).trim();
        }
        skipWs();
        if (trimmed[i] !== ':') throw new UserInputError(t('err.yamlSyntax', { line: lineNum }));
        i++;
        const val = parseVal();
        setSafeProperty(obj, key, val);
        skipWs();
        if (trimmed[i] === ',') {
          i++;
          skipWs();
          if (trimmed[i] === '}') {
            i++;
            return obj;
          }
          continue;
        }
        if (trimmed[i] === '}') {
          i++;
          return obj;
        }
        throw new UserInputError(t('err.yamlSyntax', { line: lineNum }));
      }
      throw new UserInputError(t('err.yamlSyntax', { line: lineNum }));
    }
    if (ch === '"' || ch === "'") {
      return parseFlowString();
    }
    const start = i;
    while (i < trimmed.length && !/[,\]}]/.test(trimmed[i])) i++;
    const atom = trimmed.slice(start, i).trim();
    return parseScalar(atom, lineNum);
  }

  function parseFlowString(): string {
    const quote = trimmed[i];
    const start = i;
    i++;
    while (i < trimmed.length) {
      if (quote === "'" && trimmed[i] === "'") {
        if (trimmed[i + 1] === "'") {
          i += 2;
          continue;
        }
        i++;
        return parseQuotedString(trimmed.slice(start, i));
      }
      if (quote === '"' && trimmed[i] === '"') {
        let bs = 0;
        for (let j = i - 1; j > start && trimmed[j] === '\\'; j--) bs++;
        if (bs % 2 === 0) {
          i++;
          return parseQuotedString(trimmed.slice(start, i));
        }
      }
      i++;
    }
    throw new UserInputError(t('err.yamlSyntax', { line: lineNum }));
  }

  const res = parseVal();
  skipWs();
  if (i !== trimmed.length) throw new UserInputError(t('err.yamlSyntax', { line: lineNum }));
  return res;
}

function parseScalar(raw: string, lineNum: number): unknown {
  const trimmed = raw.trim();
  checkUnsupportedYamlToken(trimmed, lineNum);

  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)
  ) {
    return parseQuotedString(trimmed);
  }
  if (trimmed.startsWith('"') || trimmed.startsWith("'")) {
    throw new UserInputError(t('err.yamlSyntax', { line: lineNum }));
  }
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    return parseFlowCollection(trimmed, lineNum);
  }
  if (trimmed === '' || trimmed === 'null' || trimmed === 'Null' || trimmed === 'NULL' || trimmed === '~') {
    return null;
  }
  if (trimmed === 'true' || trimmed === 'True' || trimmed === 'TRUE') return true;
  if (trimmed === 'false' || trimmed === 'False' || trimmed === 'FALSE') return false;
  if (/^[+-]?(?:0|[1-9][0-9]*)$/.test(trimmed)) {
    const n = Number(trimmed);
    if (Number.isSafeInteger(n)) return n;
  }
  if (/^0x[0-9a-fA-F]+$/.test(trimmed)) {
    return parseInt(trimmed.slice(2), 16);
  }
  if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(trimmed)) {
    const n = Number(trimmed);
    if (Number.isFinite(n)) return n;
  }
  return trimmed;
}

function splitKeyValue(content: string, lineNum: number): { key: string; rest: string } | null {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < content.length; i++) {
    const ch = content[i];
    if (ch === "'" && !inDouble) {
      if (inSingle && content[i + 1] === "'") {
        i++;
        continue;
      }
      inSingle = !inSingle;
    } else if (ch === '"' && !inSingle) {
      let bs = 0;
      for (let j = i - 1; j >= 0 && content[j] === '\\'; j--) bs++;
      if (bs % 2 === 0) inDouble = !inDouble;
    } else if (ch === ':' && !inSingle && !inDouble) {
      if (i + 1 === content.length || /\s/.test(content[i + 1])) {
        const rawKey = content.slice(0, i).trim();
        if (!rawKey) throw new UserInputError(t('err.yamlSyntax', { line: lineNum }));
        checkUnsupportedYamlToken(rawKey, lineNum);
        const key = parseQuotedString(rawKey);
        if (key === '<<') {
          throw new UserInputError(t('err.yamlUnsupported', { feature: `merge key (<<) at line ${lineNum}` }));
        }
        return { key, rest: content.slice(i + 1).trim() };
      }
    }
  }
  return null;
}

interface YamlLine {
  indent: number;
  raw: string;
  content: string;
  lineNum: number;
}

/**
 * Parse a safe YAML 1.2 Core-Schema subset into a plain JS value.
 * Explicitly rejects anchors, aliases, merge keys, custom tags, tab indentation, and multi-doc streams.
 */
export function parseYamlSubset(yamlText: string): unknown {
  if (!yamlText.trim()) {
    throw new UserInputError(t('err.yamlJsonNoInput'));
  }

  const rawLines = yamlText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const lines: YamlLine[] = [];
  let seenDocStart = false;

  for (let idx = 0; idx < rawLines.length; idx++) {
    const lineNum = idx + 1;
    const raw = rawLines[idx];
    const leadMatch = /^([ \t]*)/.exec(raw);
    const lead = leadMatch ? leadMatch[1] : '';
    if (lead.includes('\t')) {
      throw new UserInputError(t('err.yamlTabIndent', { line: lineNum }));
    }
    const stripped = stripYamlComment(raw);
    const trimmed = stripped.trim();
    if (!trimmed) continue;

    if (trimmed === '---') {
      if (seenDocStart || lines.length > 0) {
        throw new UserInputError(t('err.yamlUnsupported', { feature: `multi-document stream (---) at line ${lineNum}` }));
      }
      seenDocStart = true;
      continue;
    }
    if (trimmed === '...') {
      for (let rem = idx + 1; rem < rawLines.length; rem++) {
        const remStripped = stripYamlComment(rawLines[rem]).trim();
        if (remStripped) {
          throw new UserInputError(t('err.yamlTrailingAfterEnd', { line: rem + 1 }));
        }
      }
      break;
    }

    lines.push({
      indent: lead.length,
      raw,
      content: trimmed,
      lineNum
    });
  }

  if (lines.length === 0) {
    throw new UserInputError(t('err.yamlJsonNoInput'));
  }

  let cursor = 0;

  function parseBlockScalarHeader(header: string): { style: '|' | '>'; chomp: 'clip' | 'strip' | 'keep'; explicitIndent: number | null } | null {
    const m = /^([|>])(?:([+-])([1-9])?|([1-9])([+-])?)?$/.exec(header);
    if (!m) return null;
    const style = m[1] as '|' | '>';
    const chompSym = m[2] ?? m[5];
    const indentDigit = m[3] ?? m[4];
    const chomp = chompSym === '-' ? 'strip' : chompSym === '+' ? 'keep' : 'clip';
    return {
      style,
      chomp,
      explicitIndent: indentDigit ? Number(indentDigit) : null
    };
  }

  function parseBlockScalar(header: string, parentIndent: number, headerLineNum: number): string {
    const parsedHeader = parseBlockScalarHeader(header);
    if (!parsedHeader) {
      throw new UserInputError(t('err.yamlSyntax', { line: headerLineNum }));
    }
    const { style, chomp, explicitIndent } = parsedHeader;

    // Determine block scalar indentation from explicit indicator or first non-empty raw line
    const baseRawIdx = headerLineNum; // 1-based next line index in rawLines
    let blockIndent = explicitIndent !== null ? parentIndent + explicitIndent : -1;
    const collected: string[] = [];

    for (let r = baseRawIdx; r < rawLines.length; r++) {
      const rl = rawLines[r];
      const leadMatch = /^([ \t]*)/.exec(rl);
      const lead = leadMatch ? leadMatch[1] : '';
      if (lead.includes('\t')) {
        throw new UserInputError(t('err.yamlTabIndent', { line: r + 1 }));
      }
      const leadLen = lead.length;
      if (!rl.trim()) {
        collected.push('');
        continue;
      }
      if (blockIndent === -1) {
        if (leadLen <= parentIndent) break;
        blockIndent = leadLen;
      }
      if (leadLen < blockIndent) break;
      collected.push(rl.slice(blockIndent));
    }

    // Advance cursor past lines belonging to this block scalar
    const lastConsumedLineNum = baseRawIdx + collected.length;
    while (cursor < lines.length && lines[cursor].lineNum <= lastConsumedLineNum) {
      cursor++;
    }

    while (collected.length > 0 && collected[collected.length - 1] === '' && chomp !== 'keep') {
      collected.pop();
    }

    let body: string;
    if (style === '|') {
      body = collected.join('\n');
    } else {
      // Folded: join adjacent non-empty lines with spaces, preserve blank lines as newlines
      const parts: string[] = [];
      for (let k = 0; k < collected.length; k++) {
        const cur = collected[k];
        if (cur === '') {
          parts.push('\n');
        } else if (parts.length > 0 && parts[parts.length - 1] !== '\n') {
          parts.push(' ' + cur);
        } else {
          parts.push(cur);
        }
      }
      body = parts.join('');
    }

    if (chomp === 'strip') return body;
    return body.length > 0 ? `${body}\n` : '';
  }

  function parseNode(minIndent: number): unknown {
    if (cursor >= lines.length) return null;
    const cur = lines[cursor];
    if (cur.content === '-' || cur.content.startsWith('- ')) {
      return parseSequence(cur.indent);
    }
    const kv = splitKeyValue(cur.content, cur.lineNum);
    if (kv) {
      return parseMapping(cur.indent);
    }
    if (cur.indent < minIndent) return null;
    cursor++;
    return parseScalar(cur.content, cur.lineNum);
  }

  function parseSequence(seqIndent: number): unknown[] {
    const arr: unknown[] = [];
    while (cursor < lines.length) {
      const cur = lines[cursor];
      if (cur.indent < seqIndent) break;
      if (cur.indent > seqIndent) {
        throw new UserInputError(t('err.yamlSyntax', { line: cur.lineNum }));
      }
      if (!(cur.content === '-' || cur.content.startsWith('- '))) break;

      const afterDash = cur.content.slice(1).trim();
      const dashLineNum = cur.lineNum;
      cursor++;

      if (!afterDash) {
        if (cursor < lines.length && lines[cursor].indent > seqIndent) {
          arr.push(parseNode(seqIndent + 1));
        } else {
          arr.push(null);
        }
        continue;
      }

      if (/^[|>][+-]?\d*$/.test(afterDash) || /^[|>]\d+[+-]?$/.test(afterDash)) {
        arr.push(parseBlockScalar(afterDash, seqIndent, dashLineNum));
        continue;
      }

      const inlineKv = splitKeyValue(afterDash, dashLineNum);
      if (inlineKv) {
        const obj: Record<string, unknown> = {};
        const itemIndent = cur.indent + 2;
        if (!inlineKv.rest) {
          if (cursor < lines.length && lines[cursor].indent > itemIndent) {
            setSafeProperty(obj, inlineKv.key, parseNode(itemIndent + 1));
          } else {
            setSafeProperty(obj, inlineKv.key, null);
          }
        } else if (/^[|>][+-]?\d*$/.test(inlineKv.rest) || /^[|>]\d+[+-]?$/.test(inlineKv.rest)) {
          setSafeProperty(obj, inlineKv.key, parseBlockScalar(inlineKv.rest, itemIndent, dashLineNum));
        } else {
          setSafeProperty(obj, inlineKv.key, parseScalar(inlineKv.rest, dashLineNum));
        }
        // Parse any sibling keys indented under this sequence item
        while (cursor < lines.length && lines[cursor].indent === itemIndent) {
          const sibling = lines[cursor];
          const sibKv = splitKeyValue(sibling.content, sibling.lineNum);
          if (!sibKv) break;
          cursor++;
          if (!sibKv.rest) {
            if (cursor < lines.length && lines[cursor].indent > itemIndent) {
              setSafeProperty(obj, sibKv.key, parseNode(itemIndent + 1));
            } else {
              setSafeProperty(obj, sibKv.key, null);
            }
          } else if (/^[|>][+-]?\d*$/.test(sibKv.rest) || /^[|>]\d+[+-]?$/.test(sibKv.rest)) {
            setSafeProperty(obj, sibKv.key, parseBlockScalar(sibKv.rest, itemIndent, sibling.lineNum));
          } else {
            setSafeProperty(obj, sibKv.key, parseScalar(sibKv.rest, sibling.lineNum));
          }
        }
        arr.push(obj);
        continue;
      }

      arr.push(parseScalar(afterDash, dashLineNum));
    }
    return arr;
  }

  function parseMapping(mapIndent: number): Record<string, unknown> {
    const obj: Record<string, unknown> = {};
    while (cursor < lines.length) {
      const cur = lines[cursor];
      if (cur.indent < mapIndent) break;
      if (cur.indent > mapIndent) {
        throw new UserInputError(t('err.yamlSyntax', { line: cur.lineNum }));
      }
      if (cur.content === '-' || cur.content.startsWith('- ')) break;

      const kv = splitKeyValue(cur.content, cur.lineNum);
      if (!kv) {
        throw new UserInputError(t('err.yamlSyntax', { line: cur.lineNum }));
      }
      const keyLineNum = cur.lineNum;
      cursor++;

      if (!kv.rest) {
        if (
          cursor < lines.length &&
          (lines[cursor].indent > mapIndent ||
            (lines[cursor].indent === mapIndent &&
              (lines[cursor].content === '-' || lines[cursor].content.startsWith('- '))))
        ) {
          setSafeProperty(obj, kv.key, parseNode(mapIndent));
        } else {
          setSafeProperty(obj, kv.key, null);
        }
      } else if (/^[|>][+-]?\d*$/.test(kv.rest) || /^[|>]\d+[+-]?$/.test(kv.rest)) {
        setSafeProperty(obj, kv.key, parseBlockScalar(kv.rest, mapIndent, keyLineNum));
      } else {
        setSafeProperty(obj, kv.key, parseScalar(kv.rest, keyLineNum));
      }
    }
    return obj;
  }

  const root = parseNode(0);
  if (cursor < lines.length) {
    throw new UserInputError(t('err.yamlSyntax', { line: lines[cursor].lineNum }));
  }
  return root;
}

function formatYamlKey(key: string): string {
  if (
    key === '' ||
    DANGEROUS_KEYS.has(key) ||
    /[:#{}[\],&*!|>'"%@`\s]|^(?:true|false|null|~|\d)/i.test(key)
  ) {
    return JSON.stringify(key);
  }
  return key;
}

function formatYamlString(val: string, indent: number): string {
  if (val.includes('\n')) {
    const pad = '  '.repeat(indent + 1);
    const chomp = val.endsWith('\n') ? '|' : '|-';
    const trimmed = val.endsWith('\n') ? val.slice(0, -1) : val;
    const body = trimmed
      .split('\n')
      .map(line => (line ? `${pad}${line}` : ''))
      .join('\n');
    return `${chomp}\n${body}`;
  }
  if (
    val === '' ||
    /^\s|\s$/.test(val) ||
    /^(?:true|false|null|~|0x[0-9a-f]+|[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)$/i.test(val) ||
    /[:#{}[\],&*!|>'"%@`]/.test(val)
  ) {
    return JSON.stringify(val);
  }
  return val;
}

/**
 * Serialize a parsed JSON value into clean 2-space-indented YAML.
 */
export function stringifyToYaml(value: unknown, indent = 0): string {
  const pad = '  '.repeat(indent);

  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean' || typeof value === 'number') return String(value);
  if (typeof value === 'string') return formatYamlString(value, indent);

  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    return value
      .map(item => {
        if (item !== null && typeof item === 'object') {
          if (Array.isArray(item) && item.length === 0) return `${pad}- []`;
          if (!Array.isArray(item) && Object.keys(item).length === 0) return `${pad}- {}`;
          const nested = stringifyToYaml(item, indent + 1);
          const firstLine = nested.replace(/^\s+/, '');
          return `${pad}- ${firstLine}`;
        }
        return `${pad}- ${stringifyToYaml(item, indent + 1)}`;
      })
      .join('\n');
  }

  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length === 0) return '{}';
  return entries
    .map(([k, v]) => {
      const keyStr = formatYamlKey(k);
      if (v !== null && typeof v === 'object') {
        if (Array.isArray(v) && v.length === 0) return `${pad}${keyStr}: []`;
        if (!Array.isArray(v) && Object.keys(v).length === 0) return `${pad}${keyStr}: {}`;
        return `${pad}${keyStr}:\n${stringifyToYaml(v, indent + 1)}`;
      }
      return `${pad}${keyStr}: ${stringifyToYaml(v, indent)}`;
    })
    .join('\n');
}

export function convertYamlAndJson(source: string, direction: YamlJsonDirection): string {
  if (!source.trim()) {
    throw new UserInputError(t('err.yamlJsonNoInput'));
  }

  if (direction === 'yaml-to-json') {
    const parsed = parseYamlSubset(source);
    return JSON.stringify(parsed, null, 2);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch (err) {
    throw new UserInputError(
      t('err.jsonInvalid', { detail: err instanceof Error ? err.message : String(err) })
    );
  }
  return stringifyToYaml(parsed, 0);
}

export const yamlJsonTool: Tool = {
  id: 'yaml-json',
  name: 'YAML <-> JSON Converter',
  accepts: ['.yaml', '.yml', '.json', '.txt'],
  needs: 0,
  allowEmptyFiles: true,
  allowClear: true,
  desc: 'Convert a safe YAML 1.2 subset to JSON and JSON to YAML locally',
  icon: '<path d="M4 7h16M4 12h10M4 17h16"/><path d="M18 10l2 2-2 2"/>',
  optionFields: [
    {
      type: 'select',
      key: 'direction',
      label: 'Direction',
      defaultValue: 'yaml-to-json',
      choices: [
        { value: 'yaml-to-json', label: 'YAML -> JSON' },
        { value: 'json-to-yaml', label: 'JSON -> YAML' }
      ]
    },
    {
      type: 'textarea',
      key: 'textInput',
      label: 'YAML or JSON input (optional if a file is selected)',
      defaultValue: '',
      placeholder: 'name: TextPolish\nfeatures:\n  - local\n  - offline'
    }
  ],

  async run(files, options) {
    const direction =
      (String(options.values.direction ?? 'yaml-to-json') as YamlJsonDirection) || 'yaml-to-json';
    const textInput = String(options.values.textInput ?? '');

    let source = '';
    if (files.length > 0) {
      source = await readTextFromFile(files[0], options.onProgress, options.signal);
    } else {
      source = textInput;
    }

    const output = convertYamlAndJson(source, direction);
    const previewBody = output.length > 12000 ? `${output.slice(0, 12000)}\n…` : output;
    const isYamlToJson = direction === 'yaml-to-json';

    return {
      summary: isYamlToJson ? t('sum.yamlToJsonDone') : t('sum.jsonToYamlDone'),
      previewText: [t('prev.yamlSubsetNote'), '', previewBody].join('\n'),
      copyableItems: [output],
      outputs: [
        {
          name: isYamlToJson ? 'converted.json' : 'converted.yaml',
          blob: new Blob([output], {
            type: isYamlToJson ? 'application/json;charset=utf-8' : 'text/yaml;charset=utf-8'
          })
        }
      ]
    };
  }
};
