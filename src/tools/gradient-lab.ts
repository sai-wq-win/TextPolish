import { escapeHtml } from '../utils/format';
import { parseFiniteInRange } from '../utils/image-processing';
import { throwIfAborted } from '../utils/pdf-utils';
import { parseCssHexColor, toHex } from './color-studio';
import type { Tool } from './types';

export const gradientLabTool: Tool = {
  id: 'gradient-lab',
  name: 'Gradient Builder',
  accepts: [],
  needs: 0,
  allowEmptyFiles: true,
  desc: 'Compose smooth linear CSS gradients.',
  icon: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 15l6-6 4 4 8-8"/>',
  optionFields: [
    {
      type: 'select',
      key: 'gradientType',
      label: 'Gradient type',
      defaultValue: 'linear',
      choices: [
        { value: 'linear', label: 'Linear' },
        { value: 'radial', label: 'Radial' }
      ]
    },
    { type: 'number', key: 'angle', label: 'Angle (0–360 deg)', defaultValue: '135' },
    { type: 'text', key: 'stop1', label: 'Start color', defaultValue: '#1E3A8A', placeholder: '#1E3A8A' },
    { type: 'text', key: 'stop2', label: 'End color', defaultValue: '#0EA5E9', placeholder: '#0EA5E9' },
    { type: 'text', key: 'stop3', label: 'Optional middle color', defaultValue: '', placeholder: 'Optional #hex' }
  ],

  async run(_files, options) {
    throwIfAborted(options.signal);
    const gradientType = String(options.values.gradientType ?? 'linear') === 'radial' ? 'radial' : 'linear';
    const angle = Math.round(parseFiniteInRange(options.values.angle, 'angle', 'Angle', 0, 360, 135));
    const c1 = toHex(parseCssHexColor(String(options.values.stop1 ?? '#1E3A8A'), 'stop1'));
    const c2 = toHex(parseCssHexColor(String(options.values.stop2 ?? '#0EA5E9'), 'stop2'));
    const rawMid = String(options.values.stop3 ?? '').trim();
    const stops = rawMid ? [c1, toHex(parseCssHexColor(rawMid, 'stop3')), c2] : [c1, c2];

    const cssValue =
      gradientType === 'radial'
        ? `radial-gradient(circle, ${stops.join(', ')})`
        : `linear-gradient(${angle}deg, ${stops.join(', ')})`;
    const cssRule = `.gradient-surface {\n  background: ${cssValue};\n}\n`;

    const previewHtml =
      `<div class="studio-preview">` +
      `<div style="height:140px;border-radius:8px;border:1px solid rgba(128,128,128,0.25);background:${escapeHtml(cssValue)};margin-bottom:0.75rem;"></div>` +
      `<pre style="margin:0;padding:0.65rem;border-radius:6px;background:rgba(128,128,128,0.1);overflow:auto;"><code>background: ${escapeHtml(cssValue)};</code></pre>` +
      `</div>`;

    return {
      summary: `Generated ${gradientType} gradient (${stops.join(' → ')})`,
      previewText: cssRule,
      previewHtml,
      copyableItems: [`background: ${cssValue};`, cssValue],
      outputs: [{ name: 'gradient.css', blob: new Blob([cssRule], { type: 'text/css;charset=utf-8' }) }]
    };
  }
};
