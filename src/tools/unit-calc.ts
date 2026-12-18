import { escapeHtml } from '../utils/format';
import { parseFiniteInRange } from '../utils/image-processing';
import { throwIfAborted } from '../utils/pdf-utils';
import type { Tool } from './types';

export type CssLengthUnit = 'px' | 'rem' | 'em' | 'pt' | 'mm' | 'cm' | 'in';

export function convertCssUnits(
  value: number,
  fromUnit: CssLengthUnit,
  rootFontSizePx = 16,
  dpi = 96
): Record<CssLengthUnit, number> {
  let px: number;
  switch (fromUnit) {
    case 'px':
      px = value;
      break;
    case 'rem':
    case 'em':
      px = value * rootFontSizePx;
      break;
    case 'in':
      px = value * dpi;
      break;
    case 'pt':
      px = (value * dpi) / 72;
      break;
    case 'cm':
      px = (value * dpi) / 2.54;
      break;
    case 'mm':
      px = (value * dpi) / 25.4;
      break;
  }

  const round4 = (n: number) => Math.round(n * 10000) / 10000;
  return {
    px: round4(px),
    rem: round4(px / rootFontSizePx),
    em: round4(px / rootFontSizePx),
    pt: round4((px * 72) / dpi),
    mm: round4((px * 25.4) / dpi),
    cm: round4((px * 2.54) / dpi),
    in: round4(px / dpi)
  };
}

export const unitCalcTool: Tool = {
  id: 'unit-calc',
  name: 'Unit Converter',
  accepts: [],
  needs: 0,
  allowEmptyFiles: true,
  desc: 'Convert px, rem, pt, and mm instantly.',
  icon: '<path d="M21 6H3a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h18a1 1 0 0 0 1-1V7a1 1 0 0 0-1-1z"/><path d="M6 6v4M10 6v2M14 6v4M18 6v2"/>',
  optionFields: [
    { type: 'number', key: 'value', label: 'Value', defaultValue: '24' },
    {
      type: 'select',
      key: 'fromUnit',
      label: 'From unit',
      defaultValue: 'px',
      choices: [
        { value: 'px', label: 'px (pixels)' },
        { value: 'rem', label: 'rem (root em)' },
        { value: 'em', label: 'em' },
        { value: 'pt', label: 'pt (points)' },
        { value: 'mm', label: 'mm (millimeters)' },
        { value: 'cm', label: 'cm (centimeters)' },
        { value: 'in', label: 'in (inches)' }
      ]
    },
    { type: 'number', key: 'rootFontSize', label: 'Root font size (px)', defaultValue: '16', min: 1 }
  ],

  async run(_files, options) {
    throwIfAborted(options.signal);
    const val = parseFiniteInRange(options.values.value, 'value', 'Value', -1_000_000, 1_000_000, 24);
    const unit = String(options.values.fromUnit ?? 'px') as CssLengthUnit;
    const rootPx = parseFiniteInRange(options.values.rootFontSize, 'rootFontSize', 'Root font size', 1, 256, 16);

    const converted = convertCssUnits(val, unit, rootPx, 96);
    const entries = Object.entries(converted) as Array<[CssLengthUnit, number]>;
    const lines = entries.map(([u, n]) => `${n}${u}`);

    const rowsHtml = entries
      .map(
        ([u, n]) =>
          `<tr><td style="padding:0.35rem 0.6rem;font-weight:600;">${escapeHtml(u)}</td><td style="padding:0.35rem 0.6rem;"><code>${n}${escapeHtml(u)}</code></td></tr>`
      )
      .join('');

    const summary = `${val}${unit} = ${converted.px}px / ${converted.rem}rem / ${converted.pt}pt / ${converted.mm}mm`;
    return {
      summary,
      previewText: `${summary}\n\n${lines.join('\n')}`,
      previewHtml: `<div class="studio-preview"><table style="width:100%;border-collapse:collapse;">${rowsHtml}</table></div>`,
      copyableItems: lines,
      outputs: [
        {
          name: 'unit-conversion.json',
          blob: new Blob([JSON.stringify({ input: { value: val, unit, rootFontSizePx: rootPx }, converted }, null, 2)], {
            type: 'application/json;charset=utf-8'
          })
        }
      ]
    };
  }
};
