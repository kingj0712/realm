import { describe, expect, it } from 'vitest';
import { DAY_MS, HOUR_MS } from '../../hass/historySeries';
import {
  coveredSpan,
  labelsThatFit,
  minSpanFor,
  spanLabel,
  trendPaths,
  trendScale,
  trendWindow,
} from './trend';

const NOW = Date.UTC(2026, 11, 24, 12, 0, 0);

describe('trendScale', () => {
  it('is the band plus half a band each side, whatever the data does inside it', () => {
    const band = { lo: 12, hi: 18 };
    expect(trendScale({ lo: 14, hi: 14.1, band })).toEqual({ min: 9, max: 21 });
    expect(trendScale({ lo: 12.5, hi: 17, band })).toEqual({ min: 9, max: 21 });
  });

  it('grows only on the side the data left by', () => {
    const s = trendScale({ lo: 14, hi: 26, band: { lo: 12, hi: 18 } });
    expect(s.min).toBe(9);
    expect(s.max).toBeGreaterThan(26);
  });

  it('does not draw sensor noise as a mountain range', () => {
    const s = trendScale({ lo: 71.9, hi: 72.1, minSpan: 2 });
    expect(s.max - s.min).toBeGreaterThanOrEqual(2);
  });

  it('brings a single limit into view only when the data is near it', () => {
    const near = trendScale({ lo: 60, hi: 68, band: { lo: null, hi: 70 } });
    expect(near.max).toBeGreaterThan(70);
    const far = trendScale({ lo: 20, hi: 22, band: { lo: null, hi: 85 } });
    expect(far.max).toBeLessThan(30);
  });

  it('keeps a limit in view that the whole trace has passed', () => {
    // 12.4 in of water over a limit of 10: without it the red line had nothing to be
    // over.
    const past = trendScale({ lo: 11.4, hi: 13.5, band: { lo: null, hi: 10 } });
    expect(past.min).toBeLessThanOrEqual(10);
    const under = trendScale({ lo: 18, hi: 24, band: { lo: 25, hi: null } });
    expect(under.max).toBeGreaterThanOrEqual(25);
  });

  it('invents no room below zero for a reading that has none', () => {
    expect(trendScale({ lo: 0, hi: 0.4, minSpan: 1 }).min).toBe(0);
    expect(trendScale({ lo: -3, hi: 4 }).min).toBeLessThan(-3);
  });

  it('never has a height of zero', () => {
    const s = trendScale({ lo: 5, hi: 5 });
    expect(s.max).toBeGreaterThan(s.min);
  });

  it('knows a least span by unit', () => {
    expect(minSpanFor('\u00b0F', 72)).toBe(2);
    expect(minSpanFor('%', 40)).toBe(10);
    expect(minSpanFor('psi', 14)).toBeCloseTo(0.7);
  });
});

describe('trendPaths', () => {
  const buckets = 4;
  const window = trendWindow(NOW, 4 * HOUR_MS, buckets);
  const scale = { min: 0, max: 10 };
  const p = (i: number, v: number) => ({ t: window.start + i * window.bucketMs, v });

  it('ends on the right edge, at now', () => {
    const { line, end } = trendPaths([p(0, 0), p(1, 5), p(2, 10), p(3, 5)], window, scale);
    expect(line).toBe('M25,100L50,50L75,0L100,50');
    expect(end).toEqual({ x: 100, y: 50 });
  });

  it('leaves a hole where there is no data, in the line and in the area', () => {
    const { line, area } = trendPaths([p(0, 5), p(3, 5)], window, scale);
    expect(line.match(/M/g)).toHaveLength(2);
    expect(area.match(/Z/g)).toHaveLength(2);
  });

  it('puts no dot at now when the entity went quiet earlier', () => {
    expect(trendPaths([p(0, 5), p(1, 5)], window, scale).end).toBeNull();
  });

  it('keeps a value off the scale inside the plot', () => {
    expect(trendPaths([p(2, 50), p(3, -9)], window, scale).line).toBe('M75,0L100,100');
  });

  it('draws nothing from nothing', () => {
    expect(trendPaths([], window, scale)).toEqual({ line: '', area: '', end: null });
  });
});

describe('labelsThatFit', () => {
  const warn = (at: number) => ({ at, status: 'warn' as const });
  const alarm = (at: number) => ({ at, status: 'alarm' as const });

  it('prints every number that has a line of its own', () => {
    expect(labelsThatFit([warn(60), alarm(20)], 60)).toEqual([0, 1]);
  });

  it('gives way to the warn limit when two would touch', () => {
    expect(labelsThatFit([alarm(20), warn(35)], 60)).toEqual([1]);
    // The same two limits in a taller plot.
    expect(labelsThatFit([alarm(20), warn(35)], 140)).toEqual([0, 1]);
  });

  it('prints one number for two limits at the same value', () => {
    expect(labelsThatFit([warn(50), alarm(50)], 1000)).toEqual([0]);
  });
});

describe('coveredSpan', () => {
  const window = trendWindow(NOW, 30 * DAY_MS, 120);

  it('is the whole window when the data nearly fills it', () => {
    expect(coveredSpan([{ t: window.start + DAY_MS, v: 1 }], window)).toBe(30 * DAY_MS);
  });

  it('is what the recorder has when it has less, and says so', () => {
    const span = coveredSpan([{ t: window.end - 10 * DAY_MS, v: 1 }], window);
    expect(spanLabel(span)).toBe('10 d');
  });

  it('names spans', () => {
    expect(spanLabel(DAY_MS)).toBe('24 h');
    expect(spanLabel(HOUR_MS / 2)).toBe('30 min');
  });
});
