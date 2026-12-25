import { describe, expect, it } from 'vitest';
import { cssAnimationGeneratorTool, generateCssAnimation } from './css-animation-generator';

describe('css-animation-generator', () => {
  it('generates fade keyframes', () => {
    const r = generateCssAnimation({ preset: 'fade', duration: 1, easing: 'ease', repeatCount: 1, name: 'fadeIn', prefersReducedMotion: false });
    expect(r.css).toContain('@keyframes fadeIn');
    expect(r.css).toContain('opacity: 0');
    expect(r.css).toContain('opacity: 1');
    expect(r.className).toBe('animate-fadeIn');
  });

  it('generates slide keyframes', () => {
    const r = generateCssAnimation({ preset: 'slide', duration: 1, easing: 'ease', repeatCount: 1, name: 'slideIn', prefersReducedMotion: false });
    expect(r.css).toContain('@keyframes slideIn');
    expect(r.css).toContain('translateX');
  });

  it('applies easing and duration', () => {
    const r = generateCssAnimation({ preset: 'spin', duration: 2, easing: 'linear', repeatCount: 'infinite', name: 'spin', prefersReducedMotion: false });
    expect(r.css).toContain('animation: spin 2s linear infinite both');
  });

  it('respects prefers-reduced-motion', () => {
    const r = generateCssAnimation({ preset: 'spin', duration: 1, easing: 'ease', repeatCount: 1, name: 'spin', prefersReducedMotion: true });
    expect(r.css).toContain('animation: none !important');
    expect(r.reducedMotionNote).toContain('prefers-reduced-motion');
  });

  it('custom preset generates default keyframes', () => {
    const r = generateCssAnimation({ preset: 'custom', duration: 1, easing: 'ease-in-out', repeatCount: 3, name: 'custom', prefersReducedMotion: false });
    expect(r.css).toContain('@keyframes custom');
    expect(r.css).toContain('animation: custom 1s ease-in-out 3 both');
  });

  it('tool.run produces a css output file', async () => {
    const result = await cssAnimationGeneratorTool.run([], {
      values: { preset: 'pulse', duration: '1', easing: 'ease', repeatCount: '1', name: 'pulse' },
      signal: undefined
    });
    expect(result.outputs.length).toBe(1);
    expect(result.outputs[0].name).toBe('animation.css');
    expect(result.previewText).toContain('@keyframes');
  });

  it('honours abort signal', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(cssAnimationGeneratorTool.run([], { values: { preset: 'fade', duration: '1', easing: 'ease', repeatCount: '1', name: 'x' }, signal: controller.signal }))
      .rejects.toThrow(/Abort|Cancelled/);
  });
});
