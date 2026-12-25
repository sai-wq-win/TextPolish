import { t } from '../i18n';
import { throwIfAborted } from '../utils/pdf-utils';
import type { Tool } from './types';

// ──────────────────────────────────────────────────────────────────────────────
// Color model types
// ──────────────────────────────────────────────────────────────────────────────

export type ColorSpace = 'hex' | 'rgb' | 'hsl' | 'hsv' | 'hwb' | 'cmyk' | 'oklch' | 'oklab';

export interface ParsedColor {
  r: number;   // 0-255
  g: number;   // 0-255
  b: number;   // 0-255
  a: number;   // 0-1
}

export interface ColorConversion {
  hex: string;
  rgb: string;
  rgba: string;
  hsl: string;
  hsla: string;
  hsv: string;
  hsva: string;
  hwb: string;
  cmyk: string;
  oklch: string;
  oklab: string;
}

// ──────────────────────────────────────────────────────────────────────────────
// Parsing
// ──────────────────────────────────────────────────────────────────────────────

export function parseColor(input: string): ParsedColor | null {
  const s = input.trim();
  if (!s) return null;

  // Hex: #rgb, #rgba, #rrggbb, #rrggbbaa (with or without leading #)
  const hexMatch = s.match(/^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/);
  if (hexMatch) {
    return parseHex(hexMatch[1]);
  }

  // RGB/RGBA
  const rgbMatch = s.match(
    /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*([0-9]*\.?[0-9]+)\s*)?\)$/i
  );
  if (rgbMatch) {
    return clampRgba(
      clamp01(parseInt(rgbMatch[1], 10) / 255),
      clamp01(parseInt(rgbMatch[2], 10) / 255),
      clamp01(parseInt(rgbMatch[3], 10) / 255),
      rgbMatch[4] !== undefined ? clamp01(parseFloat(rgbMatch[4])) : 1
    );
  }

  // HSL/HSLA
  const hslMatch = s.match(
    /^hsl\(\s*(\d{1,3})\s*,\s*(\d{1,3})%\s*,\s*(\d{1,3})%\s*(?:,\s*([0-9]*\.?[0-9]+)\s*)?\)$/i
  );
  if (hslMatch) {
    return hslToRgba(
      clamp01(parseInt(hslMatch[1], 10) / 360),
      clamp01(parseInt(hslMatch[2], 10) / 100),
      clamp01(parseInt(hslMatch[3], 10) / 100),
      hslMatch[4] !== undefined ? clamp01(parseFloat(hslMatch[4])) : 1
    );
  }

  // HSV/HSVA
  const hsvMatch = s.match(
    /^hsv\(\s*(\d{1,3})\s*,\s*(\d{1,3})%\s*,\s*(\d{1,3})%\s*(?:,\s*([0-9]*\.?[0-9]+)\s*)?\)$/i
  );
  if (hsvMatch) {
    return hsvToRgba(
      clamp01(parseInt(hsvMatch[1], 10) / 360),
      clamp01(parseInt(hsvMatch[2], 10) / 100),
      clamp01(parseInt(hsvMatch[3], 10) / 100),
      hsvMatch[4] !== undefined ? clamp01(parseFloat(hsvMatch[4])) : 1
    );
  }

  // HWB
  const hwbMatch = s.match(
    /^hwb\(\s*(\d{1,3})\s*,\s*(\d{1,3})%\s*,\s*(\d{1,3})%\s*(?:,\s*([0-9]*\.?[0-9]+)\s*)?\)$/i
  );
  if (hwbMatch) {
    return hwbToRgba(
      clamp01(parseInt(hwbMatch[1], 10) / 360),
      clamp01(parseInt(hwbMatch[2], 10) / 100),
      clamp01(parseInt(hwbMatch[3], 10) / 100),
      hwbMatch[4] !== undefined ? clamp01(parseFloat(hwbMatch[4])) : 1
    );
  }

  // CMYK
  const cmykMatch = s.match(
    /^cmyk\(\s*(\d{1,3})%\s*,\s*(\d{1,3})%\s*,\s*(\d{1,3})%\s*,\s*(\d{1,3})%\s*\)$/i
  );
  if (cmykMatch) {
    return cmykToRgba(
      clamp01(parseInt(cmykMatch[1], 10) / 100),
      clamp01(parseInt(cmykMatch[2], 10) / 100),
      clamp01(parseInt(cmykMatch[3], 10) / 100),
      clamp01(parseInt(cmykMatch[4], 10) / 100)
    );
  }

  // OKLCH
  const oklchMatch = s.match(
    /^oklch\(\s*(\d{1,3}(?:\.\d+)?)\s*%\s+([\d.]+)\s+(\d{1,3}(?:\.\d+)?)(?:\s*\/\s*([0-9]*\.?[0-9]+))?\s*\)$/i
  );
  if (oklchMatch) {
    return oklchToRgba(
      clamp01(parseFloat(oklchMatch[1]) / 100),
      parseFloat(oklchMatch[2]),
      parseFloat(oklchMatch[3]),
      oklchMatch[4] !== undefined ? clamp01(parseFloat(oklchMatch[4])) : 1
    );
  }

  // OKLAB
  const oklabMatch = s.match(
    /^oklab\(\s*(\d{1,3}(?:\.\d+)?)\s*\s+([-+]?[\d.]+)\s*([-+]?[\d.]+)(?:\s*\/\s*([0-9]*\.?[0-9]+))?\s*\)$/i
  );
  if (oklabMatch) {
    return oklabToRgba(
      clamp01(parseFloat(oklabMatch[1]) / 100),
      parseFloat(oklabMatch[2]),
      parseFloat(oklabMatch[3]),
      oklabMatch[4] !== undefined ? clamp01(parseFloat(oklabMatch[4])) : 1
    );
  }

  return null;
}

