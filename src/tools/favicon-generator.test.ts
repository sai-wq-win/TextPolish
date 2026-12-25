import { describe, expect, it } from 'vitest';
import { encodeBmp32, encodeIco, encodeRgbaToPng, faviconGeneratorTool, htmlSnippet, svgFavicon } from './favicon-generator';

describe('favicon-generator', () => {
  it('generates HTML snippet for png + ico', () => {
    const lines = htmlSnippet([16, 32], new Set(['png', 'ico']));
    const snippet = lines.join('\n');
    expect(snippet).toContain('rel="icon" href="/favicon.ico"');
    expect(snippet).toContain('favicon-16x16.png');
    expect(snippet).toContain('favicon-32x32.png');
    expect(snippet).toContain('apple-touch-icon');
  });

  it('generates HTML snippet for svg only', () => {
    const lines = htmlSnippet([180], new Set(['svg']));
    const snippet = lines.join('\n');
    expect(snippet).toContain('favicon.svg');
    expect(snippet).not.toContain('.ico');
  });

  it('generates an SVG favicon', () => {
    const svg = svgFavicon(32, '#ff0000');
    expect(svg).toContain('<svg');
    expect(svg).toContain('width="32"');
    expect(svg).toContain('#ff0000');
  });

  it('rejects 0 files when generating png or ico favicons', async () => {
    await expect(
      faviconGeneratorTool.run([], { values: { sizes: '16,32', formats: 'png' }, signal: undefined })
    ).rejects.toThrow(/image file/i);
    await expect(
      faviconGeneratorTool.run([], { values: { sizes: '16,32', formats: 'ico' }, signal: undefined })
    ).rejects.toThrow(/image file/i);
  });

  it('encodeRgbaToPng emits genuine PNG magic bytes and encodeIco emits valid ICO header', () => {
    const rgba = new Uint8Array(16 * 16 * 4);
    rgba.fill(200);
    const png = encodeRgbaToPng(16, 16, rgba);
    expect(Array.from(png.slice(0, 8))).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const bmp = encodeBmp32(16, 16, rgba);
    const ico = encodeIco([{ width: 16, height: 16, bmp }]);
    expect(Array.from(ico.slice(0, 4))).toEqual([0x00, 0x00, 0x01, 0x00]);
  });

  it('tool.run with svg-only emits svg and html snippet', async () => {
    const result = await faviconGeneratorTool.run([], {
      values: { sizes: '48', formats: 'svg' },
      signal: undefined
    });
    expect(result.outputs.length).toBe(1);
    expect(result.previewText).toContain('favicon.svg');
  });

  it('honours abort signal', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(faviconGeneratorTool.run([], { values: { sizes: '16', formats: 'png' }, signal: controller.signal }))
      .rejects.toThrow(/Abort|Cancelled/);
  });
});
