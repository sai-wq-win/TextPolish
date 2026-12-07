import { describe, expect, it } from 'vitest';
import { bibtexCleanerTool } from './bibtex-cleaner';
import { parseBibTeXFile } from '../utils/bibtex-parser';

async function clean(bib: string): Promise<{ out: string; preview: string }> {
  const res = await bibtexCleanerTool.run([new File([bib], 'refs.bib')], { values: {} });
  return { out: await res.outputs[0].blob.text(), preview: res.previewText };
}

describe('BibTeX cleaner data integrity (regressions)', () => {
  it('keeps @string definitions and writes macro references back unbraced', async () => {
    const { out } = await clean(
      '@string{jcp = {J. Chem. Phys.}}\n@article{a, author={A}, title={T}, journal = jcp, month = jan, year=2020}'
    );
    expect(out).toContain('@string{jcp = {J. Chem. Phys.}}');
    expect(out).toContain('journal = jcp');
    expect(out).toContain('month = jan');
    expect(out).not.toContain('{jcp}');
    expect(out).not.toContain('{jan}');
  });

  it('keeps every part of a # concatenation (second author was silently lost before)', async () => {
    const { out } = await clean('@article{a, author = "Smith, A" # " and Jones, B", title={T}, year=2020}');
    expect(out).toContain('"Smith, A" # " and Jones, B"');
    const parsed = parseBibTeXFile(out).entries[0];
    expect(parsed.fields.get('author')).toBe('Smith, A and Jones, B');
  });

  it('resolves macros for matching/citations while preserving the expression for output', () => {
    const file = parseBibTeXFile('@string{x = {Alpha}}\n@misc{k, note = x # {-beta}, month = mar}');
    const entry = file.entries[0];
    expect(entry.fields.get('note')).toBe('Alpha-beta');
    expect(entry.fields.get('month')).toBe('March');
    expect(entry.expressions?.get('note')).toBe('x # {-beta}');
  });

  it('preserves @preamble and @comment blocks verbatim', async () => {
    const { out } = await clean(
      '@preamble{"\\\\newcommand{\\\\noop}[1]{}"}\n@comment{jabref-meta: groups}\n@article{a, author={A}, title={T}, year=2020}'
    );
    expect(out).toContain('@preamble{"\\\\newcommand{\\\\noop}[1]{}"}');
    expect(out).toContain('@comment{jabref-meta: groups}');
  });

  it('does not delete different papers that only share a title (e.g. "Editorial")', async () => {
    const { out } = await clean(
      '@article{a1, author={Smith, A}, title={Editorial}, year={2020}}\n@article{a2, author={Lee, C}, title={Editorial}, year={2021}}'
    );
    expect(out).toContain('@article{a1');
    expect(out).toContain('@article{a2');
  });

  it('still removes true duplicates (same DOI, or same title+author+year) and reports which', async () => {
    const { out, preview } = await clean(
      '@article{a1, author={Smith, A}, title={Deep Nets}, year={2020}, doi={10.1/x}}\n' +
        '@article{a2, author={Smith, A.}, title={Deep nets!}, year={2020}}\n' +
        '@article{a3, author={Other, B}, title={Different}, year={2019}, doi={https://doi.org/10.1/X}}'
    );
    expect(out).toContain('@article{a1');
    expect(out).not.toContain('@article{a2');
    expect(out).not.toContain('@article{a3');
    expect(preview).toMatch(/Removed duplicates:.*a2.*a3/);
  });

  it('renames duplicate citation keys and says so (so the output is valid BibTeX)', async () => {
    const { preview } = await clean(
      '@article{dup, author={X}, title={T1}, year={2000}}\n@article{dup, author={Y}, title={T2}, year={2001}}'
    );
    expect(preview).toMatch(/Renamed duplicate keys:\s+dup → dup-2/);
  });

  it('round-trips nested braces, escaped characters and Unicode unchanged', async () => {
    const { out } = await clean('@book{b, title={Café {M}ünchen}, author={M{\\"u}ller, K}, year=2019}');
    expect(out).toContain('title = {Café {M}ünchen}');
    expect(out).toContain('author = {M{\\"u}ller, K}');
  });

  it('resolves an @string that is defined AFTER the entry using it, and keeps the macro name in the output', async () => {
    const bib = '@article{early, author={A}, title={T}, journal=latej, year=2020}\n@string{latej = {Late Defined Journal}}';
    const file = parseBibTeXFile(bib);
    expect(file.entries[0].fields.get('journal')).toBe('Late Defined Journal');
    const { out } = await clean(bib);
    expect(out).toContain('@string{latej = {Late Defined Journal}}');
    expect(out).toContain('journal = latej');
  });
});
