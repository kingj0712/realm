import { describe, expect, it } from 'vitest';
import {
  HOUR_MS,
  MINUTE_MS,
  insertPoint,
  lastIndexAtOrBefore,
  mergeSeries,
  parseNumericState,
  resample,
  startOfLocalDay,
  summarize,
  toSegments,
  trimSeries,
  type RawPoint,
} from './historySeries';

// Shorthand: p(3, '21') is the state "21" taking effect at hour 3.
const p = (hours: number, s: string): RawPoint => ({ t: hours * HOUR_MS, s });

describe('parseNumericState', () => {
  it('reads plain numbers', () => {
    expect(parseNumericState('21.4')).toBe(21.4);
    expect(parseNumericState(' -3 ')).toBe(-3);
    expect(parseNumericState('0')).toBe(0);
  });

  it('treats everything else as no value', () => {
    for (const state of ['unavailable', 'unknown', 'on', '', '   ', 'NaN', 'Infinity']) {
      expect(parseNumericState(state)).toBeNull();
    }
  });

  it('does not read a timestamp as its year', () => {
    // parseFloat would say 2026 here.
    expect(parseNumericState('2026-12-24T10:00:00+00:00')).toBeNull();
    expect(parseNumericState('12 kWh')).toBeNull();
  });

  it('does not chart hex, binary or octal text', () => {
    // Number() reads these as 26, 5 and 15.
    for (const state of ['0x1A', '0b101', '0o17']) {
      expect(parseNumericState(state)).toBeNull();
    }
    // Exponent notation is a real reading and stays one.
    expect(parseNumericState('1e-05')).toBe(0.00001);
  });
});

describe('lastIndexAtOrBefore', () => {
  const series = [p(1, 'a'), p(2, 'b'), p(4, 'c')];

  it('finds the point in effect at a time', () => {
    expect(lastIndexAtOrBefore(series, 0.5 * HOUR_MS)).toBe(-1);
    expect(lastIndexAtOrBefore(series, 1 * HOUR_MS)).toBe(0);
    expect(lastIndexAtOrBefore(series, 3 * HOUR_MS)).toBe(1);
    expect(lastIndexAtOrBefore(series, 99 * HOUR_MS)).toBe(2);
    expect(lastIndexAtOrBefore([], 0)).toBe(-1);
  });
});

describe('mergeSeries', () => {
  it('unions two series in time order', () => {
    const merged = mergeSeries([p(1, 'a'), p(3, 'c')], [p(2, 'b'), p(4, 'd')]);
    expect(merged).toEqual([p(1, 'a'), p(2, 'b'), p(3, 'c'), p(4, 'd')]);
  });

  it('lets the incoming point win on the same timestamp', () => {
    expect(mergeSeries([p(1, 'a'), p(2, 'x')], [p(2, 'b')])).toEqual([p(1, 'a'), p(2, 'b')]);
  });

  it('drops a point that repeats the state before it', () => {
    // The (2, 'a') row is what HA sends as "state at window start".
    expect(mergeSeries([p(1, 'a'), p(3, 'b')], [p(2, 'a'), p(3, 'b')])).toEqual([p(1, 'a'), p(3, 'b')]);
  });

  it('collapses a replacement that now repeats its neighbor', () => {
    expect(mergeSeries([p(1, 'a'), p(2, 'b'), p(3, 'c')], [p(2, 'a')])).toEqual([p(1, 'a'), p(3, 'c')]);
  });

  it('fills in a state the live stream missed', () => {
    const merged = mergeSeries([p(1, 'on'), p(5, 'on')], [p(1, 'on'), p(3, 'off'), p(5, 'on')]);
    expect(merged).toEqual([p(1, 'on'), p(3, 'off'), p(5, 'on')]);
  });

  it('sorts an unsorted incoming list', () => {
    expect(mergeSeries([], [p(3, 'c'), p(1, 'a'), p(2, 'b')])).toEqual([p(1, 'a'), p(2, 'b'), p(3, 'c')]);
  });

  it('returns the same array when nothing changed', () => {
    const existing = [p(1, 'a'), p(3, 'b')];
    expect(mergeSeries(existing, [])).toBe(existing);
    expect(mergeSeries(existing, [p(1, 'a'), p(2, 'a'), p(3, 'b')])).toBe(existing);
  });

  it('does not mutate its inputs', () => {
    const existing = [p(1, 'a')];
    const incoming = [p(3, 'c'), p(2, 'b')];
    mergeSeries(existing, incoming);
    expect(existing).toEqual([p(1, 'a')]);
    expect(incoming).toEqual([p(3, 'c'), p(2, 'b')]);
  });
});

