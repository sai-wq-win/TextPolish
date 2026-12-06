import { describe, expect, it } from 'vitest';
import { textDiffTool } from './text-diff';

describe('text diff', () => {
  it('renders changed words inline and retains the Markdown export', async () => {
    const original = new File(['The quick brown fox.'], 'original.txt', { type: 'text/plain' });
    const revised = new File(['The quick red fox jumps.'], 'revised.txt', { type: 'text/plain' });

    const result = await textDiffTool.run([original, revised], { values: {} });

    expect(result.previewHtml).toContain('<del>brown</del>');
    expect(result.previewHtml).toContain('<ins>red</ins>');
    expect(result.previewHtml).toContain('<ins> jumps</ins>');
    expect(result.outputs[0].name).toBe('text-diff-report.md');
    expect(await result.outputs[0].blob.text()).toContain('```diff');
  });

  it('escapes HTML in changed text before rendering inline markup', async () => {
    const original = new File(['before <script>'], 'original.txt', { type: 'text/plain' });
    const revised = new File(['after <script>'], 'revised.txt', { type: 'text/plain' });

    const result = await textDiffTool.run([original, revised], { values: {} });
    expect(result.previewHtml).not.toContain('<script>');
    expect(result.previewHtml).toContain('&lt;script&gt;');
  });
});
