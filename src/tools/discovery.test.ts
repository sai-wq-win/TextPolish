import { describe, expect, it } from 'vitest';
import { DICTIONARIES, SUPPORTED_LOCALES } from '../i18n';
import { TOOL_CATEGORIES, TOOL_FORMATS_BY_ID, getCategoryForToolId } from './categories';
import { TOOL_METADATA, type ToolAudience } from './metadata';
import { TOOLS } from './registry';

describe('TextPolish 1.1 unified taxonomy & audience discovery', () => {
  const EXPECTED_AUDIENCES: ToolAudience[] = [
    'academic',
    'researchers',
    'scholars',
    'writers',
    'career',
    'analysts',
    'business'
  ];

  it('maps every supported audience to multiple relevant tools', () => {
    for (const aud of EXPECTED_AUDIENCES) {
      const matching = TOOL_METADATA.filter(meta => meta.audiences.includes(aud));
      expect(matching.length, `Audience "${aud}" should map at least 4 tools`).toBeGreaterThanOrEqual(4);
    }
  });

  it('preserves all 5 original category IDs and defines the 3 new 1.1 taxonomy categories cleanly', () => {
    const ids = TOOL_CATEGORIES.map(c => c.id);
    expect(ids).toEqual([
      'writing',
      'research-citations',
      'documents-pdfs',
      'academic-submission',
      'utilities',
      'career-applications',
      'academic-formatting',
      'templates-blueprints'
    ]);

    for (const locale of SUPPORTED_LOCALES) {
      const dict = DICTIONARIES[locale.code];
      for (const cat of TOOL_CATEGORIES) {
        expect(dict[cat.labelKey]).toBeTruthy();
        expect(dict[cat.descKey]).toBeTruthy();
      }
      for (const aud of EXPECTED_AUDIENCES) {
        expect(dict[`audience.${aud}` as keyof typeof dict]).toBeTruthy();
        expect(dict[`audience.${aud}.desc` as keyof typeof dict]).toBeTruthy();
      }
    }
  });

  it('keeps registry, metadata, format badges, and categories synchronized', () => {
    expect(TOOL_METADATA.length).toBe(TOOLS.length);
    for (const tool of TOOLS) {
      const meta = TOOL_METADATA.find(m => m.id === tool.id);
      expect(meta, `Missing metadata for ${tool.id}`).toBeDefined();
      expect(TOOL_FORMATS_BY_ID[tool.id]?.length).toBeGreaterThan(0);
      expect(getCategoryForToolId(tool.id).toolIds).toContain(tool.id);
    }
  });
});
