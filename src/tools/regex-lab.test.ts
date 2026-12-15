import { describe, expect, it, vi } from 'vitest';
import * as regexExec from '../utils/regex-exec';
import {
  hasBacktrackingRisk,
  MAX_REGEX_INPUT_CHARS,
  regexLabTool,
  runRegexInWorker
} from './regex-lab';

const runOpts = (values: Record<string, string | boolean>) => ({
  values,
  onProgress: () => {},
  signal: new AbortController().signal
});

describe('regexLabTool', () => {
  it('executes controlled matching with indices, capture groups, named groups, Unicode, and zero-length safety', () => {
    const res = regexExec.executeRegexMatches('(?<word>[A-Za-z]+)-(\\d+)', 'g', 'item-42 and box-99');
    expect(res.matches).toHaveLength(2);
    expect(res.matches[0]).toEqual({
      index: 0,
      end: 7,
      text: 'item-42',
      groups: ['item', '42'],
      namedGroups: { word: 'item' }
    });
    expect(res.matches[1].index).toBe(12);

    const zeroLen = regexExec.executeRegexMatches('a*', 'g', 'aba');
    expect(zeroLen.matches.length).toBeGreaterThan(0);

    const unicodeRes = regexExec.executeRegexMatches('\\p{Emoji_Presentation}', 'gu', 'Hi 🌍 and 🚀');
    expect(unicodeRes.matches.map(m => m.text)).toEqual(['🌍', '🚀']);

    const emptyInput = regexExec.executeRegexMatches('a*', 'g', '');
    expect(emptyInput.matches).toHaveLength(1);
    expect(emptyInput.matches[0].text).toBe('');
  });

  it('rejects every pattern without synchronous fallback when Worker is unavailable or construction fails', async () => {
    const syncSpy = vi.spyOn(regexExec, 'executeRegexMatches');

    // Even simple safe patterns must fail closed when Worker is unavailable
    await expect(runRegexInWorker('a+', 'g', 'aaa')).rejects.toThrow(/Web Worker/i);
    await expect(runRegexInWorker('(a+)+$', '', 'aaaa')).rejects.toThrow(/Web Worker/i);

    // Worker construction returning null or throwing must also reject without sync fallback
    await expect(
      runRegexInWorker('hello', 'g', 'hello world', { workerFactory: () => null })
    ).rejects.toThrow(/Web Worker/i);
    await expect(
      regexLabTool.run([], runOpts({ pattern: 'hello', flags: 'g', textInput: 'hello world' }))
    ).rejects.toThrow(/Web Worker/i);

    expect(syncSpy).not.toHaveBeenCalled();
    syncSpy.mockRestore();
  });

  it('validates invalid patterns and max input length before spawning a Worker', async () => {
    const factory = vi.fn(() => null);
    await expect(runRegexInWorker('[unclosed', 'g', 'abc', { workerFactory: factory })).rejects.toThrow(
      /Invalid regular expression/i
    );
    await expect(runRegexInWorker('', 'g', 'abc', { workerFactory: factory })).rejects.toThrow();
    await expect(
      runRegexInWorker('a', 'g', 'x'.repeat(MAX_REGEX_INPUT_CHARS + 1), { workerFactory: factory })
    ).rejects.toThrow();
    expect(factory).not.toHaveBeenCalled();
    expect(hasBacktrackingRisk('(a+)+$')).toBe(true);
  });

  it('handles worker success, timeout, abort/cancellation, and terminate() cleanup', async () => {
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
  });
});

