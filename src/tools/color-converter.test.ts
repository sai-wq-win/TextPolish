import { describe, expect, it } from 'vitest';
import { colorConverterTool, parseColor, colorToString, contrastRatio, wcagLevel } from './color-converter';

function txtFile(content: string): File {
  return new File([content], 'color.txt', { type: 'text/plain;charset=utf-8' });
}

describe('color-converter (logic)', () => {
  it('parses HEX 3-digit', () => {
    const c = parseColor('#f00');
    expect(c).not.toBeNull();
    if (c) {
      expect(c.r).toBeCloseTo(1, 0.001);
      expect(c.g).toBeCloseTo(0, 0.001);
      expect(c.b).toBeCloseTo(0, 0.001);
      expect(c.a).toBe(1);
    }
  });

  it('parses HEX 6-digit', () => {
    const c = parseColor('#ff0000');
    expect(c).not.toBeNull();
    if (c) {
      expect(c.r).toBeCloseTo(1, 0.001);
      expect(c.g).toBeCloseTo(0, 0.001);
      expect(c.b).toBeCloseTo(0, 0.001);
    }
  });

  it('parses HEX 8-digit with alpha', () => {
    const c = parseColor('#33669980');
    expect(c).not.toBeNull();
    if (c) {
      expect(c.r).toBeCloseTo(0.2, 0.01);
      expect(c.g).toBeCloseTo(0.4, 0.01);
      expect(c.b).toBeCloseTo(0.6, 0.01);
      expect(c.a).toBeCloseTo(0.5, 0.01);
    }
  });

  it('parses RGB', () => {
    const c = parseColor('rgb(255, 128, 0)');
    expect(c).not.toBeNull();
    if (c) {
      expect(c.r).toBeCloseTo(1, 0.001);
      expect(c.g).toBeCloseTo(0.5, 0.001);
      expect(c.b).toBeCloseTo(0, 0.001);
    }
  });

  it('parses RGBA', () => {
    const c = parseColor('rgba(255, 0, 0, 0.5)');
    expect(c).not.toBeNull();
    if (c) {
      expect(c.a).toBeCloseTo(0.5, 0.001);
    }
  });

  it('parses HSL', () => {
    const c = parseColor('hsl(0, 100%, 50%)');
    expect(c).not.toBeNull();
    if (c) {
      expect(c.r).toBeCloseTo(1, 0.01);
      expect(c.g).toBeCloseTo(0, 0.01);
      expect(c.b).toBeCloseTo(0, 0.01);
    }
  });

  it('parses HSV', () => {
    const c = parseColor('hsv(240, 100%, 100%)');
    expect(c).not.toBeNull();
    if (c) {
      expect(c.r).toBeCloseTo(0, 0.01);
      expect(c.g).toBeCloseTo(0, 0.01);
      expect(c.b).toBeCloseTo(1, 0.01);
    }
  });

  it('parses HWB', () => {
    const c = parseColor('hwb(240, 0%, 0%)');
    expect(c).not.toBeNull();
    if (c) {
      expect(c.r).toBeCloseTo(0, 0.01);
      expect(c.g).toBeCloseTo(0, 0.01);
      expect(c.b).toBeCloseTo(1, 0.01);
    }
  });

  it('parses CMYK', () => {
    const c = parseColor('cmyk(100%, 0%, 0%, 0%)');
    expect(c).not.toBeNull();
    if (c) {
      expect(c.r).toBeCloseTo(0, 0.01);
      expect(c.g).toBeCloseTo(1, 0.01);
      expect(c.b).toBeCloseTo(1, 0.01);
    }
  });

  it('parses OKLCH', () => {
    const c = parseColor('oklch(50% 0.2 240)');
    expect(c).not.toBeNull();
  });

  it('parses OKLAB', () => {
    const c = parseColor('oklab(0.5 0.1 -0.2)');
    expect(c).not.toBeNull();
  });

  it('round-trips HEX', () => {
    const c = parseColor('#ff0000');
    expect(c).not.toBeNull();
    if (!c) return;
    const conv = colorToString(c);
    expect(conv.hex).toBe('#FF0000');
    expect(conv.rgb).toBe('rgb(255, 0, 0)');
  });

  it('round-trips HEX 8-digit', () => {
    const c = parseColor('#33669980');
    expect(c).not.toBeNull();
    if (!c) return;
    const conv = colorToString(c);
    expect(conv.hex).toBe('#33669980');
    expect(conv.rgba).toContain('0.5');
  });

  it('rejects invalid color', () => {
    expect(parseColor('not-a-color')).toBeNull();
    expect(parseColor('#ggg')).toBeNull();
    expect(parseColor('')).toBeNull();
    expect(parseColor('   ')).toBeNull();
  });

  it('contrast ratio black vs white is 21:1', () => {
    const black = { r: 0, g: 0, b: 0, a: 1 };
    const white = { r: 1, g: 1, b: 1, a: 1 };
    expect(contrastRatio(black, white)).toBeCloseTo(21, 1);
  });

  it('wcagLevel thresholds', () => {
    expect(wcagLevel(4.5)).toEqual({ aa: true, aaa: false, aaLarge: true });
    expect(wcagLevel(7.0)).toEqual({ aa: true, aaa: true, aaLarge: true });
    expect(wcagLevel(3.0)).toEqual({ aa: false, aaa: false, aaLarge: true });
    expect(wcagLevel(2.0)).toEqual({ aa: false, aaa: false, aaLarge: false });
  });
});