function parseHex(hex: string): ParsedColor | null {
  let h = hex;
  if (h.length === 3 || h.length === 4) {
    h = h.split('').map((c) => c + c).join('');
  }
  if (h.length !== 6 && h.length !== 8) return null;

  const r = parseInt(h.slice(0, 2), 16) / 255;
  const g = parseInt(h.slice(2, 4), 16) / 255;
  const b = parseInt(h.slice(4, 6), 16) / 255;
  const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;

  return clampRgba(r, g, b, a);
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

function clampRgba(r: number, g: number, b: number, a: number): ParsedColor {
  return { r: clamp01(r), g: clamp01(g), b: clamp01(b), a: clamp01(a) };
}

// ──────────────────────────────────────────────────────────────────────────────
// Color space conversions
// ──────────────────────────────────────────────────────────────────────────────

function hslToRgba(h: number, s: number, l: number, a: number): ParsedColor {
  let r: number, g: number, b: number;

  if (s === 0) {
    r = g = b = l; // achromatic
  } else {
    const hue2rgb = (p: number, q: number, t: number) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = hue2rgb(p, q, h + 1 / 3);
    g = hue2rgb(p, q, h);
    b = hue2rgb(p, q, h - 1 / 3);
  }

  return clampRgba(r, g, b, a);
}

function hsvToRgba(h: number, s: number, v: number, a: number): ParsedColor {
  let r: number, g: number, b: number;

  const i = Math.floor(h * 6);
  const f = h * 6 - i;
  const p = v * (1 - s);
  const q = v * (1 - f * s);
  const t = v * (1 - (1 - f) * s);

  switch (i % 6) {
    case 0: r = v; g = t; b = p; break;
    case 1: r = q; g = v; b = p; break;
    case 2: r = p; g = v; b = t; break;
    case 3: r = p; g = q; b = v; break;
    case 4: r = t; g = p; b = v; break;
    case 5: r = v; g = p; b = q; break;
    default: r = g = b = 0;
  }

  return clampRgba(r, g, b, a);
}

function hwbToRgba(h: number, w: number, b: number, a: number): ParsedColor {
  const rgb = hsvToRgba(h, 1, 1, 1);
  const r = rgb.r * (1 - w) + w;
  const g = rgb.g * (1 - w) + w;
  const b2 = rgb.b * (1 - w) + w;
  return clampRgba(
    r * (1 - b),
    g * (1 - b),
    b2 * (1 - b),
    a
  );
}

function cmykToRgba(c: number, m: number, y: number, k: number): ParsedColor {
  const r = 1 - Math.min(1, c * (1 - k) + k);
  const g = 1 - Math.min(1, m * (1 - k) + k);
  const b = 1 - Math.min(1, y * (1 - k) + k);
  return clampRgba(r, g, b, 1);
}

// OKLAB → linear RGB (based on Björn Ottosson's formulation)
function oklabToRgba(L: number, a: number, bVal: number, alpha: number): ParsedColor {
  const l = L + 0.396337 * a + 0.215803 * bVal;
  const m = L - 0.105561 * a - 0.063889 * bVal;
  const s = L - 0.089484 * a - 1.291485 * bVal;

  const l3 = l * l * l;
  const m3 = m * m * m;
  const s3 = s * s * s;

  const r = 3.24096994 * l3 - 1.53738318 * m3 - 0.49861076 * s3;
  const g = -0.96924364 * l3 + 1.87596750 * m3 + 0.04155506 * s3;
  const bLin = 0.05563008 * l3 - 0.20397696 * m3 + 1.05697251 * s3;

  // Linear RGB to sRGB
  const srgb = (c: number) =>
    c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;

  return clampRgba(srgb(r), srgb(g), srgb(bLin), alpha);
}

// OKLCH → OKLAB → RGB
function oklchToRgba(L: number, C: number, h: number, a: number): ParsedColor {
  const hRad = (h * Math.PI) / 180;
  const aChroma = C * Math.cos(hRad);
  const bChroma = C * Math.sin(hRad);
  return oklabToRgba(L, aChroma, bChroma, a);
}

// ──────────────────────────────────────────────────────────────────────────────
// Formatting
// ──────────────────────────────────────────────────────────────────────────────

function toHexByte(c: number): string {
  return Math.round(c * 255)
    .toString(16)
    .toUpperCase()
    .padStart(2, '0');
}

export function colorToString(c: ParsedColor): ColorConversion {
  const r = Math.round(c.r * 255);
  const g = Math.round(c.g * 255);
  const b = Math.round(c.b * 255);
  const a = c.a;

  const hex = `#${toHexByte(c.r)}${toHexByte(c.g)}${toHexByte(c.b)}`;
  const hex8 = `#${toHexByte(c.r)}${toHexByte(c.g)}${toHexByte(c.b)}${toHexByte(a)}`;

  const hsl = rgbToHsl(c.r, c.g, c.b);
  const hsv = rgbToHsv(c.r, c.g, c.b);
  const hwb = rgbToHwb(c.r, c.g, c.b);
  const cmyk = rgbToCmyk(c.r, c.g, c.b);
  const oklch = rgbToOklch(c.r, c.g, c.b);
  const oklab = rgbToOklab(c.r, c.g, c.b);

  return {
    hex: a < 1 ? hex8 : hex,
    rgb: `rgb(${r}, ${g}, ${b})`,
    rgba: `rgba(${r}, ${g}, ${b}, ${a.toFixed(2)})`,
    hsl: `hsl(${Math.round(hsl.h)}, ${Math.round(hsl.s * 100)}%, ${Math.round(hsl.l * 100)}%)`,
    hsla: `hsla(${Math.round(hsl.h)}, ${Math.round(hsl.s * 100)}%, ${Math.round(hsl.l * 100)}%, ${a.toFixed(2)})`,
    hsv: `hsv(${Math.round(hsv.h)}, ${Math.round(hsv.s * 100)}%, ${Math.round(hsv.v * 100)}%)`,
    hsva: `hsva(${Math.round(hsv.h)}, ${Math.round(hsv.s * 100)}%, ${Math.round(hsv.v * 100)}%, ${a.toFixed(2)})`,
    hwb: `hwb(${Math.round(hwb.h)}, ${Math.round(hwb.w * 100)}%, ${Math.round(hwb.b * 100)}%)`,
    cmyk: `cmyk(${Math.round(cmyk.c * 100)}%, ${Math.round(cmyk.m * 100)}%, ${Math.round(cmyk.y * 100)}%, ${Math.round(cmyk.k * 100)}%)`,
    oklch: `oklch(${Math.round(oklch.L * 100)}% ${oklch.C.toFixed(2)} ${Math.round(oklch.h)})`,
    oklab: `oklab(${Math.round(oklab.L * 100)}% ${oklab.a.toFixed(2)} ${oklab.b.toFixed(2)})`,
  };
}

// RGB → HSL
function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      case b: h = (r - g) / d + 4; break;
    }
    h = (h * 60 + 360) % 360;
  }

  return { h, s, l };
}

