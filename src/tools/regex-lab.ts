import { t } from '../i18n';
import { escapeHtml, readTextFromFile } from '../utils/format';
import type { Tool } from './types';

export const MAX_REGEX_INPUT_CHARS = 100_000;
const MAX_MATCH_CAP = 5_000;

export interface RegexMatchEntry {
  index: number;
  end: number;
  text: string;
  groups: Array<string | undefined>;
  namedGroups: Record<string, string | undefined>;
}

export interface RegexTestReport {
  pattern: string;
  flags: string;
  matches: RegexMatchEntry[];
  truncated: boolean;
  backtrackingWarning: boolean;
}

/**
 * Heuristic check for common nested-quantifier patterns prone to catastrophic backtracking.
 */
export function hasBacktrackingRisk(pattern: string): boolean {
  return /\((?:[^()\\]|\\.)*[+*](?:[^()\\]|\\.)*\)[+*{]/.test(pattern);
}

export function runRegexTest(
  pattern: string,
  flags: string,
  input: string
): RegexTestReport {
  if (!pattern) {
    throw new Error(t('err.regexNoPattern'));
  }
  if (input.length > MAX_REGEX_INPUT_CHARS) {
    throw new Error(t('err.regexInputTooLong', { max: MAX_REGEX_INPUT_CHARS }));
  }

  let re: RegExp;
  try {
    re = new RegExp(pattern, flags);
  } catch (err) {
    throw new Error(
      t('err.regexInvalid', { detail: err instanceof Error ? err.message : String(err) })
    );
  }

  const backtrackingWarning = hasBacktrackingRisk(pattern);
  const matches: RegexMatchEntry[] = [];
  let truncated = false;

  if (!re.global && !re.sticky) {
    const m = re.exec(input);
    if (m) {
      matches.push({
        index: m.index,
        end: m.index + m[0].length,
        text: m[0],
        groups: m.slice(1),
        namedGroups: m.groups ? { ...m.groups } : {}
      });
    }
  } else {
    re.lastIndex = 0;
    const isUnicode = re.unicode || (re as unknown as { unicodeSets?: boolean }).unicodeSets === true;
    while (matches.length < MAX_MATCH_CAP) {
      const m = re.exec(input);
      if (!m) break;
      matches.push({
        index: m.index,
        end: m.index + m[0].length,
        text: m[0],
        groups: m.slice(1),
        namedGroups: m.groups ? { ...m.groups } : {}
      });
      if (m[0].length === 0) {
        if (re.lastIndex >= input.length) break;
        const cp = input.codePointAt(re.lastIndex);
        re.lastIndex += isUnicode && cp !== undefined && cp > 0xffff ? 2 : 1;
      }
    }
    if (matches.length >= MAX_MATCH_CAP) {
      truncated = true;
    }
  }

  return {
    pattern,
    flags,
    matches,
    truncated,
    backtrackingWarning
  };
}

function buildHighlightedPreviewHtml(input: string, matches: RegexMatchEntry[]): string {
  const sample = input.slice(0, 6000);
  let cursor = 0;
  const parts: string[] = [];

  for (let i = 0; i < matches.length; i++) {
    const m = matches[i];
    if (m.index >= sample.length) break;
    if (m.index > cursor) {
      parts.push(escapeHtml(sample.slice(cursor, m.index)));
    }
    const sliceEnd = Math.min(m.end, sample.length);
    const label = m.text.length === 0 ? `[#${i + 1} ∅@${m.index}]` : `[#${i + 1}: ${escapeHtml(sample.slice(m.index, sliceEnd))}]`;
    parts.push(`<strong class="studio-badge">${label}</strong>`);
    cursor = Math.max(cursor, sliceEnd);
  }
  if (cursor < sample.length) {
    parts.push(escapeHtml(sample.slice(cursor)));
  }

  return `<div class="studio-preview"><div class="studio-sheet"><div class="studio-block"><p>${parts.join('') || '(empty)'}</p></div></div></div>`;
}

export const regexLabTool: Tool = {
  id: 'regex-lab',
  name: 'Regex Tester',
  accepts: ['.txt', '.md'],
  needs: 0,
  allowEmptyFiles: true,
  allowClear: true,
  desc: 'Test JavaScript regular expressions, flags, and capture groups locally',
  icon: '<path d="M17 3v10M12.67 5.5l8.66 5M12.67 10.5l8.66-5"/><circle cx="7" cy="17" r="3"/>',
  optionFields: [
    {
      type: 'text',
      key: 'pattern',
      label: 'Regular expression pattern',
      defaultValue: '',
      placeholder: '(?<word>[A-Za-z]+)-(\\d+)'
    },
    {
      type: 'text',
      key: 'flags',
      label: 'Flags (e.g. g, i, m, s, u, y)',
      defaultValue: 'g',
      placeholder: 'gm'
    },
    {
      type: 'textarea',
      key: 'textInput',
      label: 'Test text (max 100,000 characters; optional if a file is selected)',
      defaultValue: '',
      placeholder: 'item-42 and item-99'
    }
  ],

  async run(files, options) {
    const pattern = String(options.values.pattern ?? '');
    const flags = String(options.values.flags ?? '').trim();
    const textInput = String(options.values.textInput ?? '');

    let source = '';
    if (files.length > 0) {
      source = await readTextFromFile(files[0], options.onProgress, options.signal);
    } else {
      source = textInput;
    }

    const res = runRegexTest(pattern, flags, source);
    const lines: string[] = [
      t('prev.regexHeader', { count: res.matches.length }),
      `/${res.pattern}/${res.flags}`
    ];

    if (res.backtrackingWarning) {
      lines.push('', t('prev.regexBacktrackWarn'));
    }
    if (res.truncated) {
      lines.push(t('prev.regexTruncated', { cap: MAX_MATCH_CAP }));
    }

    lines.push('');
    if (res.matches.length === 0) {
      lines.push(t('prev.regexNoMatches'));
    } else {
      res.matches.slice(0, 100).forEach((m, idx) => {
        lines.push(`#${idx + 1} [${m.index}..${m.end}] ${JSON.stringify(m.text)}`);
        if (m.groups.length > 0) {
          lines.push(`   groups: ${JSON.stringify(m.groups)}`);
        }
        if (Object.keys(m.namedGroups).length > 0) {
          lines.push(`   named:  ${JSON.stringify(m.namedGroups)}`);
        }
      });
    }

    const jsonSummary = JSON.stringify(
      {
        pattern: res.pattern,
        flags: res.flags,
        count: res.matches.length,
        matches: res.matches
      },
      null,
      2
    );

    return {
      summary: t('sum.regexMatched', { count: res.matches.length }),
      previewText: lines.join('\n'),
      previewHtml: buildHighlightedPreviewHtml(source, res.matches),
      copyableItems: [jsonSummary],
      outputs: [
        {
          name: 'regex-matches.json',
          blob: new Blob([jsonSummary], { type: 'application/json;charset=utf-8' })
        }
      ]
    };
  }
};