describe('insertPoint', () => {
  it('appends a newer point', () => {
    const series = [p(1, 'a')];
    const next = insertPoint(series, p(2, 'b'));
    expect(next).toEqual([p(1, 'a'), p(2, 'b')]);
    expect(series).toEqual([p(1, 'a')]);
  });

  it('starts an empty series', () => {
    expect(insertPoint([], p(1, 'a'))).toEqual([p(1, 'a')]);
  });

  it('ignores a newer point with the same state', () => {
    const series = [p(1, 'a')];
    expect(insertPoint(series, p(2, 'a'))).toBe(series);
  });

  it('puts an out-of-order point where it belongs', () => {
    expect(insertPoint([p(1, 'a'), p(3, 'c')], p(2, 'b'))).toEqual([p(1, 'a'), p(2, 'b'), p(3, 'c')]);
  });

  it('replaces a point with the same timestamp', () => {
    expect(insertPoint([p(1, 'a'), p(2, 'b')], p(2, 'c'))).toEqual([p(1, 'a'), p(2, 'c')]);
  });
});

describe('trimSeries', () => {
  const series = [p(1, 'a'), p(2, 'b'), p(4, 'c'), p(6, 'd')];

  it('keeps the newest point before the cutoff as the carry-in', () => {
    expect(trimSeries(series, 3 * HOUR_MS)).toEqual([p(2, 'b'), p(4, 'c'), p(6, 'd')]);
    expect(trimSeries(series, 4 * HOUR_MS)).toEqual([p(4, 'c'), p(6, 'd')]);
  });

  it('returns the same array when nothing is old enough', () => {
    expect(trimSeries(series, 0)).toBe(series);
    expect(trimSeries(series, 1.5 * HOUR_MS)).toBe(series);
  });

  it('never trims to nothing', () => {
    expect(trimSeries(series, 99 * HOUR_MS)).toEqual([p(6, 'd')]);
  });
});

