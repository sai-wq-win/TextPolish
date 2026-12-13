import { describe, expect, it, vi } from 'vitest';
import {
  hasBacktrackingRisk,
  MAX_REGEX_INPUT_CHARS,
  regexLabTool,
  runRegexInWorker,
  runRegexTest
} from './regex-lab';

const runOpts = (values: Record<string, string | boolean>) => ({
  values,
  onProgress: () => {},
  signal: new AbortController().signal
});

describe('regexLabTool', () => {
  it('finds multiple matches, indices, capture groups, and named capture groups', () => {
    const res = runRegexTest('(?<word>[A-Za-z]+)-(\\d+)', 'g', 'item-42 and box-99');
    expect(res.matches).toHaveLength(2);
    expect(res.matches[0]).toEqual({
      index: 0,
      end: 7,
      text: 'item-42',
      groups: ['item', '42'],
      namedGroups: { word: 'item' }
    });
    expect(res.matches[1].index).toBe(12);
  });

  it('handles flags (i, m, s, u), Unicode, and zero-length matches safely without infinite loops', () => {
    const zeroLen = runRegexTest('a*', 'g', 'aba');
    expect(zeroLen.matches.length).toBeGreaterThan(0);

    const unicodeRes = runRegexTest('\\p{Emoji_Presentation}', 'gu', 'Hi 🌍 and 🚀');
    expect(unicodeRes.matches.map(m => m.text)).toEqual(['🌍', '🚀']);

    const emptyInput = runRegexTest('a*', 'g', '');
    expect(emptyInput.matches).toHaveLength(1);
    expect(emptyInput.matches[0].text).toBe('');
  });

  it('reports compile errors, enforces max input length, and warns on backtracking risk', () => {
    expect(() => runRegexTest('[unclosed', 'g', 'abc')).toThrow(/Invalid regular expression/i);
    expect(() => runRegexTest('', 'g', 'abc')).toThrow();
    expect(() => runRegexTest('a', 'g', 'x'.repeat(MAX_REGEX_INPUT_CHARS + 1))).toThrow();

    expect(hasBacktrackingRisk('(a+)+$')).toBe(true);
    const warnRes = runRegexTest('(a+)+$', '', 'aaaa');
    expect(warnRes.backtrackingWarning).toBe(true);
  });

  it('fails closed on high-risk patterns without Worker, and handles worker success/timeout/abort/cleanup', async () => {
    // Without Worker, high-risk backtracking pattern must fail closed (no sync fallback)
    await expect(runRegexInWorker('(a+)+$', '', 'aaaa')).rejects.toThrow(/Web Worker/i);

    // Worker success + terminate cleanup
    const terminateOk = vi.fn();
    const okWorker = {
      onmessage: null as ((ev: MessageEvent) => void) | null,
      onerror: null as ((ev: Event) => void) | null,
      terminate: terminateOk,
      postMessage(msg: { id: number }) {
        queueMicrotask(() => {
          okWorker.onmessage?.({
            data: {
              id: msg.id,
              ok: true,
              report: {
                pattern: '(a+)+$',
                flags: 'g',
                matches: [{ index: 0, end: 2, text: 'aa', groups: ['aa'], namedGroups: {} }],
                truncated: false,
                backtrackingWarning: true
              }
            }
          } as MessageEvent);
        });
      }
    } as unknown as Worker;
    const okReport = await runRegexInWorker('(a+)+$', 'g', 'aa', {
      workerFactory: () => okWorker
    });
    expect(okReport.matches).toHaveLength(1);
    expect(terminateOk).toHaveBeenCalledTimes(1);

    // Worker timeout + terminate cleanup
    const terminateTimeout = vi.fn();
    await expect(
      runRegexInWorker('a+', 'g', 'aaa', {
        timeoutMs: 25,
        workerFactory: () =>
          ({
            onmessage: null,
            onerror: null,
            terminate: terminateTimeout,
            postMessage() {}
          }) as unknown as Worker
      })
    ).rejects.toThrow(/timed out/i);
    expect(terminateTimeout).toHaveBeenCalledTimes(1);

    // Worker abort/cancellation + terminate cleanup
    const terminateAbort = vi.fn();
    const ac = new AbortController();
    const pending = runRegexInWorker('a+', 'g', 'aaa', {
      signal: ac.signal,
      timeoutMs: 5000,
      workerFactory: () =>
        ({
          onmessage: null,
          onerror: null,
          terminate: terminateAbort,
          postMessage() {}
        }) as unknown as Worker
    });
    ac.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(terminateAbort).toHaveBeenCalledTimes(1);

    // Safe pattern via regexLabTool.run() still succeeds
    const res = await regexLabTool.run([], runOpts({ pattern: 'a+', flags: 'g', textInput: 'aa' }));
    expect(res.previewHtml).toContain('[#1: aa]');
    expect(res.outputs[0].name).toBe('regex-matches.json');
  });
});
