import { describe, expect, it } from 'vitest';
import { DICTIONARIES, SUPPORTED_LOCALES } from '../i18n';
import { TOOL_CATEGORIES, TOOL_FORMATS_BY_ID, getCategoryForToolId } from './categories';
import { TOOL_METADATA, WORKSPACES, normalizeAudienceId, type ToolAudience } from './metadata';
import { TOOLS } from './registry';
import { ORIGIN_CATALOGUE } from '../ui/origin-dashboard';

describe('Origin unified 6-workspace taxonomy & discovery', () => {
  const EXPECTED_AUDIENCES: ToolAudience[] = [
    'writers',
    'researchers',
    'students',
    'professionals',
    'analysts',
    'business'
  ];

  it('maps every workspace card cleanly to multiple tools and resolves legacy aliases', () => {
    expect(WORKSPACES.map(w => w.id)).toEqual(EXPECTED_AUDIENCES);
    expect(normalizeAudienceId('academic')).toBe('students');
    expect(normalizeAudienceId('scholars')).toBe('students');
    expect(normalizeAudienceId('career')).toBe('professionals');
    for (const aud of EXPECTED_AUDIENCES) {
      const matching = TOOL_METADATA.filter(meta => meta.audiences.includes(aud));
      expect(matching.length, `Workspace "${aud}" should map at least 4 tools`).toBeGreaterThanOrEqual(4);
    }
  });

  it('preserves all 5 original category IDs and defines the 4 new taxonomy categories cleanly', () => {
    const ids = TOOL_CATEGORIES.map(c => c.id);
    expect(ids).toEqual([
      'writing',
      'research-citations',
      'documents-pdfs',
      'academic-submission',
      'utilities',
      'career-applications',
      'academic-formatting',
      'templates-blueprints',
      'latex-manuscript'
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

  it('registers every implemented tool in Origin ORIGIN_CATALOGUE without duplicates', () => {
    const originRealIds = ORIGIN_CATALOGUE.filter(e => e.kind === 'tool').map(e => e.toolId);
    expect(new Set(originRealIds).size).toBe(originRealIds.length);
    for (const tool of TOOLS) {
      expect(originRealIds, `Missing ${tool.id} from ORIGIN_CATALOGUE`).toContain(tool.id);
    }
  });
});

