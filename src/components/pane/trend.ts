// Geometry of the inline trend (spec 7.3): scale, paths and the stretch of
// time it covers. Pure, in a 0 to 100 box both ways. TrendSlot.tsx draws it.
import { DAY_MS, HOUR_MS, MINUTE_MS, type HistoryPoint } from '../../hass/historySeries';
import type { Band } from './thresholds';

export interface TrendScale {
  min: number;
  max: number;
}

export interface TrendScaleInput {
  lo: number;
  hi: number;
  band?: Band | null;
  // The least the axis may span, so sensor noise does not become a mountain
  // range. See minSpanFor.
  minSpan?: number;
  // Draw from zero (throughput, anything where the area should mean amount).
  zero?: boolean;
}

// The least a y axis spans, by unit: two degrees, ten points of a percentage,
// a twentieth of the reading for the rest.
export function minSpanFor(unit: string | undefined, reading: number): number {
  if (unit === '\u00b0F' || unit === '\u00b0C' || unit === 'K') return 2;
  if (unit === '%') return 10;
  return Math.max(Math.abs(reading) * 0.05, 0.1);
}

// Notes to self: a fixed axis, never a raw autoscale. With a band it is the
// band plus half a band on each side, the same picture in every pane size, and
// it only grows when the data leaves it.
export function trendScale({ lo, hi, band, minSpan = 0, zero = false }: TrendScaleInput): TrendScale {
  if (band && band.lo != null && band.hi != null) {
    const half = (band.hi - band.lo) / 2;
    const pad = half * 0.2;
    return {
      min: Math.min(band.lo - half, lo < band.lo - half ? lo - pad : Infinity),
      max: Math.max(band.hi + half, hi > band.hi + half ? hi + pad : -Infinity),
    };
  }
  const span = Math.max(hi - lo, minSpan);
  const mid = (lo + hi) / 2;
  let min = mid - span / 2;
  let max = mid + span / 2;
  // One limit: bring it into view when the trace is anywhere near it, also when the
  // trace has left it behind. A limit far off would squash the trace into a line along
  // the other edge.
  const near = span * 1.5;
  for (const limit of [band?.lo, band?.hi]) {
    if (limit == null) continue;
    if (limit > max && limit - max < near) max = limit;
    if (limit < min && min - limit < near) min = limit;
  }
  const pad = (max - min) * 0.1;
  min -= pad;
  max += pad;
  // Do not invent room below zero for something that cannot go there.
  if (zero || (lo >= 0 && min < 0)) min = 0;
  if (max <= min) max = min + 1;
  return { min, max };
}

export interface TrendPaths {
  line: string;
  area: string;
  // The latest sample, held to the right edge.
  end: { x: number; y: number } | null;
}

export interface TrendWindow {
  start: number;
  end: number;
  bucketMs: number;
}

// The window the history cache's buckets sit in, for a clock reading.
// Notes to self: the cache puts its buckets on a fixed grid (multiples of the
// bucket size), so the right edge of the plot is the end of the bucket that
// "now" falls in, up to one bucket ahead of the clock.
export function trendWindow(now: number, windowMs: number, buckets: number): TrendWindow {
  const bucketMs = windowMs / buckets;
  const end = Math.ceil(now / bucketMs) * bucketMs;
  return { start: end - windowMs, end, bucketMs };
}

// Two 11px numbers closer than this print on top of each other.
const LABEL_PITCH = 14;

// Which limits get their number at the right end of the plot, as positions in
// `limits`. One that would touch a number already placed is left out: its line
// is still there. Warn limits go first because they say what is normal, the same
// choice the vessel makes. `at` is in percent of the plot, `plotPx` its height.
export function labelsThatFit(
  limits: ReadonlyArray<{ at: number; status: 'warn' | 'alarm' }>,
  plotPx: number,
): number[] {
  const placed: number[] = [];
  for (const status of ['warn', 'alarm'] as const) {
    limits.forEach((l, i) => {
      if (l.status !== status) return;
      const clear = placed.every((p) => (Math.abs(limits[p].at - l.at) / 100) * plotPx >= LABEL_PITCH);
      if (clear) placed.push(i);
    });
  }
  return placed.sort((a, b) => a - b);
}

// How much of the window there is any data for, in ms. A recorder keeps ten
// days by default, so a 30 day trend on a live install may really be 10.
// Within a tenth of the window counts as all of it.
export function coveredSpan(points: readonly HistoryPoint[], window: TrendWindow): number {
  const full = window.end - window.start;
  if (points.length === 0) return 0;
  const have = window.end - points[0].t;
  return have >= full * 0.9 ? full : have;
}

// "24 h", "30 d", "6 h". Rounded, because it names the axis.
export function spanLabel(ms: number): string {
  if (ms >= 2 * DAY_MS) return `${Math.round(ms / DAY_MS)} d`;
  if (ms >= HOUR_MS) return `${Math.round(ms / HOUR_MS)} h`;
  return `${Math.max(1, Math.round(ms / MINUTE_MS))} min`;
}

// Keep the chosen duration exact (90 minutes is not 2 hours). When there
// is less on record, keep the usual rounded description of the data.
export function windowLabel(windowMs: number, covered = windowMs): string {
  if (covered !== windowMs) return spanLabel(covered);
  if (windowMs % HOUR_MS !== 0) return `${Math.max(1, Math.round(windowMs / MINUTE_MS))} min`;
  if (windowMs % DAY_MS !== 0) return `${windowMs / HOUR_MS} h`;
  return spanLabel(windowMs);
}

// The name of the stretch a trend really draws.
export const drawnSpan = (points: readonly HistoryPoint[], now: number, windowMs: number, buckets: number) =>
  windowLabel(windowMs, coveredSpan(points, trendWindow(now, windowMs, buckets)));

// From here on there are dates under a plot, and "30 d" in the corner under the 30 of the
// other axis is read as one more of them. The pane says it in its header or its line.
export const DATED_MS = 2 * DAY_MS;

const r2 = (n: number) => Math.round(n * 100) / 100;

// Notes to self:
// - Each bucket is drawn at its END, so the last one lands on the right edge
//   and the trace reaches "now" (the last sample is held, never dropped to the
//   floor).
// - A hole in the data is a hole in the line. A new M starts after any step
//   longer than a bucket and a half.
export function trendPaths(
  points: readonly HistoryPoint[],
  window: TrendWindow,
  scale: TrendScale,
): TrendPaths {
  const { start, end, bucketMs } = window;
  const x = (t: number) => r2(Math.min(100, Math.max(0, ((t + bucketMs - start) / (end - start)) * 100)));
  const y = (v: number) =>
    r2(100 - Math.min(100, Math.max(0, ((v - scale.min) / (scale.max - scale.min)) * 100)));
  let line = '';
  let area = '';
  let runStart = 0;
  let last: { x: number; y: number } | null = null;
  points.forEach((point, i) => {
    const p = { x: x(point.t), y: y(point.v) };
    const joined = i > 0 && point.t - points[i - 1].t <= bucketMs * 1.5;
    if (!joined && last) area += `L${last.x},100L${runStart},100Z`;
    if (!joined) runStart = p.x;
    const cmd = `${joined ? 'L' : 'M'}${p.x},${p.y}`;
    line += cmd;
    area += cmd;
    last = p;
  });
  const tail = last as { x: number; y: number } | null;
  if (tail) area += `L${tail.x},100L${runStart},100Z`;
  // The dot marks NOW. If the entity stopped reporting earlier, there is none.
  return { line, area, end: tail && tail.x >= 99.5 ? tail : null };
}
