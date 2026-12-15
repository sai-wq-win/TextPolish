import { describe, expect, it, vi } from 'vitest';
import {
  generateUuidBatch,
  generateUuidV4,
  generateUuidV4Fallback,
  MAX_UUID_COUNT,
  MIN_UUID_COUNT,
  uuidGenTool
} from './uuid-gen';

const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('uuid-gen (UUID Generator)', () => {
  it('generates valid RFC 4122 v4 UUIDs with correct version and variant bits', () => {
    const mathRandomSpy = vi.spyOn(Math, 'random');
    for (let i = 0; i < 20; i++) {
      expect(generateUuidV4()).toMatch(UUID_V4_RE);
      expect(generateUuidV4Fallback()).toMatch(UUID_V4_RE);
    }
    expect(mathRandomSpy).not.toHaveBeenCalled();
    mathRandomSpy.mockRestore();
  });

  it('supports uppercase, compact (no hyphens), and batch generation without duplicates', () => {
    const batch = generateUuidBatch({ count: 100, uppercase: false, hyphens: true });
    expect(batch).toHaveLength(100);
    expect(new Set(batch).size).toBe(100);

    const compactUpper = generateUuidBatch({ count: 5, uppercase: true, hyphens: false });
    compactUpper.forEach(id => {
      expect(id).toMatch(/^[0-9A-F]{12}4[0-9A-F]{3}[89AB][0-9A-F]{15}$/);
    });
  });

  it('rejects out-of-range batch counts and runs via tool contract', async () => {
    expect(() => generateUuidBatch({ count: MIN_UUID_COUNT - 1, uppercase: false, hyphens: true })).toThrow();
    expect(() => generateUuidBatch({ count: MAX_UUID_COUNT + 1, uppercase: false, hyphens: true })).toThrow();
    expect(() => generateUuidBatch({ count: 1.5, uppercase: false, hyphens: true })).toThrow();

    const result = await uuidGenTool.run([], {
      values: { count: '4', uppercase: false, hyphens: true }
    });
    expect(result.copyableItems).toHaveLength(4);
    expect(result.outputs[0].name).toBe('uuids.txt');
    expect(result.previewText).toContain('statistically');
  });
});

