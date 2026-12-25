import { describe, expect, it } from 'vitest';
import {
  colorBlindnessSimulatorTool,
  simulateColorBlindness,
  type ColorBlindnessType
} from './color-blindness-simulator';

describe('color-blindness-simulator (logic)', () => {
  const red = new Uint8ClampedArray([255, 0, 0, 255]);
  const green = new Uint8ClampedArray([0, 255, 0, 255]);
  const blue = new Uint8ClampedArray([0, 0, 255, 255]);

  const makeImageData = (data: Uint8ClampedArray, width: number, height: number) =>
    ({ data, width, height }) as unknown as { data: Uint8ClampedArray; width: number; height: number };

  it('simulates protanopia', () => {
    const id = makeImageData(red, 1, 1);
    const result = simulateColorBlindness(id, 'protanopia');
    // red = [255, 0, 0], protanopia matrix:
    // r = 0.567*255 ≈ 145
    // g = 0.558*255 ≈ 142
    // b = 0
    expect(result.data[0]).toBe(145);
    expect(result.data[1]).toBe(142);
    expect(result.data[2]).toBe(0);
    expect(result.data[3]).toBe(255);
  });

  it('simulates deuteranopia', () => {
    const id = makeImageData(green, 1, 1);
    const result = simulateColorBlindness(id, 'deuteranopia');
    // green = [0, 255, 0], deuteranopia matrix:
    // r = 0.625*0 + 0.375*255 ≈ 96
    // g = 0.700*0 + 0.300*255 ≈ 77
    // b = 0*0 + 0*255 + 0 = 0
    expect(result.data[0]).toBe(96);
    expect(result.data[1]).toBe(77);
    expect(result.data[2]).toBe(77);
    expect(result.data[3]).toBe(255);
  });

  it('simulates tritanopia', () => {
    const id = makeImageData(blue, 1, 1);
    const result = simulateColorBlindness(id, 'tritanopia');
    // blue = [0, 0, 255], tritanopia matrix:
    // r = 0.950*0 + 0.050*0 + 0 = 0
    // g = 0*0 + 0.433*0 + 0.567*255 ≈ 145
    // b = 0*0 + 0.475*0 + 0.525*255 ≈ 134
    expect(result.data[0]).toBe(0);
    expect(result.data[1]).toBe(145);
    expect(result.data[2]).toBe(134);
    expect(result.data[3]).toBe(255);
  });

  it('preserves alpha channel', () => {
    const semiTransparent = new Uint8ClampedArray([100, 150, 200, 128]);
    const id = makeImageData(semiTransparent, 1, 1);
    const result = simulateColorBlindness(id, 'protanopia');
    expect(result.data[3]).toBe(128);
  });

  it('processes multi-pixel images', () => {
    const pixels = new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255]);
    const id = makeImageData(pixels, 3, 1);
    const result = simulateColorBlindness(id, 'protanopia');
    expect(result.data.length).toBe(12);
    expect(result.width).toBe(3);
    expect(result.height).toBe(1);
  });

  it('tool contract: runs with no files gracefully', async () => {
    const result = await colorBlindnessSimulatorTool.run([], {
      values: { type: 'protanopia' },
      signal: undefined
    });
    expect(result.outputs.length).toBe(0);
  });

  it('tool contract: honours abort signal', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      colorBlindnessSimulatorTool.run([], { values: { type: 'protanopia' }, signal: controller.signal })
    ).rejects.toThrow(/Abort|Cancelled/);
  });

  it('Type exports are valid', () => {
    const types: ColorBlindnessType[] = ['protanopia', 'deuteranopia', 'tritanopia'];
    expect(types.length).toBe(3);
  });
});
