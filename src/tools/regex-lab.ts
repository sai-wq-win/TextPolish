import { t } from '../i18n';
import { escapeHtml, readTextFromFile } from '../utils/format';
import { createAbortError, throwIfAborted } from '../utils/pdf-utils';
import {
  executeRegexMatches,
  hasBacktrackingRisk,
  MAX_REGEX_INPUT_CHARS,
  MAX_REGEX_MATCH_CAP,
  type RegexMatchEntry,
  type RegexTestReport
} from '../utils/regex-exec';
import type { RegexWorkerResponse } from '../workers/regex.worker';
import type { Tool } from './types';

export {
  hasBacktrackingRisk,
  MAX_REGEX_INPUT_CHARS,
  MAX_REGEX_MATCH_CAP,
  type RegexMatchEntry,
  type RegexTestReport
};

export const REGEX_WORKER_TIMEOUT_MS = 2_000;

export interface RegexWorkerOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  workerFactory?: () => Worker | null;
}

let nextRegexJobId = 1;

function createRegexWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  try {
    return new Worker(new URL('../workers/regex.worker.ts', import.meta.url), {
      type: 'module'
    });
  } catch {
    return null;
  }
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

  try {
    new RegExp(pattern, flags);
  } catch (err) {
    throw new Error(
      t('err.regexInvalid', { detail: err instanceof Error ? err.message : String(err) })
    );
  }

  return executeRegexMatches(pattern, flags, input);
}

/**
 * Evaluate a user-supplied regular expression inside an isolated, terminable Web Worker
 * with a bounded execution deadline. Fails closed on high-risk patterns if Workers are unavailable.
 */
export async function runRegexInWorker(
  pattern: string,
  flags: string,
  input: string,
  opts: RegexWorkerOptions = {}
): Promise<RegexTestReport> {
  throwIfAborted(opts.signal);

  if (!pattern) {
    throw new Error(t('err.regexNoPattern'));
  }
  if (input.length > MAX_REGEX_INPUT_CHARS) {
    throw new Error(t('err.regexInputTooLong', { max: MAX_REGEX_INPUT_CHARS }));
  }

  try {
    new RegExp(pattern, flags);
  } catch (err) {
    throw new Error(
      t('err.regexInvalid', { detail: err instanceof Error ? err.message : String(err) })
    );
  }

  const worker = opts.workerFactory ? opts.workerFactory() : createRegexWorker();
  if (!worker) {
    if (hasBacktrackingRisk(pattern)) {
      throw new Error(t('err.regexWorkerRequired'));
    }
    return executeRegexMatches(pattern, flags, input);
  }

  const timeoutMs = opts.timeoutMs ?? REGEX_WORKER_TIMEOUT_MS;
  const id = nextRegexJobId++;

  return new Promise<RegexTestReport>((resolve, reject) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const cleanup = () => {
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }
      opts.signal?.removeEventListener('abort', onAbort);
      worker.onmessage = null;
      worker.onerror = null;
      worker.terminate();
    };

    const finish = (cb: () => void) => {
      if (settled) return;
      settled = true;
      cleanup();
      cb();
    };

    const onAbort = () => {
      finish(() => reject(createAbortError()));
    };

    timer = setTimeout(() => {
      finish(() => reject(new Error(t('err.regexTimeout', { ms: timeoutMs }))));
    }, timeoutMs);

    worker.onmessage = (event: MessageEvent<RegexWorkerResponse>) => {
      const data = event.data;
      if (!data || data.id !== id) return;
      finish(() => {
        if (data.ok) {
          resolve(data.report);
        } else if (data.isCompileError) {
          reject(new Error(t('err.regexInvalid', { detail: data.error })));
        } else {
          reject(new Error(data.error));
        }
      });
    };

    worker.onerror = () => {
      finish(() => reject(new Error(t('err.regexWorkerFailed'))));
    };

    opts.signal?.addEventListener('abort', onAbort, { once: true });
    if (opts.signal?.aborted) {
      onAbort();
      return;
    }

    try {
      worker.postMessage({ id, pattern, flags, input });
    } catch (err) {
      finish(() => reject(err instanceof Error ? err : new Error(String(err))));
    }
  });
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

    const res = await runRegexInWorker(pattern, flags, source, { signal: options.signal });
    const lines: string[] = [
      t('prev.regexHeader', { count: res.matches.length }),
      `/${res.pattern}/${res.flags}`
    ];

    if (res.backtrackingWarning) {
      lines.push('', t('prev.regexBacktrackWarn'));
    }
    if (res.truncated) {
      lines.push(t('prev.regexTruncated', { cap: MAX_REGEX_MATCH_CAP }));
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
