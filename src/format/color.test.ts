import { describe, expect, it } from 'vitest';
import { contrast, hsToRgb, lampColor, rgbToHs, visibleOnPane, type Rgb } from './color';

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

describe('lampColor', () => {
  const PANE: Rgb = [20, 23, 27];

  it('uses the color a light reports, and none for one that reports none', () => {
    expect(lampColor({ attributes: { rgb_color: [255, 128, 64] } })).toBe('rgb(255, 128, 64)');
    expect(lampColor({ attributes: { hs_color: [120, 100] } })).toBe('rgb(0, 255, 0)');
    expect(lampColor({ attributes: { brightness: 120 } })).toBeUndefined();
    expect(lampColor({ attributes: { rgb_color: null, hs_color: 'red' } })).toBeUndefined();
  });

  it('lifts a deep color until a lit lamp stands out from the pane', () => {
    expect(contrast([0, 0, 255], PANE)).toBeLessThan(3);
    expect(contrast(visibleOnPane([0, 0, 255]), PANE)).toBeGreaterThanOrEqual(3);
    expect(contrast(visibleOnPane([0, 0, 0]), PANE)).toBeGreaterThanOrEqual(3);
    expect(visibleOnPane([255, 255, 255])).toEqual([255, 255, 255]);
  });
});
