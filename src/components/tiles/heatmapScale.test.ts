import { describe, expect, it } from 'vitest';
import type { DayValue } from './dailyValues';
import { heatmapLevel, heatmapRange } from './heatmapScale';

// One value a day, today last.
const daysOf = (...values: (number | null)[]): DayValue[] =>
  values.map((value, i) => ({
    from: i,
    value,
    byNow: null,
    lo: null,
    hi: null,
    today: i === values.length - 1,
  }));

describe('heatmapRange', () => {
  it('spans the data, not zero to max', () => {
    // The demo series runs 22 to 45. The floor used to be forced to 0.
    expect(heatmapRange(daysOf(22, 27, 45, 31))).toEqual({ min: 22, max: 45 });
    expect(heatmapRange(daysOf(-4, 3, -9, 1))).toEqual({ min: -9, max: 3 });
  });

  it('does not begin with the first hour of today', () => {
    // At two in the morning: 16 litres, and every other day in the upper half of the ramp.
    const range = heatmapRange(daysOf(160, 380, 260, 16))!;
    expect(range).toEqual({ min: 160, max: 380 });
    expect(heatmapLevel(16, range)).toBe(0);
    // It is the highest as soon as it is, and all there is on the first day.
    expect(heatmapRange(daysOf(160, 380, 260, 400))).toEqual({ min: 160, max: 400 });
    expect(heatmapRange(daysOf(16))).toEqual({ min: 16, max: 16 });
  });

  it('has one color for days that read the same', () => {
    const print = (v: number) => v.toFixed(1);
    const range = heatmapRange(daysOf(10.01, 10.04, 9.98, 8.7), print)!;
    expect(range).toEqual({ min: 10.04, max: 10.04 });
    expect(heatmapLevel(9.98, range)).toBe(0.5);
  });

  it('skips gaps instead of reading them as zero', () => {
    expect(heatmapRange(daysOf(22, null, 30, null))).toEqual({ min: 22, max: 30 });
    expect(heatmapRange(daysOf(null, null))).toBeNull();
    expect(heatmapRange([])).toBeNull();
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
