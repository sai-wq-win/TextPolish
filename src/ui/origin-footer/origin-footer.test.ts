import { afterEach, describe, expect, it, vi } from 'vitest';
import { GITHUB_ISSUES_URL } from '../../config/support';
import { base64Tool } from '../../tools/base64-tool';
import { jwtDecodeTool } from '../../tools/jwt-decode';
import { pageRangeFixerTool } from '../../tools/page-range-fixer';
import { regexLabTool } from '../../tools/regex-lab';
import { yamlJsonTool } from '../../tools/yaml-json';
import { createAbortError, FieldValidationError, isExpectedToolError, UserInputError } from '../../utils/pdf-utils';
import { BOT_SESSION_KEY, markBotShownSession, readBotShownSession } from './bot';
import { RATING_SPECS, createFaceController } from './face';
import {
  buildGitHubIssueUrl,
  DRAFT_KEY,
  formatFeedbackPlainText,
  getMeterState,
  MAX_FEEDBACK_LENGTH,
  parseFeedbackDraft,
  WARN_THRESHOLD
} from './review';

describe('Origin review system pure logic', () => {
  it('maps every rating 0..5 to exact mood, mouth path, and unit-qualified brow transforms', () => {
    expect(RATING_SPECS).toHaveLength(6);
    expect(RATING_SPECS.map(s => s.mood)).toEqual(['neutral', 'low', 'mid', 'mid', 'high', 'love']);
    expect(RATING_SPECS[0].mouth).toBe('M23 41.5 Q32 41.5 41 41.5');
    expect(RATING_SPECS[1].mouth).toBe('M23 45.5 Q32 34.5 41 45.5');
    expect(RATING_SPECS[2].mouth).toBe('M24 44 Q32 39 40 44');
    expect(RATING_SPECS[3].mouth).toBe('M23 41.5 Q32 44.5 41 41.5');
    expect(RATING_SPECS[4].mouth).toBe('M22 39.5 Q32 50 42 39.5');
    expect(RATING_SPECS[5].mouth).toBe('M21 38 Q32 54.5 43 38');

    // Every translate/rotate must include explicit CSS units (px / deg)
    expect(RATING_SPECS[1].browL).toBe('translateY(-1px) rotate(-14deg)');
    expect(RATING_SPECS[1].browR).toBe('translateY(-1px) rotate(14deg)');
    expect(RATING_SPECS[2].browL).toBe('translateY(0px) rotate(-7deg)');
    expect(RATING_SPECS[2].browR).toBe('translateY(0px) rotate(7deg)');
    expect(RATING_SPECS[4].browL).toBe('translateY(-1.2px)');
    expect(RATING_SPECS[5].browL).toBe('translateY(-2px) rotate(-4deg)');
    expect(RATING_SPECS[5].browR).toBe('translateY(-2px) rotate(4deg)');

    for (const spec of RATING_SPECS) {
      for (const transform of [spec.browL, spec.browR]) {
        expect(transform).not.toMatch(/rotate\(-?\d+(?:\.\d+)?\)/);
        expect(transform).not.toMatch(/translate\(-?\d+(?:\.\d+)?,\s*-?\d+(?:\.\d+)?\)/);
      }
    }
  });

  it('uses the dedicated origin-feedback-draft storage key', () => {
    expect(DRAFT_KEY).toBe('origin-feedback-draft');
  });

  it('safely restores valid drafts and rejects corrupt JSON or invalid fields', () => {
    expect(parseFeedbackDraft(null)).toBeNull();
    expect(parseFeedbackDraft('')).toBeNull();
    expect(parseFeedbackDraft('{not json')).toBeNull();
    expect(parseFeedbackDraft('42')).toBeNull();
    expect(parseFeedbackDraft('"hello"')).toBeNull();

    expect(
      parseFeedbackDraft(JSON.stringify({ text: 'Great tool', rating: 5, topic: 'praise' }))
    ).toEqual({ text: 'Great tool', rating: 5, topic: 'praise' });

    const longText = 'x'.repeat(MAX_FEEDBACK_LENGTH + 250);
    expect(
      parseFeedbackDraft(JSON.stringify({ text: longText, rating: 9, topic: 'unknown' }))
    ).toEqual({ text: 'x'.repeat(MAX_FEEDBACK_LENGTH), rating: 0, topic: '' });

    expect(parseFeedbackDraft(JSON.stringify({ text: 123, rating: -1, topic: 'bug' }))).toEqual({
      text: '',
      rating: 0,
      topic: 'bug'
    });

    expect(parseFeedbackDraft(JSON.stringify({ text: 'ok', rating: 3.5, topic: 'rough' }))).toEqual({
      text: 'ok',
      rating: 0,
      topic: 'rough'
    });
  });

  it('computes character meter warning threshold at 850 / 1000', () => {
    expect(WARN_THRESHOLD).toBe(850);
    expect(MAX_FEEDBACK_LENGTH).toBe(1000);
    expect(getMeterState(0)).toEqual({ count: 0, near: false, dashOffset: '43.98' });
    expect(getMeterState(849).near).toBe(false);
    expect(getMeterState(850).near).toBe(true);
    expect(getMeterState(1000)).toEqual({ count: 1000, near: true, dashOffset: '0.00' });
    expect(getMeterState(1500)).toEqual({ count: 1000, near: true, dashOffset: '0.00' });
    expect(getMeterState(-5)).toEqual({ count: 0, near: false, dashOffset: '43.98' });
  });

  it('formats plain-text feedback payload without inventing missing fields', () => {
    expect(formatFeedbackPlainText({ rating: null, topic: '', message: 'Hello world' })).toBe(
      'type: general\nmessage: Hello world'
    );
    expect(
      formatFeedbackPlainText({
        rating: 4,
        topic: 'praise',
        message: 'Smooth PDF export',
        theme: 'dark',
        language: 'ja'
      })
    ).toBe('rating: 4/5\ntype: praise\nmessage: Smooth PDF export\ntheme: dark\nlanguage: ja');
  });

  it('builds properly URL-encoded GitHub issue links pointing to GITHUB_ISSUES_URL/new', () => {
    const url = buildGitHubIssueUrl(GITHUB_ISSUES_URL, {
      rating: 1,
      topic: 'bug',
      message: 'Failed on a&b=1 "quoted" line\nnext'
    });
    expect(url.startsWith(`${GITHUB_ISSUES_URL}/new?`)).toBe(true);
    const parsed = new URL(url);
    expect(parsed.searchParams.get('title')).toBe('[Origin] Bug report');
    expect(parsed.searchParams.get('body')).toBe(
      'rating: 1/5\ntype: bug\nmessage: Failed on a&b=1 "quoted" line\nnext'
    );

    const suggestUrl = new URL(
      buildGitHubIssueUrl(GITHUB_ISSUES_URL, { rating: null, topic: 'missing', message: 'Diff PDF' })
    );
    expect(suggestUrl.searchParams.get('title')).toBe('[Origin] Tool suggestion');
  });
  it('classifies validation, abort, and explicit UserInputError separately from unexpected runtime errors', async () => {
    expect(isExpectedToolError(new FieldValidationError('limit', 'Invalid limit'))).toBe(true);
    expect(isExpectedToolError(new UserInputError('Invalid JSON syntax'))).toBe(true);
    expect(isExpectedToolError(createAbortError())).toBe(true);

    // Real production tool expected input errors -> must be suppressed
    await expect(
      yamlJsonTool.run([], { values: { mode: 'yaml-to-json', textInput: 'foo: &anchor bar' } })
    ).rejects.toSatisfy((err: unknown) => isExpectedToolError(err));

    await expect(
      base64Tool.run([], { values: { mode: 'decode', textInput: '!!!not-base64!!!' } })
    ).rejects.toSatisfy((err: unknown) => isExpectedToolError(err));

    await expect(
      jwtDecodeTool.run([], { values: { textInput: 'only.two' } })
    ).rejects.toSatisfy((err: unknown) => isExpectedToolError(err));

    // Real production tool cancellation -> AbortError must be suppressed
    const ac = new AbortController();
    ac.abort();
    await expect(
      pageRangeFixerTool.run([], { values: { textInput: '@article{a, pages={1-2}}' }, signal: ac.signal })
    ).rejects.toSatisfy((err: unknown) => isExpectedToolError(err));

    // Genuine unexpected runtime failures (incl. missing Worker runtime error) -> must NOT be suppressed
    expect(isExpectedToolError(new Error('Unexpected worker crash'))).toBe(false);
    expect(isExpectedToolError(new TypeError('Cannot read properties of undefined'))).toBe(false);
    expect(isExpectedToolError('string failure')).toBe(false);
    expect(isExpectedToolError(null)).toBe(false);

    await expect(
      regexLabTool.run([], { values: { pattern: 'abc', flags: 'g', textInput: 'abc' } })
    ).rejects.toSatisfy((err: unknown) => err instanceof Error && !isExpectedToolError(err));
  });

  it('persists companion-bot shown flag in sessionStorage without sensitive data and handles blocked storage', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('sessionStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      }
    });

    expect(BOT_SESSION_KEY).toBe('origin-bot-shown');
    expect(readBotShownSession()).toBe(false);
    markBotShownSession();
    expect(store.size).toBe(1);
    expect(store.get(BOT_SESSION_KEY)).toBe('1');
    expect(readBotShownSession()).toBe(true);

    // Blocked / throwing sessionStorage must never throw
    vi.stubGlobal('sessionStorage', {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('SecurityError');
      }
    });
    expect(() => markBotShownSession()).not.toThrow();
    expect(readBotShownSession()).toBe(false);

    vi.unstubAllGlobals();
  });
});

