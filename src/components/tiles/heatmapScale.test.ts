import { describe, expect, it } from 'vitest';
import { heatmapLevel, heatmapRange } from './heatmapScale';

describe('heatmapRange', () => {
  it('spans the data, not zero to max', () => {
    // The demo series runs 22 to 45. The floor used to be forced to 0.
    expect(heatmapRange([22, 27, 45, 31])).toEqual({ min: 22, max: 45 });
  });

  it('handles negative values', () => {
    expect(heatmapRange([-4, 3, -9])).toEqual({ min: -9, max: 3 });
  });

  it('skips gaps instead of reading them as zero', () => {
    expect(heatmapRange([22, null, Number.NaN, 'x', undefined, 30])).toEqual({ min: 22, max: 30 });
  });

  it('returns null when nothing is usable', () => {
    expect(heatmapRange([])).toBeNull();
    expect(heatmapRange([null, Number.NaN])).toBeNull();
  });
});

describe('heatmapLevel', () => {
  const range = { min: 22, max: 45 };

  it('puts the min at 0 and the max at 1', () => {
    expect(heatmapLevel(22, range)).toBe(0);
    expect(heatmapLevel(45, range)).toBe(1);
    expect(heatmapLevel(33.5, range)).toBeCloseTo(0.5);
  });

  it('clamps values outside the range', () => {
    expect(heatmapLevel(10, range)).toBe(0);
    expect(heatmapLevel(60, range)).toBe(1);
  });

  it('gives a flat series the middle of the ramp', () => {
    expect(heatmapLevel(30, { min: 30, max: 30 })).toBe(0.5);
  });
});
