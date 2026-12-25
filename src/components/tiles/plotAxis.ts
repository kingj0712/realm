// Axis arithmetic for the plot: round numbers and round hours, and only as many
// as there is room for. Pure. ECharts would pick its own, but it counts ticks and
// not pixels, so a low pane got eight numbers and a wide one four.
import { formatClock, formatDate } from '../../format/time';
import type { FormatLocale } from '../../format/locale';
import { partsAt, timeAt, viewZone } from '../../format/zone';
import { DAY_MS, HOUR_MS, MINUTE_MS, type HistoryPoint } from '../../hass';

export interface ValueTicks {
  values: number[];
  decimals: number;
}

const STEPS = [1, 2, 5];

// Round values inside a scale, at most `most` of them: steps of 1, 2 or 5 times a power
// of ten. One number is no scale, so where only one round one fits, two of the next
// finer steps stand in for it.
// Notes to self: the scale itself is not stretched to a round number. That is what
// ECharts does, and in a low pane it drew 49 to 61 degrees on an axis of 0 to 100:
// round numbers beside a flat line.
export function valueTicks(min: number, max: number, most: number): ValueTicks {
  const span = max - min;
  if (!(span > 0) || !Number.isFinite(span) || most < 1) return { values: [], decimals: 0 };
  let finer: ValueTicks | null = null;
  for (let power = Math.floor(Math.log10(span / most)); power < 300; power += 1) {
    for (const lead of STEPS) {
      const step = lead * 10 ** power;
      const from = Math.ceil(min / step - 1e-9);
      const to = Math.floor(max / step + 1e-9);
      const decimals = Math.max(0, -power);
      const at = (i: number) => Number((i * step).toFixed(decimals));
      const count = to - from + 1;
      if (count > most) {
        finer = { values: [at(from), at(to)], decimals };
        continue;
      }
      if (count < 2 && most >= 2 && finer) return finer;
      return { values: Array.from({ length: Math.max(0, count) }, (_, i) => at(from + i)), decimals };
    }
  }
  return { values: [], decimals: 0 };
}

// The points of the line. Each average stands at the end of its stretch and the last
// one at now. A hole in the data is a hole in the line, never a stroke across it: a
// null between two points is what makes ECharts lift the pen.
export function plotLine(
  points: readonly HistoryPoint[],
  bucketMs: number,
  now: number,
): Array<[t: number, v: number | null]> {
  const line: Array<[number, number | null]> = [];
  points.forEach((p, i) => {
    if (i > 0 && p.t - points[i - 1].t > bucketMs * 1.5) line.push([points[i - 1].t + bucketMs + 1, null]);
    line.push([Math.min(now, p.t + bucketMs), p.v]);
  });
  return line;
}

// The lowest and the highest reading of every stretch, for the band behind the line. Two
// lists with the same times: where the band begins, and how high it is. Holes as in the
// line.
export function plotSpread(
  points: readonly HistoryPoint[],
  bucketMs: number,
  now: number,
): { floor: Array<[t: number, v: number | null]>; height: Array<[t: number, v: number | null]> } {
  const floor = plotLine(
    points.map((p) => ({ t: p.t, v: p.lo ?? p.v })),
    bucketMs,
    now,
  );
  const top = plotLine(
    points.map((p) => ({ t: p.t, v: p.hi ?? p.v })),
    bucketMs,
    now,
  );
  return {
    floor,
    height: top.map(([t, v], i) => {
      const low = floor[i][1];
      return [t, v == null || low == null ? null : v - low];
    }),
  };
}

export interface TimeTick {
  t: number;
  text: string;
}

const MINUTE_STEPS = [5, 10, 15, 30];
const HOUR_STEPS = [1, 2, 3, 6, 12];
const DAY_STEPS = [1, 2, 5, 10];

// "6 AM", or "06" on a 24 hour clock: the same short hours a week of on/off
// history prints under its days.
export const hourText = (t: number, locale: FormatLocale | undefined) =>
  formatClock(t, { locale }).replace(':00', '');

// Ticks on whole local hours, days or minutes, at most `most` of them.
// Notes to self: counted with the parts of the clock and not by adding hours, so they stay on
// the hour across a daylight saving change.
export function timeTicks(start: number, end: number, most: number, locale?: FormatLocale): TimeTick[] {
  const span = end - start;
  if (!(span > 0) || most < 1) return [];
  const zone = viewZone(locale);
  const { year: y, month: mo, day: d, hour: h } = partsAt(start, zone);
  const collect = (at: (i: number) => number, text: (t: number) => string): TimeTick[] => {
    const out: TimeTick[] = [];
    for (let i = 0; ; i += 1) {
      const t = at(i);
      if (t > end) return out;
      if (t >= start) out.push({ t, text: text(t) });
    }
  };
  for (const step of MINUTE_STEPS) {
    if (span / (step * MINUTE_MS) > most) continue;
    return collect(
      (i) => timeAt(zone, y, mo, d, h, i * step),
      (t) => formatClock(t, { locale }),
    );
  }
  for (const step of HOUR_STEPS) {
    if (span / (step * HOUR_MS) > most) continue;
    return collect(
      (i) => timeAt(zone, y, mo, d, i * step),
      (t) => hourText(t, locale),
    );
  }
  const step = DAY_STEPS.find((s) => span / (s * DAY_MS) <= most) ?? Math.ceil(span / DAY_MS / most);
  return collect(
    (i) => timeAt(zone, y, mo, d + i * step),
    (t) => formatDate(t, { locale, year: false }),
  );
}
