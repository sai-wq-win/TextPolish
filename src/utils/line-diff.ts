export interface DiffLine {
  kind: 'same' | 'add' | 'del';
  text: string;
}

export function computeLineDiff(aLines: string[], bLines: string[]): DiffLine[] {
  let prefix = 0;
  const minLen = Math.min(aLines.length, bLines.length);
  while (prefix < minLen && aLines[prefix] === bLines[prefix]) {
    prefix++;
  }

  let suffix = 0;
  while (
    suffix < minLen - prefix &&
    aLines[aLines.length - 1 - suffix] === bLines[bLines.length - 1 - suffix]
  ) {
    suffix++;
  }

  const aMid = aLines.slice(prefix, aLines.length - suffix);
  const bMid = bLines.slice(prefix, bLines.length - suffix);
  const m = aMid.length;
  const n = bMid.length;

  const midResult: DiffLine[] = [];

  if (m > 0 || n > 0) {
    // Myers O((m + n) * d) diff gives exact LCS diffs for realistic documents in linear space
    // while capping edit depth D so completely unrelated multi-thousand-line files fail fast.
    const MAX_MYERS_D = 800;
    const maxD = Math.min(m + n, MAX_MYERS_D);
    const offset = maxD + 1;
    const v = new Int32Array(2 * offset + 1);
    const trace: Int32Array[] = [];
    let solvedD = -1;

    for (let d = 0; d <= maxD; d++) {
      for (let k = -d; k <= d; k += 2) {
        let x: number;
        if (k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1])) {
          x = v[offset + k + 1];
        } else {
          x = v[offset + k - 1] + 1;
        }
        let y = x - k;
        while (x < m && y < n && aMid[x] === bMid[y]) {
          x++;
          y++;
        }
        v[offset + k] = x;
        if (x >= m && y >= n) {
          solvedD = d;
          break;
        }
      }
      trace.push(v.slice(offset - d, offset + d + 1));
      if (solvedD !== -1) break;
    }

    if (solvedD !== -1) {
      const reversed: DiffLine[] = [];
      let x = m;
      let y = n;
      for (let d = solvedD; d >= 0; d--) {
        const k = x - y;
        if (d === 0) {
          while (x > 0 && y > 0) {
            reversed.push({ kind: 'same', text: aMid[--x] });
            --y;
          }
          break;
        }
        const prev = trace[d - 1];
        const prevOffset = d - 1;
        const prevK =
          k === -d || (k !== d && prev[prevOffset + k - 1] < prev[prevOffset + k + 1])
            ? k + 1
            : k - 1;
        const prevX = prev[prevOffset + prevK];
        const prevY = prevX - prevK;
        while (x > prevX && y > prevY) {
          reversed.push({ kind: 'same', text: aMid[--x] });
          --y;
        }
        if (x > prevX) {
          reversed.push({ kind: 'del', text: aMid[--x] });
        } else if (y > prevY) {
          reversed.push({ kind: 'add', text: bMid[--y] });
        }
      }
      for (let i = reversed.length - 1; i >= 0; i--) {
        midResult.push(reversed[i]);
      }
    } else {
      const bSet = new Set(bMid);
      const aSet = new Set(aMid);
      for (const line of aMid) {
        midResult.push({ kind: bSet.has(line) ? 'same' : 'del', text: line });
      }
      for (const line of bMid) {
        if (!aSet.has(line)) midResult.push({ kind: 'add', text: line });
      }
    }
  }

  return [
    ...aLines.slice(0, prefix).map(text => ({ kind: 'same' as const, text })),
    ...midResult,
    ...aLines.slice(aLines.length - suffix).map(text => ({ kind: 'same' as const, text }))
  ];
}
