import { describe, expect, it } from 'vitest';
import { heatmapLevel, heatmapRange, heatmapSeries } from './heatmapScale';

describe('heatmapSeries', () => {
  it('passes an array through, gaps and all', () => {
    const data = [22, null, 30];
    expect(heatmapSeries(data)).toBe(data);
    expect(heatmapSeries([])).toEqual([]);
  });

  it('reads anything that is not an array as an empty series', () => {
    // history_28d set to 5, or to an object, used to throw "series is not
    // iterable" in heatmapRange.
    for (const raw of [5, 'abc', { 0: 22, length: 1 }, null, undefined, true]) {
      expect(heatmapSeries(raw)).toEqual([]);
      expect(heatmapRange(heatmapSeries(raw))).toBeNull();
    }
  });
});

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
