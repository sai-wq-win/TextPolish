export const MAX_REGEX_INPUT_CHARS = 100_000;
export const MAX_REGEX_MATCH_CAP = 5_000;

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

/**
 * Execute a JavaScript RegExp against bounded input with zero-length match advancement.
 */
export function executeRegexMatches(
  pattern: string,
  flags: string,
  input: string
): RegexTestReport {
  const re = new RegExp(pattern, flags);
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
    while (matches.length < MAX_REGEX_MATCH_CAP) {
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
    if (matches.length >= MAX_REGEX_MATCH_CAP) {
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
