import { throwIfAborted } from '../utils/pdf-utils';
import type { Tool } from './types';

const KEYWORDS = new Set([
  'select', 'from', 'where', 'and', 'or', 'not', 'in', 'like', 'is', 'null', 'is null', 'is not null',
  'between', 'join', 'inner', 'left', 'right', 'outer', 'on', 'group by', 'order by', 'having',
  'limit', 'offset', 'insert', 'into', 'values', 'update', 'set', 'delete', 'create', 'table',
  'alter', 'drop', 'index', 'view', 'as', 'asc', 'desc', 'distinct', 'union', 'all', 'exists',
  'case', 'when', 'then', 'else', 'end', 'begin', 'commit', 'rollback', 'grant', 'revoke'
]);

const CLAUSE_STARTS = new Set([
  'select', 'from', 'where', 'group by', 'order by', 'having', 'limit', 'insert into',
  'update', 'delete from', 'create table', 'alter table', 'drop table', 'values', 'set',
  'join', 'left join', 'right join', 'inner join', 'outer join', 'on'
]);

function normalizeKeywordCase(word: string, casing: 'upper' | 'lower' | 'preserve'): string {
  if (casing === 'upper') return word.toUpperCase();
  if (casing === 'lower') return word.toLowerCase();
  return word;
}

function isKeyword(word: string): boolean {
  return KEYWORDS.has(word.toLowerCase());
}

export function formatSql(sql: string, options: { indent: '2' | '4' | 'tab'; casing: 'upper' | 'lower' | 'preserve'; dialect: string; signal?: AbortSignal }): { ok: true; result: string; warnings: string[] } | { ok: false; error: string } {
  const indentChar = options.indent === 'tab' ? '\t' : options.indent === '4' ? '    ' : '  ';
  const warnings: string[] = [];

  // Flag clearly unsupported constructs we do not transform.
  if (/\$\$/.test(sql)) warnings.push('Dollar-quoted strings ($$) detected; preserved as-is.');
  if (/@[\w]+/.test(sql)) warnings.push('User variables (@var) detected; preserved as-is.');
  if (/::/.test(sql) && options.dialect !== 'postgres') warnings.push('Type casts (::) detected; preserved as-is.');

  let level = 0;  const out: string[] = [];

  // Tokenize roughly: split into tokens respecting strings, comments, and parens.
  let i = 0;
  const n = sql.length;
  let current = '';
  let parenDepth = 0;
  let abortCheck = 0;

  const flush = () => {
    const trimmed = current.trim();
    if (trimmed) {
      const word = trimmed.split(/\s+/)[0];
      const lower = word.toLowerCase();
      const isClause = Array.from(CLAUSE_STARTS).some(c => lower === c || lower.startsWith(c + ' '));
      if (isClause && parenDepth === 0) {
        level = Math.max(0, level - 1);
        out.push(`${indentChar.repeat(level)}${trimmed}`);
        level++;
      } else {
        out.push(`${indentChar.repeat(level)}${trimmed}`);
      }
    }
    current = '';
  };

  while (i < n) {
    const ch = sql[i];
    if (ch === "'") {
      // string literal
      const end = sql.indexOf("'", i + 1);
      if (end === -1) {
        current += sql.slice(i);
        i = n;
      } else {
        current += sql.slice(i, end + 1);
        i = end + 1;
      }
      continue;
    }
    if (ch === '-' && sql[i + 1] === '-') {
      const end = sql.indexOf('\n', i);
      current += sql.slice(i, end === -1 ? n : end);
      i = end === -1 ? n : end;
      flush();
      continue;
    }
    if (ch === '/' && sql[i + 1] === '*') {
      const end = sql.indexOf('*/', i + 2);
      if (end === -1) {
        current += sql.slice(i);
        i = n;
      } else {
        current += sql.slice(i, end + 2);
        i = end + 2;
      }
      flush();
      continue;
    }
    if (ch === '(') {
      current += ch;
      parenDepth++;
      i++;
      continue;
    }
    if (ch === ')') {
      flush();
      current = ')';
      flush();
      parenDepth = Math.max(0, parenDepth - 1);
      level = Math.max(0, level - 1);
      i++;
      continue;
    }
    if (ch === ';' || ch === ',') {
      current += ch;
      flush();
      i++;
      continue;
    }
    if (/\s/.test(ch)) {
      current += ch;
      i++;
      continue;
    }
    current += ch;
    i++;
    abortCheck++;
    if (abortCheck >= 1000) {
      abortCheck = 0;
      if (options.signal?.aborted) throw new Error('Cancelled');
    }
  }
  flush();

  let result = out.filter(line => line.trim().length > 0).join('\n');
  if (!result.trim()) result = '';

  // Apply keyword casing to keyword tokens.
  if (options.casing !== 'preserve') {
    result = result.split('\n').map(line =>
      line.replace(/\b([A-Za-z][A-Za-z0-9_]*)\b/g, (m, word) => {
        if (isKeyword(word.toLowerCase())) return normalizeKeywordCase(word, options.casing);
        return m;
      })
    ).join('\n');
  }

  return { ok: true, result, warnings };
}

