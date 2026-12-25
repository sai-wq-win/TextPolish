import { describe, expect, it } from 'vitest';
import { imageUpscalerTool, upscaleImage } from './image-upscaler';

function makeImage(width: number, height: number, fill: number): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = fill;
    data[i + 1] = fill;
    data[i + 2] = fill;
    data[i + 3] = 255;
  }
  return data;
}

describe('image-upscaler', () => {
  it('upscales dimensions', () => {
    const img = makeImage(4, 4, 100);
    const r = upscaleImage(img, 4, 4, 2, 'bicubic');
    expect(r.width).toBe(8);
    expect(r.height).toBe(8);
    expect(r.data.length).toBe(8 * 8 * 4);
  });

  it('all methods produce values in [0, 255]', () => {
    const img = makeImage(4, 4, 128);
    for (const method of ['lanczos', 'bicubic', 'bilinear'] as const) {
      const r = upscaleImage(img, 4, 4, 2, method);
      for (let i = 0; i < r.data.length; i++) {
        expect(r.data[i]).toBeGreaterThanOrEqual(0);
        expect(r.data[i]).toBeLessThanOrEqual(255);
      }
    }
  });

  it('3x scale triples dimensions', () => {
    const img = makeImage(3, 3, 200);
    const r = upscaleImage(img, 3, 3, 3, 'bilinear');
    expect(r.width).toBe(9);
    expect(r.height).toBe(9);
  });

  it('1x scale preserves dimensions', () => {
    const img = makeImage(5, 5, 10);
    const r = upscaleImage(img, 5, 5, 1, 'bicubic');
    expect(r.width).toBe(5);
    expect(r.height).toBe(5);
  });

  it('tool.run with no files is graceful', async () => {
    const result = await imageUpscalerTool.run([], { values: { scale: '2', method: 'bicubic' }, signal: undefined });
    expect(result.outputs.length).toBe(0);
  });

  it('tool.run with unsupported scale clamps', async () => {
    const result = await imageUpscalerTool.run([], { values: { scale: 'abc', method: 'bicubic' }, signal: undefined });
    expect(result.outputs.length).toBe(0);
  });

  it('honours abort signal', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(imageUpscalerTool.run([], { values: { scale: '2', method: 'bicubic' }, signal: controller.signal }))
      .rejects.toThrow(/Abort|Cancelled/);
  });
});
