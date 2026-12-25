import { describe, expect, it } from 'vitest';
import { DAY_MS, HOUR_MS, type HistorySummary } from '../../hass/historySeries';
import { chooseContext, daysLeftText, projectDepletion, type ContextInput } from './context';
import { dayRangeText, dayStats } from './dayStats';

const NOW = Date.UTC(2026, 11, 24, 12, 0, 0);
// `known` hours of readings in the last `hours`.
const summary = (hours: number, lo: number, hi: number, known = hours): HistorySummary => ({
  lo,
  hi,
  mean: (lo + hi) / 2,
  first: lo,
  from: NOW - hours * HOUR_MS,
  to: NOW,
  used: hi - lo,
  knownMs: known * HOUR_MS,
});
const input = (over: Partial<ContextInput>): ContextInput => ({
  numeric: true,
  hasBand: false,
  day: summary(24, 40, 63),
  decimals: 0,
  ...over,
});

describe('chooseContext', () => {
  it('prefers the range strip whenever there are limits', () => {
    expect(chooseContext(input({ hasBand: true }))).toBe('strip');
    expect(chooseContext(input({ hasBand: true, day: null, figures: true }))).toBe('strip');
  });

  it('shows the high and low of the last 24 hours for a drifting reading', () => {
    expect(chooseContext(input({ deviceClass: 'temperature' }))).toBe('range');
  });

  it('compares with yesterday where the pane lists the high and low itself', () => {
    expect(chooseContext(input({ figures: true }))).toBe('change');
    expect(chooseContext(input({ figures: true, day: summary(12, 40, 63) }))).toBe('none');
  });

  it('says nothing about the day from an hour of history', () => {
    expect(chooseContext(input({ day: summary(1, 50, 52) }))).toBe('none');
    expect(chooseContext(input({ day: null }))).toBe('none');
    // Twenty hours, two of them with a reading.
    expect(chooseContext(input({ day: summary(20, 50, 52, 2) }))).toBe('none');
  });

  it('shows the change for a counter and a battery, when yesterday is known', () => {
    expect(chooseContext(input({ stateClass: 'total_increasing' }))).toBe('change');
    expect(chooseContext(input({ deviceClass: 'battery' }))).toBe('change');
    expect(chooseContext(input({ deviceClass: 'battery', day: summary(10, 80, 90) }))).toBe('none');
  });

  it('does not print the same number twice as a high and a low', () => {
    const flat = { day: summary(24, 46.9, 47.1) };
    expect(chooseContext(input(flat))).toBe('steady');
    // With a decimal on the pane they are two numbers again.
    expect(chooseContext(input({ ...flat, decimals: 1 }))).toBe('range');
  });

  it('gives a word its time in state', () => {
    expect(chooseContext(input({ numeric: false }))).toBe('elapsed');
  });
});

describe('dayStats', () => {
  const reading = { value: 55, decimals: 0, format: (v: number) => v.toFixed(0) };
  const labels = (day: HistorySummary | null) => dayStats(day, reading, undefined, true).map((s) => s.label);

  it('lists the day, and the change only against a reading from 24 hours ago', () => {
    expect(labels(summary(24, 40, 63))).toEqual(['High', 'Low', 'Average', 'Change']);
    expect(labels(summary(12, 40, 63))).toEqual(['High', 'Low', 'Average']);
    // 55 now, 40 a day ago.
    expect(dayStats(summary(24, 40, 63), reading, undefined, true)[3].value).toBe('+15');
  });

  it('lists nothing from an hour of history, or from a day spent offline', () => {
    expect(labels(summary(1, 40, 63))).toEqual([]);
    expect(labels(summary(24, 40, 63, 2))).toEqual([]);
    expect(labels(null)).toEqual([]);
    expect(dayRangeText(summary(1, 40, 63), reading)).toBeNull();
    expect(dayRangeText(summary(24, 40, 63), reading)).toBe('H 63 L 40');
  });

  it('has no high, low or average of a running total, and counts through its reset', () => {
    // 12,150 a day ago, reset an hour ago, 9 since then.
    const day = { ...summary(24, 0, 12_157), first: 12_150, used: 16 };
    const meter = { value: 9, decimals: 0, format: (v: number) => v.toFixed(0), meter: 'up' as const };
    expect(dayStats(day, meter, undefined, true)).toEqual([{ label: 'Change', value: '+16' }]);
    expect(dayRangeText(day, meter)).toBeNull();
    // A net meter that went down did go down.
    expect(
      dayStats({ ...day, first: 12 }, { ...meter, meter: 'net' }, { language: 'en' }, true)[0].value,
    ).toBe('\u22123');
  });
});