export const sqlFormatterTool: Tool = {
  id: 'sql-formatter',
  name: 'SQL Formatter',
  accepts: ['.sql', '.txt'],
  needs: 0,
  allowEmptyFiles: true,
  allowClear: true,
  desc: 'Format SQL with configurable indent and casing while preserving statement semantics.',
  icon: '<path d="M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5z"/>',

  optionFields: [
    {
      type: 'textarea',
      key: 'sqlInput',
      label: 'SQL to format',
      defaultValue: '',
      placeholder: 'Paste SQL here to format locally…'
    },
    {
      type: 'select',
      key: 'dialect',
      label: 'Dialect',
      defaultValue: 'ansi',
      choices: [
        { value: 'ansi', label: 'ANSI SQL' },
        { value: 'postgres', label: 'PostgreSQL' },
        { value: 'mysql', label: 'MySQL' },
        { value: 'sqlite', label: 'SQLite' }
      ]
    },
    {
      type: 'select',
      key: 'indent',
      label: 'Indentation',
      defaultValue: '2',
      choices: [
        { value: '2', label: '2 spaces' },
        { value: '4', label: '4 spaces' },
        { value: 'tab', label: 'Tab' }
      ]
    },
    {
      type: 'select',
      key: 'casing',
      label: 'Keyword casing',
      defaultValue: 'upper',
      choices: [
        { value: 'upper', label: 'UPPERCASE' },
        { value: 'lower', label: 'lowercase' },
        { value: 'preserve', label: 'Preserve' }
      ]
    }
  ],

  async run(files, options) {
    throwIfAborted(options.signal);
    let sql = '';
    if (files.length > 0) {
      sql = await (await import('../utils/format')).readTextFromFile(files[0], options.onProgress, options.signal);
    } else {
      sql = String(options.values.sqlInput ?? '');
    }
    throwIfAborted(options.signal);

    const dialect = String(options.values.dialect ?? 'ansi');
    const indent = String(options.values.indent ?? '2') as '2' | '4' | 'tab';
    const casing = String(options.values.casing ?? 'upper') as 'upper' | 'lower' | 'preserve';

    const result = formatSql(sql, { indent, casing, dialect, signal: options.signal });
    throwIfAborted(options.signal);

    if (!result.ok) {
      return {
        summary: 'SQL formatting failed',
        previewText: result.error,
        copyableItems: [],
        outputs: []
      };
    }

    const output = result.result;
    const preview = output.length > 4000 ? `${output.slice(0, 4000)}\n…` : output;
    const warningLine = result.warnings.length ? `\nWarnings:\n${result.warnings.map(w => `- ${w}`).join('\n')}` : '';
    return {
      summary: `SQL formatted (${output.length} bytes)${result.warnings.length ? ` · ${result.warnings.length} warning(s)` : ''}`,
      previewText: (preview || '(empty)') + warningLine,
      copyableItems: [output],
      outputs: [
        {
          name: 'formatted.sql',
          blob: new Blob([output], { type: 'application/sql;charset=utf-8' })
        }
      ]
    };
  }
};
