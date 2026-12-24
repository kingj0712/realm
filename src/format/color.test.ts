import { describe, expect, it } from 'vitest';
import { hsToRgb, rgbToHs } from './color';

describe('hsToRgb', () => {
  it('gives the pure hues at full saturation', () => {
    expect(hsToRgb(0, 100)).toEqual([255, 0, 0]);
    expect(hsToRgb(60, 100)).toEqual([255, 255, 0]);
    expect(hsToRgb(120, 100)).toEqual([0, 255, 0]);
    expect(hsToRgb(240, 100)).toEqual([0, 0, 255]);
    expect(hsToRgb(360, 100)).toEqual([255, 0, 0]);
  });

  it('is white at zero saturation whatever the hue', () => {
    expect(hsToRgb(0, 0)).toEqual([255, 255, 255]);
    expect(hsToRgb(200, 0)).toEqual([255, 255, 255]);
  });

  it('keeps a pastel pastel', () => {
    // Half-saturated blue: the old full-saturation redraw gave [0, 0, 255].
    expect(hsToRgb(240, 50)).toEqual([128, 128, 255]);
  });

  it('clamps saturation and wraps hue', () => {
    expect(hsToRgb(0, 150)).toEqual([255, 0, 0]);
    expect(hsToRgb(0, -20)).toEqual([255, 255, 255]);
    expect(hsToRgb(-120, 100)).toEqual(hsToRgb(240, 100));
    expect(hsToRgb(480, 100)).toEqual(hsToRgb(120, 100));
  });
});

describe('rgbToHs', () => {
  it('reads hue and saturation from the demo accent light', () => {
    // rgb_color [255, 128, 64] in MockHass.
    const [h, s] = rgbToHs(255, 128, 64);
    expect(h).toBeCloseTo(20.1, 1);
    expect(s).toBeCloseTo(74.9, 1);
  });

  it('reports white and gray as zero saturation, not as red', () => {
    expect(rgbToHs(255, 255, 255)).toEqual([0, 0]);
    expect(rgbToHs(128, 128, 128)).toEqual([0, 0]);
    expect(rgbToHs(0, 0, 0)).toEqual([0, 0]);
  });

  it('round-trips through hsToRgb', () => {
    const colors: Array<[number, number, number]> = [
      [255, 128, 64],
      [128, 128, 255],
      [255, 0, 0],
      [0, 255, 200],
      [255, 228, 205],
    ];
    for (const [r, g, b] of colors) {
      const [h, s] = rgbToHs(r, g, b);
      expect(hsToRgb(h, s)).toEqual([r, g, b]);
    }
  });
});