describe('Face controller blink timer & cleanup', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('starts blink interval only when active & visible, and clears it on close and destroy', () => {
    vi.useFakeTimers();

    const makeClassList = () => {
      const set = new Set<string>();
      return {
        add: (c: string) => set.add(c),
        remove: (c: string) => set.delete(c),
        toggle: (c: string, force?: boolean) => {
          const on = force === undefined ? !set.has(c) : force;
          if (on) set.add(c);
          else set.delete(c);
          return on;
        },
        contains: (c: string) => set.has(c)
      };
    };

    const makeEl = () => ({
      style: { transform: '' },
      classList: makeClassList(),
      attrs: new Map<string, string>([['d', RATING_SPECS[0].mouth]]),
      getAttribute(k: string) {
        return this.attrs.get(k) ?? null;
      },
      setAttribute(k: string, v: string) {
        this.attrs.set(k, v);
      },
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 64, height: 64 }),
      getClientRects: () => [{ width: 64, height: 64 }]
    });

    const parts: Record<string, ReturnType<typeof makeEl>> = {
      '#fxFace': makeEl(),
      '#fxBrowL': makeEl(),
      '#fxBrowR': makeEl(),
      '#fxEyes': makeEl(),
      '#fxMouth': makeEl()
    };

    const docListeners = new Map<string, Set<EventListener>>();
    const mockDoc = {
      hidden: false,
      addEventListener: (name: string, fn: EventListener) => {
        if (!docListeners.has(name)) docListeners.set(name, new Set());
        docListeners.get(name)!.add(fn);
      },
      removeEventListener: (name: string, fn: EventListener) => {
        docListeners.get(name)?.delete(fn);
      }
    };

    const mockWin = {
      setInterval: globalThis.setInterval.bind(globalThis),
      clearInterval: globalThis.clearInterval.bind(globalThis),
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
      requestAnimationFrame: () => 0,
      cancelAnimationFrame: () => {},
      matchMedia: () => ({ matches: false })
    };

    vi.stubGlobal('document', mockDoc);
    vi.stubGlobal('window', mockWin);

    const wrap = {
      ...makeEl(),
      innerHTML: '',
      querySelector: (sel: string) => parts[sel] ?? null
    } as unknown as HTMLElement;

    const face = createFaceController(wrap);
    expect(face.isBlinkTimerRunning()).toBe(false);

    face.setActive(true);
    expect(face.isBlinkTimerRunning()).toBe(true);

    // Tab goes hidden -> stops immediately
    mockDoc.hidden = true;
    for (const fn of docListeners.get('visibilitychange') ?? []) fn({} as Event);
    expect(face.isBlinkTimerRunning()).toBe(false);

    // Tab returns visible while still active -> restarts
    mockDoc.hidden = false;
    for (const fn of docListeners.get('visibilitychange') ?? []) fn({} as Event);
    expect(face.isBlinkTimerRunning()).toBe(true);

    // Closing review card stops blink timer
    face.setActive(false);
    expect(face.isBlinkTimerRunning()).toBe(false);

    // Re-open then destroy cleans up listeners and timers
    face.setActive(true);
    expect(face.isBlinkTimerRunning()).toBe(true);
    face.destroy();
    expect(face.isBlinkTimerRunning()).toBe(false);
    expect(docListeners.get('pointermove')?.size ?? 0).toBe(0);
    expect(docListeners.get('pointerleave')?.size ?? 0).toBe(0);
    expect(docListeners.get('visibilitychange')?.size ?? 0).toBe(0);
  });
});