describe('resample', () => {
  it('buckets by time, not by row', () => {
    // 100 rows crammed into the first hour, then one change at hour 12.
    // Sampling by row index would call the series "mostly 5"; by time it is
    // 5 for half the day and 50 for the other half.
    const rows: RawPoint[] = [];
    for (let i = 0; i < 100; i += 1) rows.push({ t: i * 30_000, s: i % 2 === 0 ? '4' : '6' });
    rows.push(p(1, '5'), p(12, '50'));
    const out = resample(rows, 0, 24 * HOUR_MS, 2);
    expect(out).toHaveLength(2);
    expect(out[0].v).toBeCloseTo(5, 1);
    expect(out[1].v).toBe(50);
  });

  it('weights each value by how long it was held', () => {
    // 10 for 50 minutes, then 100 for 10 minutes: mean 25, not 55.
    const out = resample([p(0, '10'), { t: 50 * MINUTE_MS, s: '100' }], 0, HOUR_MS, 1);
    // And between what they moved: the 100 is hardly there in the mean.
    expect(out).toEqual([{ t: 0, v: 25, lo: 10, hi: 100 }]);
  });

  it('carries the last value forward across quiet buckets', () => {
    const out = resample([p(0, '10'), p(3, '20')], 0, 4 * HOUR_MS, 4);
    expect(out).toEqual([
      { t: 0, v: 10 },
      { t: HOUR_MS, v: 10 },
      { t: 2 * HOUR_MS, v: 10 },
      { t: 3 * HOUR_MS, v: 20 },
    ]);
  });

  it('uses the point before the window as the opening value', () => {
    const out = resample([p(-5, '7'), p(1, '9')], 0, 2 * HOUR_MS, 2);
    expect(out).toEqual([
      { t: 0, v: 7 },
      { t: HOUR_MS, v: 9 },
    ]);
  });

  it('stamps each bucket with its start time', () => {
    const out = resample([p(10, '1')], 10 * HOUR_MS, 13 * HOUR_MS, 3);
    expect(out.map((point) => point.t)).toEqual([10 * HOUR_MS, 11 * HOUR_MS, 12 * HOUR_MS]);
  });

  it('leaves out buckets before the first point', () => {
    const out = resample([p(2, '5')], 0, 4 * HOUR_MS, 4);
    expect(out).toEqual([
      { t: 2 * HOUR_MS, v: 5 },
      { t: 3 * HOUR_MS, v: 5 },
    ]);
  });

  it('leaves a hole while the entity was unavailable', () => {
    const out = resample([p(0, '5'), p(1, 'unavailable'), p(3, '8')], 0, 4 * HOUR_MS, 4);
    expect(out).toEqual([
      { t: 0, v: 5 },
      { t: 3 * HOUR_MS, v: 8 },
    ]);
  });

  it('averages a part-known bucket over the known part only', () => {
    // Unavailable for the first half of the hour, 8 for the second half.
    const out = resample([p(0, 'unknown'), { t: 30 * MINUTE_MS, s: '8' }], 0, HOUR_MS, 1);
    expect(out).toEqual([{ t: 0, v: 8 }]);
  });

  it('stops holding the last value at "now"', () => {
    // Window runs to hour 4 but it is only hour 2.5: the last full bucket
    // is skipped and the half-finished one uses the half that happened.
    const out = resample([p(0, '10'), p(2, '30')], 0, 4 * HOUR_MS, 4, 2.5 * HOUR_MS);
    expect(out).toEqual([
      { t: 0, v: 10 },
      { t: HOUR_MS, v: 10 },
      { t: 2 * HOUR_MS, v: 30 },
    ]);
  });

  it('ends a live window on the reading in effect now, not on a mean', () => {
    // Hour 2 so far: 30 for 15 minutes, then 50. The mean would say 40
    // while the tile says 50.
    const series = [p(0, '10'), p(2, '30'), p(2.25, '50')];
    const live = resample(series, 0, 4 * HOUR_MS, 4, 2.5 * HOUR_MS);
    expect(live).toEqual([
      { t: 0, v: 10 },
      { t: HOUR_MS, v: 10 },
      { t: 2 * HOUR_MS, v: 50, lo: 30, hi: 50 },
    ]);
    // The same bucket in a window that is over is a plain mean.
    expect(resample(series, 0, 3 * HOUR_MS, 3)[2]).toEqual({ t: 2 * HOUR_MS, v: 45, lo: 30, hi: 50 });
  });

  it('treats a bucket that ends exactly now as still in progress', () => {
    // Otherwise the last point would flip from "current" to "mean" for the
    // final minute of every bucket.
    const series = [p(0, '10'), p(0.5, '30')];
    const last = [{ t: 0, v: 30, lo: 10, hi: 30 }];
    expect(resample(series, 0, 2 * HOUR_MS, 2, HOUR_MS)).toEqual(last);
    expect(resample(series, 0, HOUR_MS, 1, HOUR_MS)).toEqual(last);
  });

  it('settles a finished bucket to its mean once the next one starts', () => {
    const series = [p(0, '10'), p(0.5, '30')];
    expect(resample(series, 0, 2 * HOUR_MS, 2, 1.5 * HOUR_MS)).toEqual([
      { t: 0, v: 20, lo: 10, hi: 30 },
      { t: HOUR_MS, v: 30 },
    ]);
  });

  it('picks up a reading that lands exactly on "now"', () => {
    const series = [p(0, '10'), p(1.5, '99')];
    const out = resample(series, 0, 2 * HOUR_MS, 2, 1.5 * HOUR_MS);
    expect(out[out.length - 1]).toEqual({ t: HOUR_MS, v: 99 });
  });

  it('keeps the mean of the known part when there is no reading right now', () => {
    const series = [p(0, '10'), p(1.25, '20'), p(1.5, 'unavailable')];
    const out = resample(series, 0, 2 * HOUR_MS, 2, 1.75 * HOUR_MS);
    expect(out).toEqual([
      { t: 0, v: 10 },
      { t: HOUR_MS, v: 15, lo: 10, hi: 20 },
    ]);
  });

  it('returns a constant bucket exactly', () => {
    // 21.3 * span / span is not always 21.3 in floating point. An idle
    // sensor must come out bit-identical or it looks changed every minute.
    for (const span of [61_234, 3_599_999, 7_777_777]) {
      const out = resample([{ t: 0, s: '21.3' }], 0, span, 3, span - 1234);
      expect(out.map((point) => point.v)).toEqual([21.3, 21.3, 21.3]);
    }
  });

  it('keeps a mean inside the range of its inputs', () => {
    const out = resample([p(0, '0.1'), { t: 20 * MINUTE_MS, s: '0.3' }], 0, HOUR_MS, 1);
    expect(out[0].v).toBeGreaterThanOrEqual(0.1);
    expect(out[0].v).toBeLessThanOrEqual(0.3);
    expect(out[0].v).toBeCloseTo(0.1 / 3 + 0.2, 10);
  });

  it('handles bucket sizes that are not whole milliseconds', () => {
    // 24h in 14 bars is 6171428.57 ms per bar.
    const out = resample([p(0, '2')], 0, 24 * HOUR_MS, 14);
    expect(out).toHaveLength(14);
    expect(out.every((point) => point.v === 2)).toBe(true);
    expect(out.every((point) => Number.isInteger(point.t))).toBe(true);
  });

  it('ignores points after the window', () => {
    expect(resample([p(0, '1'), p(9, '100')], 0, 2 * HOUR_MS, 2)).toEqual([
      { t: 0, v: 1 },
      { t: HOUR_MS, v: 1 },
    ]);
  });

  it('returns nothing for an empty or meaningless request', () => {
    expect(resample([], 0, HOUR_MS, 4)).toEqual([]);
    expect(resample([p(0, '1')], 0, HOUR_MS, 0)).toEqual([]);
    expect(resample([p(0, '1')], HOUR_MS, HOUR_MS, 4)).toEqual([]);
    expect(resample([p(0, 'on'), p(1, 'off')], 0, 2 * HOUR_MS, 2)).toEqual([]);
  });
});

