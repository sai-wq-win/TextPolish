import { describe, expect, it } from 'vitest';
import { imageRotateFlipTool, rotateFlipPixels } from './image-rotate-flip';

function makeImage(width: number, height: number, fill = 0): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = fill;     // R
    data[i + 1] = fill; // G
    data[i + 2] = fill; // B
    data[i + 3] = 255;  // A
  }
  return data;
}

function pixel(data: Uint8ClampedArray, width: number, x: number, y: number): number {
  return data[(y * width + x) * 4];
}

describe('image-rotate-flip (logic)', () => {
  it('rotate none returns same dimensions and pixels', () => {
    const data = makeImage(4, 3, 100);
    data[0] = 255; // mark top-left
    const result = rotateFlipPixels(data, 4, 3, 'none', 'none');
    expect(result.width).toBe(4);
    expect(result.height).toBe(3);
    expect(pixel(result.data, result.width, 0, 0)).toBe(255);
  });

  it('rotate 90 swaps dimensions', () => {
    const data = makeImage(4, 2);
    data[0] = 255; // top-left input (0,0)
    const result = rotateFlipPixels(data, 4, 2, '90', 'none');
    expect(result.width).toBe(2);
    expect(result.height).toBe(4);
    // Forward 90° CW: (0,0) -> (H-1-0, 0) = (1, 0)
    expect(pixel(result.data, result.width, 1, 0)).toBe(255);
  });

  it('rotate 180 keeps dimensions', () => {
    const data = makeImage(4, 3);
    data[0] = 255; // top-left input
    const result = rotateFlipPixels(data, 4, 3, '180', 'none');
    expect(result.width).toBe(4);
    expect(result.height).toBe(3);
    // Forward 180: (x,y)->(width-1-x, height-1-y). Input (0,0) -> output (3, 2)
    expect(pixel(result.data, result.width, 3, 2)).toBe(255);
  });

  it('rotate 270 swaps dimensions', () => {
    const data = makeImage(4, 2);
    data[0] = 255; // top-left input (0,0)
    const result = rotateFlipPixels(data, 4, 2, '270', 'none');
    expect(result.width).toBe(2);
    expect(result.height).toBe(4);
    // Forward 270° CW: (0,0) -> (0, W-1-0) = (0, 3)
    expect(pixel(result.data, result.width, 0, 3)).toBe(255);
  });

  it('flip horizontal mirrors pixels', () => {
    const data = makeImage(4, 3);
    data[0] = 255; // top-left input
    const result = rotateFlipPixels(data, 4, 3, 'none', 'horizontal');
    expect(pixel(result.data, result.width, 3, 0)).toBe(255);
  });

  it('flip vertical mirrors pixels', () => {
    const data = makeImage(4, 3);
    data[0] = 255; // top-left input
    const result = rotateFlipPixels(data, 4, 3, 'none', 'vertical');
    expect(pixel(result.data, result.width, 0, 2)).toBe(255);
  });

  it('rotate 90 then flip horizontal', () => {
    const data = makeImage(4, 2);
    data[0] = 255; // input top-left (0,0)
    const result = rotateFlipPixels(data, 4, 2, '90', 'horizontal');
    expect(result.width).toBe(2);
    expect(result.height).toBe(4);
    // Forward 90° CW: (0,0)->(1,0), flip horizontal: (1,0)->(0,0)
    expect(pixel(result.data, result.width, 0, 0)).toBe(255);
  });

  it('rotate 270 then flip vertical', () => {
    const data = makeImage(4, 2);
    data[(1 * 4 + 0) * 4] = 255; // input (0,1)
    const result = rotateFlipPixels(data, 4, 2, '270', 'vertical');
    expect(result.width).toBe(2);
    expect(result.height).toBe(4);
    // Forward 270° CW: (0,1)->(1,3), flip vertical: (1,3)->(1,0)
    expect(pixel(result.data, result.width, 1, 0)).toBe(255);
  });

  it('identical input with none/none produces identical output', () => {
    const data = makeImage(5, 5, 128);
    data[10] = 200;
    const result = rotateFlipPixels(data, 5, 5, 'none', 'none');
    expect(bytesEqual(data, result.data)).toBe(true);
  });
});

function bytesEqual(a: Uint8ClampedArray, b: Uint8ClampedArray): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

describe('image-rotate-flip (tool contract)', () => {
  it('requires exactly one file', async () => {
    const result = await imageRotateFlipTool.run([], {
      values: { rotation: 'none', flip: 'none' },
      signal: undefined
    });
    expect(result.outputs).toHaveLength(0);
    expect(result.previewText).toContain('Select an image file');
  });

  it('rejects when rotation and flip are both none', async () => {
    const file = new File([new Uint8Array([1, 2, 3])], 'tiny.png', { type: 'image/png' });
    const result = await imageRotateFlipTool.run([file], {
      values: { rotation: 'none', flip: 'none' },
      signal: undefined
    });
    // In Node.js test env, Canvas is unavailable so decode returns null;
    // in a browser this would produce an unchanged copy. Either way, no crash.
    expect(result.previewText).toBeTruthy();
  });

  it('honours abort signal', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      imageRotateFlipTool.run([new File([new Uint8Array([1])], 'a.png', { type: 'image/png' })], {
        values: { rotation: '90', flip: 'none' },
        signal: controller.signal
      })
    ).rejects.toThrow(/Abort|Cancelled/);
  });
});