describe('projectDepletion', () => {
  const series = (days: number, at: (day: number) => number) =>
    Array.from({ length: days * 4 + 1 }, (_, i) => ({ t: NOW - (days - i / 4) * DAY_MS, v: at(i / 4) }));

  it('works out the days left from a steady fall', () => {
    const p = projectDepletion(
      series(30, (d) => 77 - d),
      47,
    )!;
    expect(p.perDay).toBeCloseTo(1);
    expect(p.days).toBeCloseTo(47);
  });

  it('uses only what came after the last delivery', () => {
    const p = projectDepletion(
      series(30, (d) => (d < 15 ? 30 - d : 105 - d)),
      75,
    )!;
    expect(p.perDay).toBeCloseTo(1, 1);
  });

  it('says nothing without five days to go on', () => {
    expect(
      projectDepletion(
        series(4, (d) => 50 - 5 * d),
        30,
      ),
    ).toBeNull();
    expect(projectDepletion([], 40)).toBeNull();
  });

  // A repeatable bell curve, one standard deviation of `sd`.
  const noise = (seed: number, sd: number) => {
    let state = seed;
    const next = () => (state = (state * 16807) % 2147483647) / 2147483647;
    return () => sd * Math.sqrt(-2 * Math.log(next())) * Math.cos(2 * Math.PI * next());
  };

  it('does not make an estimate out of the wobble of a tank nobody uses', () => {
    let guesses = 0;
    for (let run = 1; run <= 500; run += 1) {
      const wobble = noise(run, 1.5);
      for (const days of [5, 30]) {
        if (
          projectDepletion(
            series(days, () => 60 + wobble()),
            60,
          )
        )
          guesses += 1;
      }
    }
    expect(guesses).toBeLessThanOrEqual(5);
  });

  it('still finds a real fall under the same wobble', () => {
    let close = 0;
    for (let run = 1; run <= 200; run += 1) {
      const wobble = noise(run, 1.5);
      const p = projectDepletion(
        series(30, (d) => 77 - d + wobble()),
        47,
      );
      if (p && Math.abs(p.perDay - 1) < 0.2) close += 1;
    }
    expect(close).toBeGreaterThan(190);
  });

  it('sees a delivery that came in over a few samples', () => {
    // One point a day, and 10.5 points tipped in over 18 hours on day ten: no
    // single step of it is over four.
    const p = projectDepletion(
      series(20, (d) => 50 - d + 3.5 * Math.min(3, Math.max(0, Math.round((d - 10) * 4) + 1))),
      40.5,
    )!;
    expect(p.perDay).toBeCloseTo(1, 1);
  });

  it('says nothing about a level that is not going down', () => {
    expect(
      projectDepletion(
        series(30, () => 47),
        47,
      ),
    ).toBeNull();
    expect(
      projectDepletion(
        series(30, (d) => 40 + d / 10),
        43,
      ),
    ).toBeNull();
    // Half a point in a month is noise.
    expect(
      projectDepletion(
        series(30, (d) => 47.5 - d / 60),
        47,
      ),
    ).toBeNull();
  });

  it('words it as an estimate', () => {
    expect(daysLeftText(38.4)).toBe('~38 days');
    expect(daysLeftText(1.2)).toBe('~1 day');
    expect(daysLeftText(0.4)).toBe('under a day');
    expect(daysLeftText(120)).toBe('~4 months');
    expect(daysLeftText(500)).toBe('over a year');
  });
});
