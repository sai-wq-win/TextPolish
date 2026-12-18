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

  it('handles 5,000-line drafts with scattered edits and 3,000-word paragraphs quickly and accurately', async () => {
    const aLines = Array.from({ length: 5000 }, (_, i) => (i % 5 === 0 ? '' : `Paragraph line ${i % 100}`));
    const bLines = [...aLines];
    bLines[25] = 'EDITED LINE 25';
    bLines[4975] = 'EDITED LINE 4975';

    const t0 = performance.now();
    const largeRes = await textDiffTool.run(
      [new File([aLines.join('\n')], 'a.txt'), new File([bLines.join('\n')], 'b.txt')],
      { values: {} }
    );
    expect(performance.now() - t0).toBeLessThan(1500);
    // Exact Myers diff counts +2 / -2 rather than Set fallback corrupting repeated blank/boilerplate lines
    expect(largeRes.summary).toContain('+2 added, -2 removed');

    // Disjoint 15,000-line files must also stay fast without multi-megabyte allocation
    const d1 = Array.from({ length: 15000 }, (_, i) => `old-${i}`).join('\n');
    const d2 = Array.from({ length: 15000 }, (_, i) => `new-${i}`).join('\n');
    const t1 = performance.now();
    const disjointRes = await textDiffTool.run([new File([d1], 'd1.txt'), new File([d2], 'd2.txt')], { values: {} });
    expect(performance.now() - t1).toBeLessThan(2000);
    expect(disjointRes.summary).toContain('+15000 added, -15000 removed');

    // 3,000-word paragraph differing by 1 word in the middle must isolate that single word
    const pad = Array.from({ length: 1500 }, () => 'word').join(' ');
    const longRes = await textDiffTool.run(
      [new File([`${pad} oldword ${pad}`], 'l1.txt'), new File([`${pad} newword ${pad}`], 'l2.txt')],
      { values: {} }
    );
    expect(longRes.previewHtml).toContain('<del>oldword</del><ins>newword</ins>');
  });
});