describe('color-converter (tool contract)', () => {
  it('handles empty input gracefully', async () => {
    const result = await colorConverterTool.run([txtFile('')], {
      values: { colorInput: '', showContrast: 'true' },
      signal: undefined,
    });
    expect(result.outputs).toHaveLength(0);
    expect(result.previewText).toContain('No color input provided');
  });

  it('converts HEX color from text input', async () => {
    const result = await colorConverterTool.run([], {
      values: { colorInput: '#ff0000', showContrast: 'true' },
      signal: undefined,
    });
    expect(result.outputs).toHaveLength(1);
    expect(result.previewText).toContain('#FF0000');
    expect(result.previewText).toContain('WCAG contrast');
  });

  it('converts color from file', async () => {
    const result = await colorConverterTool.run([txtFile('#0080ff')], {
      values: { colorInput: '', showContrast: 'true' },
      signal: undefined,
    });
    expect(result.outputs).toHaveLength(1);
    const text = await result.outputs[0].blob.text();
    expect(text).toContain('#0080FF');
  });

  it('rejects invalid color', async () => {
    const result = await colorConverterTool.run([txtFile('not-a-color')], {
      values: { colorInput: '', showContrast: 'true' },
      signal: undefined,
    });
    expect(result.outputs).toHaveLength(0);
    expect(result.previewText).toContain('Unable to parse color');
  });

  it('includes WCAG contrast in output', async () => {
    const result = await colorConverterTool.run([], {
      values: { colorInput: '#000000', showContrast: 'true' },
      signal: undefined,
    });
    expect(result.previewText).toContain('21.00');
  });

  it('scales HSL/HSV/HWB hue to 0..360 degrees (regression for #2d5932)', () => {
    const forest = colorToString(parseColor('#2d5932')!);
    expect(forest.hsl).toMatch(/^hsl\(127,/);
    expect(forest.hsv).toMatch(/^hsv\(127,/);
    expect(forest.hwb).toMatch(/^hwb\(127,/);

    const red = colorToString(parseColor('#ff0000')!);
    expect(red.hsl).toMatch(/^hsl\(0,/);
    expect(red.hsv).toMatch(/^hsv\(0,/);

    const green = colorToString(parseColor('#00ff00')!);
    expect(green.hsl).toMatch(/^hsl\(120,/);
    expect(green.hsv).toMatch(/^hsv\(120,/);

    const blue = colorToString(parseColor('#0000ff')!);
    expect(blue.hsl).toMatch(/^hsl\(240,/);
    expect(blue.hsv).toMatch(/^hsv\(240,/);

    const gray = colorToString(parseColor('#808080')!);
    expect(gray.hsl).toMatch(/^hsl\(0, 0%/);
    expect(gray.hsv).toMatch(/^hsv\(0, 0%/);
  });

  it('honours abort signal', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      colorConverterTool.run([txtFile('#ff0000')], {
        values: { colorInput: '', showContrast: 'true' },
        signal: controller.signal,
      })
    ).rejects.toThrow(/Abort|Cancelled/);
  });
});
