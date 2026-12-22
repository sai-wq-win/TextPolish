import { describe, expect, it } from 'vitest';
import { clampRectToViewport } from './overlays';

describe('editorial overlays geometry', () => {
  it('clamps popover coordinates inside viewport edges on narrow mobile screens', () => {
    expect(clampRectToViewport(-40, 10, 200, 100, 390, 844, 12)).toEqual({ left: 12, top: 12 });
    expect(clampRectToViewport(300, 800, 200, 120, 390, 844, 12)).toEqual({ left: 178, top: 712 });
  });

  it('preserves valid coordinates within viewport bounds', () => {
    expect(clampRectToViewport(100, 120, 240, 180, 1440, 900, 12)).toEqual({ left: 100, top: 120 });
  });

  it('handles popovers taller or wider than the viewport safely at padding floor', () => {
    expect(clampRectToViewport(50, 50, 420, 900, 390, 844, 12)).toEqual({ left: 12, top: 12 });
  });
});