// RGB → HSV
function rgbToHsv(r: number, g: number, b: number): { h: number; s: number; v: number } {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = max === 0 ? 0 : (max - min) / max;
  const v = max;

  if (max !== min) {
    const d = max - min;
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      case b: h = (r - g) / d + 4; break;
    }
    h = (h * 60 + 360) % 360;
  }

  return { h, s, v };
}

// RGB → HWB
function rgbToHwb(r: number, g: number, b: number): { h: number; w: number; b: number } {
  const hsv = rgbToHsv(r, g, b);
  const w = Math.min(r, g, b);
  const bVal = 1 - Math.max(r, g, b);
  return { h: hsv.h, w, b: bVal };
}

// RGB → CMYK
function rgbToCmyk(r: number, g: number, b: number): { c: number; m: number; y: number; k: number } {
  if (r === 0 && g === 0 && b === 0) {
    return { c: 0, m: 0, y: 0, k: 1 };
  }
  const c = 1 - r;
  const m = 1 - g;
  const y = 1 - b;
  const k = Math.min(c, m, y);
  return {
    c: (c - k) / (1 - k),
    m: (m - k) / (1 - k),
    y: (y - k) / (1 - k),
    k,
  };
}

// RGB → OKLAB
function rgbToOklab(r: number, g: number, b: number): { L: number; a: number; b: number } {
  // sRGB to linear RGB
  const linR = srgbToLinear(r);
  const linG = srgbToLinear(g);
  const linB = srgbToLinear(b);

  // Linear RGB to LMS
  const l = 0.4122214708 * linR + 0.5363325363 * linG + 0.0514459929 * linB;
  const m = 0.2119034982 * linR + 0.6806995451 * linG + 0.1073969566 * linB;
  const s = 0.0883024619 * linR + 0.2817188376 * linG + 0.6299787005 * linB;

  // LMS to OKLAB
  const l_ = Math.cbrt(l);
  const m_ = Math.cbrt(m);
  const s_ = Math.cbrt(s);

  return {
    L: 0.2104542553 * l_ + 0.7936177850 * m_ - 0.0041720860 * s_,
    a: 1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_,
    b: 0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_,
  };
}