describe('toSegments', () => {
  it('cuts a series into runs and ends the last one at the window end', () => {
    const out = toSegments([p(0, 'off'), p(2, 'on'), p(3, 'off')], 0, 6 * HOUR_MS);
    expect(out).toEqual([
      { state: 'off', start: 0, end: 2 * HOUR_MS },
      { state: 'on', start: 2 * HOUR_MS, end: 3 * HOUR_MS },
      { state: 'off', start: 3 * HOUR_MS, end: 6 * HOUR_MS },
    ]);
  });

  it('opens with the state already in effect, clipped to the window', () => {
    const out = toSegments([p(-10, 'home'), p(4, 'not_home')], 0, 6 * HOUR_MS);
    expect(out).toEqual([
      { state: 'home', start: 0, end: 4 * HOUR_MS },
      { state: 'not_home', start: 4 * HOUR_MS, end: 6 * HOUR_MS },
    ]);
  });

  it('starts late when nothing is known before the first point', () => {
    expect(toSegments([p(2, 'on')], 0, 4 * HOUR_MS)).toEqual([
      { state: 'on', start: 2 * HOUR_MS, end: 4 * HOUR_MS },
    ]);
  });

  it('joins neighbors with the same state', () => {
    const out = toSegments([p(0, 'on'), p(1, 'on'), p(2, 'off')], 0, 3 * HOUR_MS);
    expect(out).toEqual([
      { state: 'on', start: 0, end: 2 * HOUR_MS },
      { state: 'off', start: 2 * HOUR_MS, end: 3 * HOUR_MS },
    ]);
  });

  it('keeps unavailable as its own segment', () => {
    const out = toSegments([p(0, 'on'), p(1, 'unavailable'), p(2, 'on')], 0, 3 * HOUR_MS);
    expect(out.map((segment) => segment.state)).toEqual(['on', 'unavailable', 'on']);
  });

  it('ignores points outside the window', () => {
    expect(toSegments([p(0, 'a'), p(9, 'b')], HOUR_MS, 2 * HOUR_MS)).toEqual([
      { state: 'a', start: HOUR_MS, end: 2 * HOUR_MS },
    ]);
    expect(toSegments([p(9, 'b')], 0, HOUR_MS)).toEqual([]);
    expect(toSegments([p(0, 'a')], HOUR_MS, HOUR_MS)).toEqual([]);
  });
});

describe('summarize', () => {
  it('finds the real high and low, not the bucket averages', () => {
    // Two minutes at 3 kW in a day at 0.2.
    const series = [p(0, '0.2'), p(10, '3'), { t: 10 * HOUR_MS + 2 * MINUTE_MS, s: '0.2' }];
    const s = summarize(series, 0, 24 * HOUR_MS)!;
    expect(s.hi).toBe(3);
    expect(s.lo).toBe(0.2);
    expect(s.mean).toBeCloseTo(0.2039, 3);
  });

  it('starts from the reading already in effect, and says from when it knows', () => {
    const s = summarize([p(-5, '10'), p(2, '12')], 0, 4 * HOUR_MS)!;
    expect(s).toMatchObject({ first: 10, lo: 10, hi: 12, from: 0, to: 4 * HOUR_MS });
    const late = summarize([p(3, '12')], 0, 4 * HOUR_MS)!;
    expect(late.from).toBe(3 * HOUR_MS);
  });

  it('skips the time it was offline', () => {
    const s = summarize([p(0, '10'), p(1, 'unavailable'), p(3, '20')], 0, 4 * HOUR_MS)!;
    expect(s.mean).toBe(15);
    expect(s.lo).toBe(10);
    // It spans four hours and knows two of them.
    expect(s.to - s.from).toBe(4 * HOUR_MS);
    expect(s.knownMs).toBe(2 * HOUR_MS);
  });

  it('is null when nothing in the window is a number', () => {
    expect(summarize([p(0, 'on')], 0, HOUR_MS)).toBeNull();
    expect(summarize([], 0, HOUR_MS)).toBeNull();
  });

  it('starts a day at local midnight', () => {
    const noon = new Date(2026, 11, 24, 12, 30).getTime();
    expect(startOfLocalDay(noon)).toBe(new Date(2026, 11, 24).getTime());
  });
});
