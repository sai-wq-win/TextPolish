import { describe, expect, it } from 'vitest';
import { spriteSheetGeneratorTool, computeSpriteLayout, generateSpriteCss } from './sprite-sheet-generator';

describe('sprite-sheet-generator', () => {
  it('computes a grid layout', () => {
    const images = [
      { name: 'a.png', width: 10, height: 10, data: new Uint8ClampedArray(40) },
      { name: 'b.png', width: 20, height: 20, data: new Uint8ClampedArray(80) },
      { name: 'c.png', width: 5, height: 5, data: new Uint8ClampedArray(20) }
    ];
    const r = computeSpriteLayout(images, { columns: 2, spacing: 4, padding: 4 });
    expect(r.cells.length).toBe(3);
    expect(r.sheetWidth).toBeGreaterThan(0);
    expect(r.sheetHeight).toBeGreaterThan(0);
    // first cell at padding,padding
    expect(r.cells[0].x).toBe(4);
    expect(r.cells[0].y).toBe(4);
    // second cell in same row, offset by cellW+spacing
    expect(r.cells[1].x).toBeGreaterThan(r.cells[0].x);
    expect(r.cells[1].y).toBe(r.cells[0].y);
    // third cell in next row
    expect(r.cells[2].y).toBeGreaterThan(r.cells[0].y);
  });

  it('generates CSS with background positions', () => {
    const cells = [
      { name: 'icon1', x: 0, y: 0, width: 10, height: 10 },
      { name: 'icon2', x: 20, y: 30, width: 5, height: 5 }
    ];
    const css = generateSpriteCss(cells, 100, 100, 'sprite');
    expect(css).toContain('.sprite-sheet { width: 100px; height: 100px; display: inline-block; }');
    expect(css).toContain('.sprite-icon1 { width: 10px; height: 10px; background-position: 0px 0px; }');
    expect(css).toContain('.sprite-icon2 { width: 5px; height: 5px; background-position: -20px -30px; }');
  });

  it('tool.run with no files is graceful', async () => {
    const result = await spriteSheetGeneratorTool.run([], {
      values: { columns: '4', spacing: '4', padding: '4' },
      signal: undefined
    });
    expect(result.outputs.length).toBe(0);
  });

  it('tool.run with files but no Canvas returns no decodable images', async () => {
    // In Node there is no HTMLImageElement/Canvas, so decodeImage returns null.
    const file = new File([new Uint8Array([1, 2, 3])], 'x.png', { type: 'image/png' });
    const result = await spriteSheetGeneratorTool.run([file], {
      values: { columns: '4', spacing: '4', padding: '4' },
      signal: undefined
    });
    expect(result.previewText).toContain('No images could be decoded');
    expect(result.outputs.length).toBe(0);
  });

  it('honours abort signal', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(spriteSheetGeneratorTool.run([], { values: { columns: '4', spacing: '4', padding: '4' }, signal: controller.signal }))
      .rejects.toThrow(/Abort|Cancelled/);
  });
});
