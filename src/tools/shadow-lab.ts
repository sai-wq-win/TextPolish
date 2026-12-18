import { escapeHtml } from '../utils/format';
import { parseFiniteInRange } from '../utils/image-processing';
import { throwIfAborted } from '../utils/pdf-utils';
import { parseCssHexColor } from './color-studio';
import type { Tool } from './types';

export const shadowLabTool: Tool = {
  id: 'shadow-lab',
  name: 'Shadow Builder',
  accepts: [],
  needs: 0,
  allowEmptyFiles: true,
  desc: 'Build a CSS box-shadow with a live preview.',
  icon: '<rect x="4" y="4" width="14" height="14" rx="2"/><path d="M8 20h10a2 2 0 0 0 2-2V8"/>',
  optionFields: [
    { type: 'number', key: 'offsetX', label: 'Offset X (px)', defaultValue: '0' },
    { type: 'number', key: 'offsetY', label: 'Offset Y (px)', defaultValue: '12' },
    { type: 'number', key: 'blur', label: 'Blur radius (px)', defaultValue: '28', min: 0 },
    { type: 'number', key: 'spread', label: 'Spread radius (px)', defaultValue: '-4' },
    { type: 'text', key: 'color', label: 'Shadow color', defaultValue: '#0F172A' },
    { type: 'number', key: 'opacity', label: 'Opacity (0–1)', defaultValue: '0.18' },
    { type: 'checkbox', key: 'inset', label: 'Inset shadow', defaultValue: false }
  ],

  async run(_files, options) {
    throwIfAborted(options.signal);
    const x = Math.round(parseFiniteInRange(options.values.offsetX, 'offsetX', 'Offset X', -200, 200, 0));
    const y = Math.round(parseFiniteInRange(options.values.offsetY, 'offsetY', 'Offset Y', -200, 200, 12));
    const blur = Math.round(parseFiniteInRange(options.values.blur, 'blur', 'Blur', 0, 300, 28));
    const spread = Math.round(parseFiniteInRange(options.values.spread, 'spread', 'Spread', -100, 100, -4));
    const rgb = parseCssHexColor(String(options.values.color ?? '#0F172A'), 'color');
    const opacity = Math.round(parseFiniteInRange(options.values.opacity, 'opacity', 'Opacity', 0, 1, 0.18) * 100) / 100;
    const inset = options.values.inset === true;

    const shadowVal = `${inset ? 'inset ' : ''}${x}px ${y}px ${blur}px ${spread}px rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${opacity})`;
    const cssRule = `.elevated-card {\n  box-shadow: ${shadowVal};\n}\n`;

    const previewHtml =
      `<div class="studio-preview">` +
      `<div style="padding:2rem;background:#FAF8F5;border-radius:8px;display:flex;justify-content:center;margin-bottom:0.75rem;">` +
      `<div style="width:200px;height:96px;border-radius:10px;background:#FFFFFF;border:1px solid rgba(15,23,42,0.08);display:flex;align-items:center;justify-content:center;color:#0F172A;font-weight:600;box-shadow:${escapeHtml(shadowVal)};">Preview Card</div>` +
      `</div>` +
      `<pre style="margin:0;padding:0.65rem;border-radius:6px;background:rgba(128,128,128,0.1);overflow:auto;"><code>box-shadow: ${escapeHtml(shadowVal)};</code></pre>` +
      `</div>`;

    return {
      summary: `box-shadow: ${shadowVal}`,
      previewText: cssRule,
      previewHtml,
      copyableItems: [`box-shadow: ${shadowVal};`, shadowVal],
      outputs: [{ name: 'shadow.css', blob: new Blob([cssRule], { type: 'text/css;charset=utf-8' }) }]
    };
  }
};
