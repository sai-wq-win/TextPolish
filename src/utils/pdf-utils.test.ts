import { describe, expect, it } from 'vitest';
import { FieldValidationError, parsePageRange } from './pdf-utils';

describe('parsePageRange', () => {
  it('parses mixed single pages and ranges into 0-based indices', () => {
    expect(parsePageRange('1-3, 5, 8-9', 10)).toEqual([0, 1, 2, 4, 7, 8]);
  });

  it('returns an empty array when allowEmpty is true', () => {
    expect(parsePageRange('   ', 5, { allowEmpty: true })).toEqual([]);
  });

  it('throws FieldValidationError on empty input by default', () => {
    expect(() => parsePageRange('', 5)).toThrow(FieldValidationError);
  });

  it('throws FieldValidationError when page exceeds total pages', () => {
    expect(() => parsePageRange('1-6', 5)).toThrow(/out of bounds/i);
  });

  it('throws FieldValidationError when range is reversed', () => {
    expect(() => parsePageRange('4-2', 5)).toThrow(/reversed/i);
  });

  it('throws FieldValidationError on non-numeric tokens', () => {
    expect(() => parsePageRange('1, abc', 5)).toThrow(/invalid page number/i);
  });

  it('rejects page zero and decimal page numbers', () => {
    expect(() => parsePageRange('0', 5)).toThrow(/does not exist/i);
    expect(() => parsePageRange('1.5', 5)).toThrow(/invalid page number/i);
  });

  it('preserves the requested order and repeated pages', () => {
    expect(parsePageRange('3, 1-2, 3', 5)).toEqual([2, 0, 1, 2]);
  });
});
