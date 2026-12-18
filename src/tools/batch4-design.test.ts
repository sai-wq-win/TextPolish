import { describe, expect, it } from 'vitest';
import { colorStudioTool, wcagContrastRatio, parseCssHexColor } from './color-studio';
import { gradientLabTool } from './gradient-lab';
import { qrStudioTool } from './qr-studio';
import { shadowLabTool } from './shadow-lab';
import { typeScaleTool, generateTypeScale } from './type-scale';
import { unitCalcTool, convertCssUnits } from './unit-calc';
import { codeMinifyTool, minifyCss, minifyHtml } from './code-minify';
import { encodeQrMatrix, renderQrSvg } from '../utils/qr-encoder';

describe('Batch 4: Design tools', () => {
  it('computes exact WCAG 2.1 contrast ratios and rejects invalid colors', async () => {
    expect(wcagContrastRatio(parseCssHexColor('#000000'), parseCssHexColor('#FFFFFF'))).toBeCloseTo(21, 5);
    const res = await colorStudioTool.run([], { values: { foreground: '#0F172A', background: '#FAF8F5' } });
    expect(res.summary).toContain('AA Normal: PASS');
    expect(res.copyableItems?.[1]).toBe('#0F172A');

    await expect(colorStudioTool.run([], { values: { foreground: 'not-a-color', background: '#FFF' } })).rejects.toThrow(/Invalid color/i);
  });

  it('builds linear and radial gradients with optional middle stop', async () => {
    const res = await gradientLabTool.run([], {
      values: { gradientType: 'linear', angle: '90', stop1: '#111111', stop2: '#EEEEEE', stop3: '#888888' }
    });
    expect(res.previewText).toContain('linear-gradient(90deg, #111111, #888888, #EEEEEE)');
    expect(res.outputs[0].name).toBe('gradient.css');
  });

  it('encodes QR matrices (V1..V10) and renders valid SVG with finder patterns', async () => {
    const qr = encodeQrMatrix('https://sai-wq-win.github.io/TextPolish/', 'M');
    expect(qr.version).toBeGreaterThanOrEqual(2);
    expect(qr.size).toBe(qr.version * 4 + 17);
    // Top-left finder center (3,3) is always dark
    expect(qr.modules[3][3]).toBe(true);
    const svg = renderQrSvg(qr, { fgColor: '#112233', bgColor: '#FFFFFF' });
    expect(svg).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toContain('#112233');

    const res = await qrStudioTool.run([], { values: { textInput: 'Hello QR', ecc: 'H' } });
    expect(res.outputs[0].name).toBe('qr-code.svg');
    expect(await res.outputs[0].blob.text()).toContain('<svg');

    await expect(qrStudioTool.run([], { values: { textInput: '' } })).rejects.toThrow(/Enter text/i);
  });

  it('builds CSS box-shadow with optional inset', async () => {
    const res = await shadowLabTool.run([], {
      values: { offsetX: '2', offsetY: '8', blur: '20', spread: '0', color: '#000000', opacity: '0.25', inset: true }
    });
    expect(res.previewText).toContain('box-shadow: inset 2px 8px 20px 0px rgba(0, 0, 0, 0.25);');
  });

  it('generates modular type scales in px and rem', async () => {
    const steps = generateTypeScale(16, 1.25, 1, 2);
    expect(steps.map(s => s.token)).toEqual(['xl', 'lg', 'base', 'sm']);
    expect(steps.find(s => s.token === 'base')?.px).toBe(16);

    const res = await typeScaleTool.run([], { values: { baseSize: '16', ratio: '1.25', outputFormat: 'css' } });
    expect(res.previewText).toContain('--text-base: 1rem;');
  });

  it('converts CSS and print length units accurately', async () => {
    const conv = convertCssUnits(1, 'in', 16, 96);
    expect(conv.px).toBe(96);
    expect(conv.rem).toBe(6);
    expect(conv.pt).toBe(72);
    expect(conv.mm).toBeCloseTo(25.4, 3);

    const res = await unitCalcTool.run([], { values: { value: '32', fromUnit: 'px', rootFontSize: '16' } });
    expect(res.summary).toContain('2rem');
  });

  it('minifies CSS and HTML safely while preserving strings and <pre> blocks', async () => {
    const cssIn = '/* note */ .card { color: red; content: "a  b"; }';
    expect(minifyCss(cssIn)).toBe('.card{color:red;content:"a  b"}');
    expect(minifyCss('/*! keep */ .a { margin: 0; }', true)).toBe('/*! keep */.a{margin:0}');

    const htmlIn = '<div> <!-- comment --> <p>Hello   world</p> <pre>  keep   spaces  </pre> </div>';
    expect(minifyHtml(htmlIn)).toBe('<div><p>Hello world</p><pre>  keep   spaces  </pre></div>');

    const res = await codeMinifyTool.run([], { values: { codeInput: cssIn, language: 'css' } });
    expect(res.previewText).toBe('.card{color:red;content:"a  b"}');
    expect(res.outputs[0].name).toBe('minified.css');
  });
});
