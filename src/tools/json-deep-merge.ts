import { t } from '../i18n';
import { throwIfAborted } from '../utils/pdf-utils';
import type { Tool } from './types';

const MAX_DEPTH = 100;

/** Keys that could be used for prototype pollution. */
const PROTOTYPE_POLLUTION_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/** Create a safe, prototype-less object. */
function safeObject(): Record<string, unknown> {
  return Object.create(null);
}

/** Deep equality check for unique array deduplication. */
function deepEqual(a: unknown, b: unknown, depth = 0): boolean {
  if (depth > MAX_DEPTH) return true; // bail out on pathological nesting
  if (a === b) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    const arrA = a as unknown[];
    const arrB = b as unknown[];
    if (arrA.length !== arrB.length) return false;
    for (let i = 0; i < arrA.length; i++) {
      if (!deepEqual(arrA[i], arrB[i], depth + 1)) return false;
    }
    return true;
  }
  const ka = Object.keys(a as Record<string, unknown>);
  const kb = Object.keys(b as Record<string, unknown>);
  if (ka.length !== kb.length) return false;
  for (const k of ka) {
    if (!kb.includes(k)) return false;
    if (!deepEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], depth + 1)) return false;
  }
  return true;
}

/** Merge source into target, mutating target. Honours AbortSignal. */
function deepMergeInto(
  target: Record<string, unknown>,
  source: unknown,
  opts: {
    arrayStrategy: 'replace' | 'concat' | 'unique';
    conflictPriority: 'right-wins' | 'left-wins';
    depth: number;
    signal?: AbortSignal;
  }
): void {
  if (opts.depth > MAX_DEPTH) {
    throw new Error(`Maximum merge depth (${MAX_DEPTH}) exceeded.`);
  }
  throwIfAborted(opts.signal);

  if (source === null || typeof source !== 'object') {
    // Primitive source: right-wins replaces; left-wins keeps target
    if (opts.conflictPriority === 'right-wins') {
      // Can't replace a record with a primitive meaningfully; leave target
    }
    return;
  }

  const src = source as Record<string, unknown>;
  for (const key of Object.keys(src)) {
    throwIfAborted(opts.signal);
    if (PROTOTYPE_POLLUTION_KEYS.has(key)) {
      // Block prototype pollution keys entirely
      continue;
    }
    const srcVal = src[key];
    const targetHas = Object.prototype.hasOwnProperty.call(target, key);
    const tgtVal = targetHas ? target[key] : undefined;

    if (targetHas && tgtVal !== undefined && typeof tgtVal === 'object' && !Array.isArray(tgtVal) &&
        typeof srcVal === 'object' && !Array.isArray(srcVal) && srcVal !== null) {
      // Both are plain objects — recurse
      deepMergeInto(tgtVal as Record<string, unknown>, srcVal, {
        ...opts,
        depth: opts.depth + 1
      });
    } else if (targetHas && Array.isArray(tgtVal) && Array.isArray(srcVal)) {
      // Both are arrays — apply strategy
      if (opts.arrayStrategy === 'replace') {
        target[key] = [...(srcVal as unknown[])];
      } else if (opts.arrayStrategy === 'concat') {
        target[key] = [...(tgtVal as unknown[]), ...(srcVal as unknown[])];
      } else {
        // unique: concat then deduplicate by deep equality
        const combined = [...(tgtVal as unknown[]), ...(srcVal as unknown[])];
        const unique: unknown[] = [];
        for (const v of combined) {
          if (!unique.some(u => deepEqual(u, v))) unique.push(v);
        }
        target[key] = unique;
      }
    } else {
      // Scalar or type mismatch — apply conflict priority
      if (opts.conflictPriority === 'right-wins' || !targetHas) {
        target[key] = srcVal;
      }
      // left-wins: keep existing target value
    }
  }
}

/**
 * Deep-merge two JSON documents into one.
 * Prototype pollution keys (__proto__, constructor, prototype) are stripped.
 * Depth guard prevents stack overflow on pathological nesting.
 */
