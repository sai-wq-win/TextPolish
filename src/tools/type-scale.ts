import { escapeHtml } from '../utils/format';
import { parseFiniteInRange } from '../utils/image-processing';
import { throwIfAborted } from '../utils/pdf-utils';
import type { Tool } from './types';

export interface TypeScaleStep {
  token: string;
  px: number;
  rem: number;
}

const STEP_LABELS: Record<number, string> = {
  [-2]: 'xs',
  [-1]: 'sm',
  0: 'base',
  1: 'lg',
  2: 'xl',
  3: '2xl',
  4: '3xl',
  5: '4xl',
  6: '5xl',
  7: '6xl'
};

export function generateTypeScale(basePx: number, ratio: number, stepsDown = 2, stepsUp = 5): TypeScaleStep[] {
  const out: TypeScaleStep[] = [];
  for (let i = -stepsDown; i <= stepsUp; i++) {
    const px = Math.round(basePx * ratio ** i * 100) / 100;
    const rem = Math.round((px / 16) * 1000) / 1000;
    const token = STEP_LABELS[i] ?? (i < 0 ? `n${Math.abs(i)}` : `${i}xl`);
    out.push({ token, px, rem });
  }
  return out.reverse();
}

export const typeScaleTool: Tool = {
  id: 'type-scale',
  name: 'Type Scale',
  accepts: [],
  needs: 0,
  allowEmptyFiles: true,
  desc: 'Generate modular typographic hierarchies.',
  icon: '<polyline points="4 7 4 4 20 4 20 7"/><line x1="9" y1="20" x2="15" y2="20"/><line x1="12" y1="4" x2="12" y2="20"/>',
  optionFields: [
    { type: 'number', key: 'baseSize', label: 'Base font size (px)', defaultValue: '16', min: 8 },
    {
      type: 'select',
      key: 'ratio',
      label: 'Modular ratio',
      defaultValue: '1.25',
      choices: [
        { value: '1.125', label: '1.125 — Major Second' },
        { value: '1.2', label: '1.200 — Minor Third' },
        { value: '1.25', label: '1.250 — Major Third' },
        { value: '1.333', label: '1.333 — Perfect Fourth' },
        { value: '1.414', label: '1.414 — Augmented Fourth' },
        { value: '1.5', label: '1.500 — Perfect Fifth' },
        { value: '1.618', label: '1.618 — Golden Ratio' }
      ]
    },
    {
      type: 'select',
      key: 'outputFormat',
      label: 'Output format',
      defaultValue: 'css',
      choices: [
        { value: 'css', label: 'CSS custom properties' },
        { value: 'json', label: 'JSON' },
        { value: 'txt', label: 'Plain text' }
      ]
    }
  ],

  async run(_files, options) {
    throwIfAborted(options.signal);
    const basePx = parseFiniteInRange(options.values.baseSize, 'baseSize', 'Base font size', 8, 64, 16);
    const ratio = parseFiniteInRange(options.values.ratio, 'ratio', 'Ratio', 1.05, 3, 1.25);
    const fmt = String(options.values.outputFormat ?? 'css');

    const steps = generateTypeScale(basePx, ratio);
    const lines = steps.map(s => `--text-${s.token}: ${s.rem}rem; /* ${s.px}px */`);

    let outText: string;
    let ext: string;
    let mime: string;
    if (fmt === 'json') {
      outText = JSON.stringify({ basePx, ratio, steps }, null, 2);
      ext = 'json';
      mime = 'application/json;charset=utf-8';
    } else if (fmt === 'txt') {
      outText = steps.map(s => `${s.token}: ${s.px}px (${s.rem}rem)`).join('\n');
      ext = 'txt';
      mime = 'text/plain;charset=utf-8';
    } else {
      outText = `:root {\n${lines.map(l => `  ${l}`).join('\n')}\n}\n`;
      ext = 'css';
      mime = 'text/css;charset=utf-8';
    }

    const previewRows = steps
      .map(
        s =>
          `<div style="display:flex;align-items:baseline;justify-content:space-between;gap:1rem;padding:0.35rem 0;border-bottom:1px solid rgba(128,128,128,0.16);">` +
          `<span style="font-size:${Math.min(44, s.px)}px;line-height:1.2;font-weight:600;">Aa ${escapeHtml(s.token)}</span>` +
          `<code style="font-size:0.8rem;opacity:0.8;">${s.px}px · ${s.rem}rem</code>` +
          `</div>`
      )
      .join('');

    const summary = `Type scale (${basePx}px × ${ratio}, ${steps.length} steps)`;
    return {
      summary,
      previewText: outText,
      previewHtml: `<div class="studio-preview">${previewRows}</div>`,
      copyableItems: steps.map(s => `${s.rem}rem`),
      outputs: [{ name: `type-scale.${ext}`, blob: new Blob([outText], { type: mime }) }]
    };
  }
};