// OKLAB → OKLCH
function rgbToOklch(r: number, g: number, b: number): { L: number; C: number; h: number } {
  const lab = rgbToOklab(r, g, b);
  const C = Math.sqrt(lab.a * lab.a + lab.b * lab.b);
  let h = (Math.atan2(lab.b, lab.a) * 180) / Math.PI;
  if (h < 0) h += 360;
  return { L: lab.L, C, h };
}

// sRGB to linear RGB
function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

// ──────────────────────────────────────────────────────────────────────────────
// WCAG contrast
// ──────────────────────────────────────────────────────────────────────────────

function getLuminance(r: number, g: number, b: number): number {
  const srgb = (c: number) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  return 0.2126 * srgb(r) + 0.7152 * srgb(g) + 0.0722 * srgb(b);
}

export function contrastRatio(c1: ParsedColor, c2: ParsedColor): number {
  const lum1 = getLuminance(c1.r, c1.g, c1.b);
  const lum2 = getLuminance(c2.r, c2.g, c2.b);
  const light = Math.max(lum1, lum2);
  const dark = Math.min(lum1, lum2);
  return (light + 0.05) / (dark + 0.05);
}

export function wcagLevel(ratio: number): { aa: boolean; aaa: boolean; aaLarge: boolean } {
  return {
    aa: ratio >= 4.5,
    aaa: ratio >= 7.0,
    aaLarge: ratio >= 3.0,
  };
}

// ──────────────────────────────────────────────────────────────────────────────
// Tool
// ──────────────────────────────────────────────────────────────────────────────