export function deepMergeJson(
  left: string,
  right: string,
  opts: {
    arrayStrategy: 'replace' | 'concat' | 'unique';
    conflictPriority: 'right-wins' | 'left-wins';
    sortKeys: boolean;
    indent: number;
  }
): {
  ok: true; merged: string; keyCount: number;
} | { ok: false; error: string } {
  throwIfAborted(undefined);
  let leftVal: unknown;
  let rightVal: unknown;
  try {
    leftVal = JSON.parse(left);
  } catch (err) {
    return { ok: false, error: `Left input is invalid JSON: ${err instanceof Error ? err.message : String(err)}` };
  }
  try {
    rightVal = JSON.parse(right);
  } catch (err) {
    return { ok: false, error: `Right input is invalid JSON: ${err instanceof Error ? err.message : String(err)}` };
  }

  // Both must be objects to merge meaningfully
  if (leftVal === null || typeof leftVal !== 'object' || Array.isArray(leftVal)) {
    return { ok: false, error: 'Left input must be a JSON object.' };
  }
  if (rightVal === null || typeof rightVal !== 'object' || Array.isArray(rightVal)) {
    return { ok: false, error: 'Right input must be a JSON object.' };
  }

  const result = safeObject();
  const leftObj = leftVal as Record<string, unknown>;
  const rightObj = rightVal as Record<string, unknown>;

  // Seed with left (stripping pollution keys)
  for (const key of Object.keys(leftObj)) {
    if (PROTOTYPE_POLLUTION_KEYS.has(key)) continue;
    result[key] = leftObj[key];
  }

  // Merge right into result
  try {
    deepMergeInto(result, rightObj, {
      arrayStrategy: opts.arrayStrategy,
      conflictPriority: opts.conflictPriority,
      depth: 0
    });
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Merge failed.' };
  }
  throwIfAborted(undefined);

  // Optional key sort (recursive)
  let finalObj: Record<string, unknown> = result;
  if (opts.sortKeys) {
    finalObj = sortKeysRecursive(result);
  }

  const merged = JSON.stringify(finalObj, null, opts.indent);
  const keyCount = Object.keys(finalObj).length;
  return { ok: true, merged, keyCount };
}

/** Recursively sort object keys (safe, prototype-less). */
function sortKeysRecursive(obj: Record<string, unknown>): Record<string, unknown> {
  const sorted = safeObject();
  const keys = Object.keys(obj).sort();
  for (const k of keys) {
    const v = obj[k];
    if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
      sorted[k] = sortKeysRecursive(v as Record<string, unknown>);
    } else if (Array.isArray(v)) {
      sorted[k] = v.map(item =>
        item !== null && typeof item === 'object' && !Array.isArray(item)
          ? sortKeysRecursive(item as Record<string, unknown>)
          : item
      );
    } else {
      sorted[k] = v;
    }
  }
  return sorted;
}

export const jsonDeepMergeTool: Tool = {
  id: 'json-deep-merge',
  name: 'JSON Deep Merge',
  accepts: ['.json', '.txt'],
  needs: 2,
  maxFiles: 2,
  allowEmptyFiles: false,
  allowClear: true,
  desc: 'Deep-merge two JSON documents with array strategies, conflict priority, key sorting, and prototype-pollution defense.',
  icon: '<path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M12 7v10M7 12l5-3 5 3"/>',

  optionFields: [
    {
      type: 'select',
      key: 'arrayStrategy',
      label: 'Array merge strategy',
      defaultValue: 'replace',
      choices: [
        { value: 'replace', label: 'Replace (right array wins)' },
        { value: 'concat', label: 'Concatenate' },
        { value: 'unique', label: 'Concatenate unique (dedupe)' }
      ]
    },
    {
      type: 'select',
      key: 'conflictPriority',
      label: 'Conflict priority',
      defaultValue: 'right-wins',
      choices: [
        { value: 'right-wins', label: 'Right document wins' },
        { value: 'left-wins', label: 'Left document wins' }
      ]
    },
    {
      type: 'checkbox',
      key: 'sortKeys',
      label: 'Sort keys alphabetically',
      defaultValue: false
    },
    {
      type: 'number',
      key: 'indent',
      label: 'Indentation (spaces)',
      defaultValue: '2',
      placeholder: 'e.g. 2',
      min: 0
    }
  ],

  async run(files, options) {
    throwIfAborted(options.signal);
    if (files.length !== 2) {
      return {
        summary: t('tool.json-deep-merge.name'),
        previewText: t('empty.jsonDeepMerge'),
        copyableItems: [],
        outputs: []
      };
    }
    const leftFile = files[0];
    const rightFile = files[1];

    const leftBuffer = await leftFile.arrayBuffer();
    throwIfAborted(options.signal);
    const rightBuffer = await rightFile.arrayBuffer();
    throwIfAborted(options.signal);

    const left = new TextDecoder().decode(leftBuffer);
    const right = new TextDecoder().decode(rightBuffer);

    const arrayStrategy = (String(options.values.arrayStrategy ?? 'replace') as 'replace' | 'concat' | 'unique') || 'replace';
    const conflictPriority = (String(options.values.conflictPriority ?? 'right-wins') as 'right-wins' | 'left-wins') || 'right-wins';
    const sortKeys = options.values.sortKeys === true;
    const indentRaw = Number(String(options.values.indent ?? '2'));
    const indent = Number.isFinite(indentRaw) ? indentRaw : 2;

    const result = deepMergeJson(left, right, { arrayStrategy, conflictPriority, sortKeys, indent });
    if (!result.ok) {
      return {
        summary: 'JSON deep merge failed',
        previewText: result.error,
        copyableItems: [],
        outputs: []
      };
    }
    throwIfAborted(options.signal);

    const preview = result.merged.length > 4000 ? `${result.merged.slice(0, 4000)}\n…` : result.merged;
    return {
      summary: `Merged JSON objects (${result.keyCount} key(s))`,
      previewText: preview,
      copyableItems: [result.merged],
      outputs: [
        {
          name: 'merged.json',
          blob: new Blob([result.merged], { type: 'application/json;charset=utf-8' })
        }
      ]
    };
  }
};
