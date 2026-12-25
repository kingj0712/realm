import { describe, expect, it } from 'vitest';
import {
  DAY_MS,
  HOUR_MS,
  MINUTE_MS,
  daysOf,
  hoursOfToday,
  insertPoint,
  lastIndexAtOrBefore,
  mergeSeries,
  parseNumericState,
  resample,
  startOfLocalDay,
  summarize,
  toSegments,
  trimSeries,
  type HistoryDay,
  type HourRow,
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

const T = Date.UTC(2026, 11, 20);

// An hour of the statistics.
const hour = (i: number, mean: number, more: Partial<HourRow> = {}): HourRow => ({
  from: T + i * HOUR_MS,
  to: T + (i + 1) * HOUR_MS,
  mean,
  lo: mean,
  hi: mean,
  first: mean,
  last: mean,
  used: 0,
  ...more,
});

describe('hours of the statistics before the readings', () => {
  const hours = [hour(0, 10, { lo: 2, hi: 40 }), hour(1, 12), hour(2, 14)];
  const series: RawPoint[] = [
    { t: T + 2.25 * HOUR_MS, s: '99' },
    { t: T + 3 * HOUR_MS, s: '20' },
    { t: T + 3.5 * HOUR_MS, s: '30' },
  ];

  it('counts every hour once, and the readings from where the last one ends', () => {
    const points = resample(series, T, T + 4 * HOUR_MS, 4, undefined, hours);
    expect(points).toEqual([
      { t: T, v: 10, lo: 2, hi: 40 },
      { t: T + HOUR_MS, v: 12 },
      // The 99 is in the average of this hour already.
      { t: T + 2 * HOUR_MS, v: 14 },
      { t: T + 3 * HOUR_MS, v: 25, lo: 20, hi: 30 },
    ]);
  });

  it('cuts an hour that lies across two buckets', () => {
    const points = resample(series, T + HOUR_MS / 2, T + 3.5 * HOUR_MS, 3, undefined, hours);
    expect(points.map((p) => p.v)).toEqual([11, 13, 17]);
  });

  it('leaves a hole where neither knows anything', () => {
    const late = series.slice(1);
    const points = resample(late, T, T + 4 * HOUR_MS, 4, undefined, hours.slice(0, 1));
    expect(points.map((p) => (p.t - T) / HOUR_MS)).toEqual([0, 3]);
  });

  it('has the real high and low, an average weighted by time, and the first reading', () => {
    expect(summarize(series, T, T + 4 * HOUR_MS, hours)).toEqual({
      lo: 2,
      hi: 40,
      mean: (10 + 12 + 14 + 25) / 4,
      first: 10,
      used: expect.any(Number),
      from: T,
      to: T + 4 * HOUR_MS,
      knownMs: 4 * HOUR_MS,
    });
  });

  it('counts a meter across the seam, and a cut hour for its share', () => {
    const meter = [
      hour(0, 101, { first: 100, last: 102, used: 2 }),
      // Replaced in here: three more on the old one, five on the new.
      hour(1, 55, { first: 102, last: 5, used: 8 }),
    ];
    const readings: RawPoint[] = [
      { t: T + 1.9 * HOUR_MS, s: '5' },
      { t: T + 2.5 * HOUR_MS, s: '9' },
    ];
    const end = T + 3 * HOUR_MS;
    expect(summarize(readings, T, end, meter)).toMatchObject({ first: 100, used: 14 });
    expect(summarize(readings, T + HOUR_MS / 2, end, meter)?.used).toBe(13);
    // What it counted while neither was looking is found in the next reading.
    expect(summarize([{ t: T + 2.5 * HOUR_MS, s: '9' }], T, end, meter)?.used).toBe(14);
  });
});

describe('daysOf', () => {
  const at = (day: number, h = 0) => T + day * DAY_MS + h * HOUR_MS;
  const NOW = at(2, 20);
  const midnights = [at(0), at(1), at(2)];
  const readings = (...points: Array<[t: number, state: string]>): RawPoint[] =>
    points.map(([t, s]) => ({ t, s }));
  const values = (days: HistoryDay[]) => days.map((d) => d.value);

  it('gives a reading its average of the day', () => {
    const days = daysOf(readings([at(0), '10'], [at(1, 12), '20']), midnights, NOW, null);
    // With its real extremes: the average of a day hides the frost of the night.
    expect(days).toEqual([
      { from: at(0), value: 10, byNow: null, lo: 10, hi: 10, today: false },
      { from: at(1), value: 15, byNow: null, lo: 10, hi: 20, today: false },
      { from: at(2), value: 20, byNow: null, lo: 20, hi: 20, today: true },
    ]);
  });

  it('gives a meter what it counted, through the reset at midnight', () => {
    const series = readings(
      [at(-1, 23), '7'],
      [at(0), '0'],
      [at(0, 10), '12'],
      [at(1), '0'],
      [at(1, 10), '30'],
      [at(2), '0'],
      [at(2, 8), '4'],
    );
    expect(values(daysOf(series, midnights, NOW, 'up'))).toEqual([12, 30, 4]);
  });

  it('counts back on a net meter, and never takes that for a reset', () => {
    const net = (...points: Array<[number, string]>) =>
      values(daysOf(readings([at(0, 23), points[0][1]], ...points), midnights.slice(1), NOW, 'net'));
    expect(net([at(1), '3'], [at(1, 9), '1'], [at(2), '2'])).toEqual([-2, 1]);
    expect(net([at(1), '-10'], [at(1, 9), '-8'])).toEqual([2, 0]);
  });

  it('takes a small drop for a correction, a big one for a reset', () => {
    const today = (now: string) =>
      daysOf(readings([at(1, 23), '1000'], [at(2, 1), now]), midnights.slice(2), NOW, 'up')[0].value;
    expect(today('995')).toBe(-5);
    expect(today('600')).toBe(600);
  });

  it('knows what a meter showed when the first day began', () => {
    const series = readings([at(-1, 2), '5000'], [at(0, 10), '5012'], [at(1, 8), '5015']);
    expect(values(daysOf(series, midnights, NOW, 'up'))).toEqual([12, 3, 0]);
    // Also when it moved on the stroke of midnight.
    const sharp = readings([at(-1, 23), '100'], [at(0), '105']);
    expect(values(daysOf(sharp, midnights, NOW, 'up'))).toEqual([5, 0, 0]);
  });

  it('does not make up a day that was missed, or one it only saw the evening of', () => {
    const series = readings([at(0, 18), '10'], [at(1), 'unavailable'], [at(2), '10']);
    expect(values(daysOf(series, midnights, NOW, null))).toEqual([null, null, 10]);
  });

  it('puts today together from the hours and the readings after them', () => {
    const hours = Array.from({ length: 54 }, (_, i) => hour(i, i < 48 ? 10 : 4, { used: 2, last: 2 * i }));
    // From six in the morning on it read 14, and 6 was in the last hour already.
    const series = readings([at(2, 5.5), '6'], [at(2, 6), '14']);
    expect(values(daysOf(series, midnights, NOW, null, hours))).toEqual([10, 10, (6 * 4 + 14 * 14) / 20]);
    const meter = readings([at(2, 5.5), '106'], [at(2, 6), '106'], [at(2, 9), '109']);
    expect(values(daysOf(meter, midnights, NOW, 'up', hours))).toEqual([48, 48, 15]);
  });

  it('says nothing about a day the statistics know five hours of', () => {
    // Home Assistant's own row of that day has the average of the five, and does not say.
    const hours = [0, 1, 2, 3, 4, ...Array.from({ length: 30 }, (_, i) => 24 + i)].map((i) => hour(i, i));
    expect(values(daysOf([], midnights, NOW, null, hours))).toEqual([null, 35.5, 50.5]);
  });

  it('shares out an hour with a midnight in it, where the zone is half an hour off', () => {
    const half = [at(0, 0.5), at(1, 0.5)];
    const hours = Array.from({ length: 30 }, (_, i) => hour(i, 1, { used: 2 }));
    expect(values(daysOf([], half, at(1, 6), 'up', hours))).toEqual([48, 11]);
  });

  it('has no days without midnights', () => {
    expect(daysOf([], [], NOW, null)).toEqual([]);
  });

  // An inverter: 1 kWh an hour from eight to five, and offline from dusk to dawn. Home
  // Assistant writes no row for an hour in which it was.
  const solar = (day: number, counts = 1) =>
    Array.from({ length: 9 }, (_, i) => hour(day * 24 + 8 + i, 0, { used: counts, last: day * 9 + i + 1 }));

  it('knows the days of a meter that is offline every night', () => {
    const hours = [...solar(-1), ...solar(0), ...solar(1)];
    const today = readings([at(1, 17), 'unavailable'], [at(2, 8), '18.5'], [at(2, 12), '22']);
    expect(values(daysOf(today, midnights, NOW, 'up', hours))).toEqual([9, 9, 4]);
    // The same from readings alone, where the first one in the morning has what was
    // counted since the last one of the evening.
    const days = [-1, 0, 1].flatMap((d) =>
      readings([at(d, 8), String(100 + d * 9)], [at(d, 16), String(108 + d * 9)], [at(d, 17), 'unavailable']),
    );
    expect(values(daysOf([...days, ...today.slice(1)], midnights, NOW, 'up'))).toEqual([9, 9, 22]);
    // And not those of a thermometer, whose average it would be of nine hours.
    expect(values(daysOf([], midnights, NOW, null, hours))).toEqual([null, null, null]);
  });

  it('has no day for a meter nobody heard of that day, or that began in the middle of it', () => {
    const silent = [...solar(-1), ...solar(1)];
    expect(values(daysOf([], midnights, NOW, 'up', silent))).toEqual([null, 9, null]);
    expect(values(daysOf([], midnights, NOW, 'up', [...solar(0), ...solar(1)]))).toEqual([null, 9, null]);
  });

  it('knows what a meter had come to at this time of every day', () => {
    // It is eight in the evening. Two an hour by day, and ten in the last hour of it.
    const hours = Array.from({ length: 48 }, (_, i) => hour(i, 0, { used: i % 24 === 23 ? 10 : 2, last: i }));
    const series = readings([at(1, 23.5), '47'], [at(2, 9), '50'], [at(2, 19.9), '53']);
    const days = daysOf(series, midnights, NOW, 'up', hours);
    expect(days.map((d) => d.byNow)).toEqual([40, 40, 6]);
    expect(values(days)).toEqual([56, 56, 6]);
    // In the middle of an hour it is its share.
    const half = daysOf(series, midnights, at(2, 20.5), 'up', hours);
    expect(half.map((d) => d.byNow)).toEqual([41, 41, 6]);
    // From readings, those that had come in by then.
    const raw = readings([at(-1, 1), '0'], [at(0, 20), '7'], [at(0, 20.1), '9'], [at(1, 3), '10']);
    expect(daysOf(raw, midnights, NOW, 'up').map((d) => d.byNow)).toEqual([0, 1, 0]);
    // By the clock, where the caller says what that is.
    const marks = [at(0, 19), at(1, 19), NOW];
    expect(daysOf(series, midnights, NOW, 'up', hours, marks).map((d) => d.byNow)).toEqual([38, 38, 6]);
  });
});

describe('hoursOfToday', () => {
  const at = (day: number, h = 0) => T + day * DAY_MS + h * HOUR_MS;
  const starts = (count: number) =>
    Array.from({ length: count }, (_, d) => Array.from({ length: 24 }, (_, h) => at(d, h)));
  // Six finished days. Every hour counts its own number, and the hours of day 3 are twice that.
  const past = Array.from({ length: 6 * 24 }, (_, i) =>
    hour(i, 0, { used: (i % 24) * (i >= 72 && i < 96 ? 2 : 1), last: i }),
  );
  const today: RawPoint[] = [
    { t: at(5, 23.9), s: '143' },
    { t: at(6, 1.5), s: '146' },
    { t: at(6, 2.2), s: '147' },
  ];

  it('is what was counted in each, beside what is usual', () => {
    const day = hoursOfToday(today, starts(7), at(6, 2.5), 'up', past);
    expect(day).toHaveLength(24);
    expect(day.slice(0, 4).map((h) => h.value)).toEqual([0, 3, 1, null]);
    expect(day.map((h) => h.from)).toEqual(starts(7)[6]);
    expect(day[10].usual).toBeCloseTo((10 * 7) / 6);
  });

  it('calls nothing usual that it has seen four times', () => {
    const day = hoursOfToday(today, starts(7).slice(2), at(6, 2.5), 'up', past.slice(48));
    expect(day.map((h) => h.usual)).toEqual(Array(24).fill(null));
    expect(day[1].value).toBe(3);
  });

  it('has an empty hour where the clocks go forward, and moves no other', () => {
    // Day 2 has no two o'clock: it begins where three does.
    const days = starts(7);
    days[2][2] = days[2][3];
    const day = hoursOfToday(today, days, at(6, 2.5), 'up', past);
    expect(day[2].usual).toBeCloseTo((2 * 6) / 6);
    // What was counted meanwhile is in the hour before.
    expect(day[1].usual).toBeCloseTo((1 * 7 + 2) / 6);
    expect(day[3].usual).toBeCloseTo((3 * 7) / 6);
  });
});