export const colorConverterTool: Tool = {
  id: 'color-converter',
  name: 'Color Converter',
  accepts: ['.txt', '.md'],
  needs: 0,
  maxFiles: 1,
  allowEmptyFiles: true,
  allowClear: true,
  desc: 'Convert between HEX, RGB, HSL, HSV, HWB, CMYK, OKLCH, and OKLAB color spaces with WCAG contrast ratios.',
  icon: '<rect x="2" y="2" width="20" height="20" rx="4"/><circle cx="12" cy="12" r="6"/>',

  optionFields: [
    {
      type: 'textarea',
      key: 'colorInput',
      label: 'Color input',
      defaultValue: '',
      placeholder: '#ff0000 or rgb(255, 0, 0) or hsl(0, 100%, 50%)',
    },
    {
      type: 'checkbox',
      key: 'showContrast',
      label: 'Show contrast against black and white',
      defaultValue: true,
    },
  ],

  async run(files, options) {
    throwIfAborted(options.signal);
    let source: string;
    if (files.length > 0) {
      const file = files[0];
      const buffer = await file.arrayBuffer();
      throwIfAborted(options.signal);
      source = new TextDecoder().decode(buffer);
    } else {
      source = String(options.values.colorInput ?? '');
    }
    throwIfAborted(options.signal);

    if (!source.trim()) {
      return {
        summary: t('tool.color-converter.name'),
        previewText: t('empty.colorConverter'),
        copyableItems: [],
        outputs: [],
      };
    }

    const parsed = parseColor(source);
    throwIfAborted(options.signal);

    if (!parsed) {
      return {
        summary: 'Color conversion failed',
        previewText: `Unable to parse color: "${source}". Use HEX (#ff0000), RGB, HSL, HSV, HWB, CMYK, OKLCH, or OKLAB.`,
        copyableItems: [],
        outputs: [],
      };
    }

    const conversions = colorToString(parsed);
    throwIfAborted(options.signal);

    const showContrast = options.values.showContrast !== false;
    const black = { r: 0, g: 0, b: 0, a: 1 };
    const white = { r: 1, g: 1, b: 1, a: 1 };

    const lines: string[] = [];
    lines.push(`Converted: ${source}`);
    lines.push(`Hex: ${conversions.hex}`);
    lines.push(`RGB: ${conversions.rgb}`);
    lines.push(`RGBA: ${conversions.rgba}`);
    lines.push(`HSL: ${conversions.hsl}`);
    lines.push(`HSLA: ${conversions.hsla}`);
    lines.push(`HSV: ${conversions.hsv}`);
    lines.push(`HSVA: ${conversions.hsva}`);
    lines.push(`HWB: ${conversions.hwb}`);
    lines.push(`CMYK: ${conversions.cmyk}`);
    lines.push(`OKLCH: ${conversions.oklch}`);
    lines.push(`OKLAB: ${conversions.oklab}`);
    lines.push('');

    if (showContrast) {
      const ratioBlack = contrastRatio(parsed, black);
      const ratioWhite = contrastRatio(parsed, white);
      const wcagBlack = wcagLevel(ratioBlack);
      const wcagWhite = wcagLevel(ratioWhite);

      lines.push('WCAG contrast:');
      lines.push(
        `  vs black (#000000): ${ratioBlack.toFixed(2)}:1 ` +
          `(AA: ${wcagBlack.aa ? '✓' : '✗'}, AAA: ${wcagBlack.aaa ? '✓' : '✗'}, AA Large: ${wcagBlack.aaLarge ? '✓' : '✗'})`
      );
      lines.push(
        `  vs white (#ffffff): ${ratioWhite.toFixed(2)}:1 ` +
          `(AA: ${wcagWhite.aa ? '✓' : '✗'}, AAA: ${wcagWhite.aaa ? '✓' : '✗'}, AA Large: ${wcagWhite.aaLarge ? '✓' : '✗'})`
      );
    }

    const preview = lines.join('\n');
    const outputPreview = preview.length > 4000 ? `${preview.slice(0, 4000)}\n…` : preview;

    return {
      summary: `Color: ${conversions.hex}`,
      previewText: outputPreview,
      copyableItems: [conversions.hex],
      outputs: [
        {
          name: 'color-conversion.txt',
          blob: new Blob([preview], { type: 'text/plain;charset=utf-8' }),
        },
      ],
    };
  }
};
