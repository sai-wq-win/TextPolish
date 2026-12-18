import { escapeHtml } from '../utils/format';
import { FieldValidationError, throwIfAborted } from '../utils/pdf-utils';
import type { Tool } from './types';

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export function parseCssHexColor(raw: string, fieldKey = 'foreground'): RgbColor {
  const s = raw.trim();
  const hexMatch = s.match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hexMatch) {
    let hex = hexMatch[1];
    if (hex.length === 3) hex = hex.split('').map(c => c + c).join('');
    return {
      r: parseInt(hex.slice(0, 2), 16),
      g: parseInt(hex.slice(2, 4), 16),
      b: parseInt(hex.slice(4, 6), 16)
    };
  }
  const rgbMatch = s.match(/^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/i);
  if (rgbMatch) {
    const r = Number(rgbMatch[1]);
    const g = Number(rgbMatch[2]);
    const b = Number(rgbMatch[3]);
    if (r <= 255 && g <= 255 && b <= 255) return { r, g, b };
  }
  throw new FieldValidationError(fieldKey, `Invalid color "${raw}". Use #RRGGBB, #RGB, or rgb(r, g, b).`);
}

export function toHex(c: RgbColor): string {
  const h = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0').toUpperCase();
  return `#${h(c.r)}${h(c.g)}${h(c.b)}`;
}

export function relativeLuminance(c: RgbColor): number {
  const lin = (channel: number) => {
    const s = channel / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
}

export function wcagContrastRatio(a: RgbColor, b: RgbColor): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

export const colorStudioTool: Tool = {
  id: 'color-studio',
  name: 'Contrast Checker',
  accepts: [],
  needs: 0,
  allowEmptyFiles: true,
  desc: 'Verify WCAG AA and AAA color legibility.',
  icon: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" opacity="0.25"/>',
  optionFields: [
    { type: 'text', key: 'foreground', label: 'Foreground color', defaultValue: '#0F172A', placeholder: '#0F172A' },
    { type: 'text', key: 'background', label: 'Background color', defaultValue: '#FAF8F5', placeholder: '#FAF8F5' }
  ],

  async run(_files, options) {
    throwIfAborted(options.signal);
    const fg = parseCssHexColor(String(options.values.foreground ?? '#0F172A'), 'foreground');
    const bg = parseCssHexColor(String(options.values.background ?? '#FAF8F5'), 'background');
    const fgHex = toHex(fg);
    const bgHex = toHex(bg);

    const ratio = wcagContrastRatio(fg, bg);
    const ratioRounded = Math.round(ratio * 100) / 100;
    const aaNormal = ratio >= 4.5;
    const aaLarge = ratio >= 3.0;
    const aaaNormal = ratio >= 7.0;
    const aaaLarge = ratio >= 4.5;

    const report = {
      foreground: fgHex,
      background: bgHex,
      contrastRatio: `${ratioRounded}:1`,
      wcag: { aaNormal, aaLarge, aaaNormal, aaaLarge }
    };

    const badge = (ok: boolean, label: string) =>
      `<span style="display:inline-block;padding:0.2rem 0.55rem;border-radius:4px;font-size:0.8rem;font-weight:600;background:${ok ? '#DCFCE7' : '#FEE2E2'};color:${ok ? '#166534' : '#991B1B'};">${escapeHtml(label)}: ${ok ? 'PASS' : 'FAIL'}</span>`;

    const previewHtml =
      `<div class="studio-preview">` +
      `<div style="padding:1.25rem;border-radius:8px;border:1px solid rgba(128,128,128,0.25);background:${escapeHtml(bgHex)};color:${escapeHtml(fgHex)};margin-bottom:0.75rem;">` +
      `<div style="font-size:1.5rem;font-weight:700;margin-bottom:0.35rem;">Contrast Ratio ${ratioRounded}:1</div>` +
      `<p style="margin:0;font-size:1rem;">The quick brown fox jumps over the lazy dog. (${escapeHtml(fgHex)} on ${escapeHtml(bgHex)})</p>` +
      `</div>` +
      `<div style="display:flex;flex-wrap:wrap;gap:0.5rem;">` +
      `${badge(aaNormal, 'AA Normal (4.5:1)')}${badge(aaLarge, 'AA Large (3:1)')}${badge(aaaNormal, 'AAA Normal (7:1)')}${badge(aaaLarge, 'AAA Large (4.5:1)')}` +
      `</div></div>`;

    const summary = `Contrast ${ratioRounded}:1 (${fgHex} on ${bgHex}) · AA Normal: ${aaNormal ? 'PASS' : 'FAIL'}`;
    const previewText = `${summary}\nAA Normal (>=4.5): ${aaNormal ? 'PASS' : 'FAIL'}\nAA Large (>=3.0): ${aaLarge ? 'PASS' : 'FAIL'}\nAAA Normal (>=7.0): ${aaaNormal ? 'PASS' : 'FAIL'}\nAAA Large (>=4.5): ${aaaLarge ? 'PASS' : 'FAIL'}`;

    return {
      summary,
      previewText,
      previewHtml,
      copyableItems: [`${ratioRounded}:1`, fgHex, bgHex],
      outputs: [
        {
          name: 'contrast-report.json',
          blob: new Blob([JSON.stringify(report, null, 2)], { type: 'application/json;charset=utf-8' })
        }
      ]
    };
  }
};
