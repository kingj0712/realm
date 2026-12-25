import { parseNumber } from '../format/value';

// Pure helpers for entity history. No store, no React, no clock: every
// function takes its times as arguments so the tests can pin them.
//
// The model: one raw series per entity, a sorted list of (time, state string)
// points where each state holds until the next point. Numeric charts and
// on/off timelines are both views of that one series, so the cache never has
// to know what a caller will draw.

export const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

// Every caller that does not ask for a window gets the last 24 hours.
export const DEFAULT_HISTORY_WINDOW_MS = DAY_MS;

// One recorded state: `s` took effect at `t` (epoch ms) and holds until the
// next point. Raw strings are kept so "on", "home" and "21.4" share a cache.
export interface RawPoint {
  t: number;
  s: string;
}

// One time bucket of a numeric series. `t` is the START of the bucket (the
// same convention HA statistics use). `v` is the time-weighted mean inside
// it, except for the bucket still in progress, which carries the latest
// reading (see resample).
export interface HistoryPoint {
  t: number;
  v: number;
  // The lowest and the highest reading inside it, when there was more than one. A pump
  // that ran for five minutes is hardly there in the mean of twenty-four.
  lo?: number;
  hi?: number;
}

// One hour of Home Assistant's long-term statistics, which is all that is left of what is
// longer ago than the recorder keeps (live/statistics.ts makes them). An hour that starts
// and ends on the clock, so a series of them ends where the readings begin.
export interface HourRow {
  from: number;
  to: number;
  // Its average. For a meter halfway between the two below.
  mean: number;
  // The real lowest and highest reading in it.
  lo: number;
  hi: number;
  // The reading at the start and at the end, for a meter. Of anything else only the
  // average is known.
  first: number;
  last: number;
  // What a meter counted, resets and all.
  used: number;
}

const NO_HOURS: readonly HourRow[] = Object.freeze([]);

// One unbroken run of a state, for on/off, person and zone timelines.
export interface StateSegment {
  state: string;
  start: number;
  end: number;
}

// The same rule the panes use (parseNumber in format/value.ts), on purpose:
// text a tile shows as a number is charted, and text it shows as a word is a
// gap. Not parseFloat(): parseFloat('2026-12-24T10:00') is 2026, which would
// turn every timestamp sensor into a flat line at the year. Not a bare
// Number() either: '0x1A' is a tag id, not a reading of 26.
// "unavailable", "unknown" and friends come back null and read as a gap.
export function parseNumericState(state: string): number | null {
  return parseNumber(state);
}

// Index of the last point at or before `t`, or -1. That point is the
// "carry-in": the state already in effect when a window opens.
export function lastIndexAtOrBefore(series: readonly RawPoint[], t: number): number {
  let lo = 0;
  let hi = series.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (series[mid].t <= t) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}

function isSorted(series: readonly RawPoint[]): boolean {
  for (let i = 1; i < series.length; i += 1) {
    if (series[i].t < series[i - 1].t) return false;
  }
  return true;
}

function sameSeries(a: readonly RawPoint[], b: readonly RawPoint[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i].t !== b[i].t || a[i].s !== b[i].s) return false;
  }
  return true;
}

// Union of two series by timestamp. On the same timestamp `incoming` wins
// (a fetch is more authoritative than what we appended ourselves). A point
// that repeats the state before it adds nothing under hold-last-value, so it
// is dropped; that also swallows the "state at window start" row HA puts at
// the head of every history response.
// Returns `existing` itself when nothing changed, so callers can skip a
// version bump with a reference check.
export function mergeSeries(
  existing: readonly RawPoint[],
  incoming: readonly RawPoint[],
): readonly RawPoint[] {
  if (incoming.length === 0) return existing;
  const added = isSorted(incoming) ? incoming : [...incoming].sort((a, b) => a.t - b.t);
  const merged: RawPoint[] = [];
  const push = (point: RawPoint) => {
    const last = merged[merged.length - 1];
    if (last && last.t === point.t) {
      merged[merged.length - 1] = point;
      // The replacement may now repeat the point before it.
      const before = merged[merged.length - 2];
      if (before && before.s === point.s) merged.pop();
      return;
    }
    if (last && last.s === point.s) return;
    merged.push(point);
  };
  let i = 0;
  let j = 0;
  while (i < existing.length || j < added.length) {
    // `<=` on purpose: on a tie the existing point goes in first and the
    // incoming one then replaces it.
    if (j >= added.length || (i < existing.length && existing[i].t <= added[j].t)) {
      push(existing[i]);
      i += 1;
    } else {
      push(added[j]);
      j += 1;
    }
  }
  return sameSeries(existing, merged) ? existing : merged;
}

// Add one live state change. The common case (newer than everything cached)
// is a cheap append; anything out of order goes through the full merge.
export function insertPoint(series: readonly RawPoint[], point: RawPoint): readonly RawPoint[] {
  const last = series[series.length - 1];
  if (!last) return [point];
  if (point.t > last.t) return last.s === point.s ? series : [...series, point];
  return mergeSeries(series, [point]);
}

// Drop points older than `cutoffMs`, keeping the newest of them as the
// carry-in so a window that opens at the cutoff still knows its first state.
export function trimSeries(series: readonly RawPoint[], cutoffMs: number): readonly RawPoint[] {
  const carry = lastIndexAtOrBefore(series, cutoffMs);
  return carry <= 0 ? series : series.slice(carry);
}

// Everything known between two moments, oldest first: the hours, and from the end of the
// last one every reading. `hour` is null for a reading, and otherwise what `value` is the
// average of. An hour that sticks out is cut off, and so is what it counted (shareOf).
// Whatever is not a number is a gap, and is not visited.
type Visit = (from: number, to: number, value: number, hour: HourRow | null) => void;

function eachStretch(
  series: readonly RawPoint[],
  hours: readonly HourRow[],
  startMs: number,
  endMs: number,
  visit: Visit,
): void {
  for (const hour of hours) {
    const from = Math.max(hour.from, startMs);
    const to = Math.min(hour.to, endMs);
    if (to > from) visit(from, to, hour.mean, hour);
  }
  const start = hours.length > 0 ? Math.max(startMs, hours[hours.length - 1].to) : startMs;
  for (let i = Math.max(0, lastIndexAtOrBefore(series, start)); i < series.length; i += 1) {
    const point = series[i];
    if (point.t >= endMs) break;
    const value = parseNumericState(point.s);
    if (value == null) continue;
    const from = Math.max(point.t, start);
    const to = Math.min(i + 1 < series.length ? series[i + 1].t : endMs, endMs);
    if (to > from) visit(from, to, value, null);
  }
}

const shareOf = (hour: HourRow, from: number, to: number) =>
  hour.used * ((to - from) / (hour.to - hour.from));

// Resample a raw series into `buckets` equal TIME buckets across
// [startMs, endMs). Each bucket's value is the time-weighted mean of the
// held values inside it, so a reading that sat for 50 minutes counts for
// more than a 10 second blip, and x positions are proportional to time
// (the old code sampled by row index, which is neither).
//
// Gaps are honest: a bucket with no known numeric value (before the first
// point, or while the entity was unavailable) is left out instead of being
// invented. Callers that draw against time see the hole via `t`.
//
// `liveAtMs` says the window is live and that instant is "now". Two things
// follow. The last point holds until then and no further. And the bucket
// "now" falls in is still filling, so it reports the reading in effect right
// now instead of a mean: a trend line then ends on the same number the tile
// shows, and a jump is visible the moment it happens instead of creeping in
// as the average catches up. Once that bucket is finished it settles to its
// mean like the rest. Leave `liveAtMs` out for a window that lies wholly in
// the past; every bucket is then a plain mean.
//
// `hours` is the past the series does not go back to. A bucket made of them has the low
// and the high of the hours, never of their averages.
export function resample(
  series: readonly RawPoint[],
  startMs: number,
  endMs: number,
  buckets: number,
  liveAtMs?: number,
  hours: readonly HourRow[] = NO_HOURS,
): HistoryPoint[] {
  const count = Math.floor(buckets);
  if (!(count >= 1) || !(endMs > startMs) || series.length + hours.length === 0) return [];
  const bucketMs = (endMs - startMs) / count;
  const until = liveAtMs == null ? endMs : Math.min(liveAtMs, endMs);

  const sum = new Array<number>(count).fill(0);
  const held = new Array<number>(count).fill(0);
  const low = new Array<number>(count).fill(Infinity);
  const high = new Array<number>(count).fill(-Infinity);

  eachStretch(series, hours, startMs, until, (from, to, value, hour) => {
    const lo = hour ? hour.lo : value;
    const hi = hour ? hour.hi : value;
    // Spread [from, to) over every bucket it touches.
    let bucket = Math.min(count - 1, Math.max(0, Math.floor((from - startMs) / bucketMs)));
    let cursor = from;
    while (cursor < to && bucket < count) {
      const bucketEnd = bucket === count - 1 ? endMs : startMs + (bucket + 1) * bucketMs;
      const stop = Math.min(to, bucketEnd);
      if (stop > cursor) {
        sum[bucket] += value * (stop - cursor);
        held[bucket] += stop - cursor;
        if (lo < low[bucket]) low[bucket] = lo;
        if (hi > high[bucket]) high[bucket] = hi;
        cursor = stop;
      }
      bucket += 1;
    }
  });

  // The bucket still in progress (the one "now" falls in, or ends on) and
  // the reading in effect at that instant. -1 / null for a past window, or
  // when the entity has no numeric value right now.
  let liveBucket = -1;
  let liveValue: number | null = null;
  if (liveAtMs != null && until > startMs) {
    liveBucket = Math.min(count - 1, Math.ceil((until - startMs) / bucketMs) - 1);
    const current = lastIndexAtOrBefore(series, until);
    liveValue = current >= 0 ? parseNumericState(series[current].s) : null;
  }

  const out: HistoryPoint[] = [];
  for (let b = 0; b < count; b += 1) {
    const t = Math.round(startMs + b * bucketMs);
    const spread = low[b] < high[b] ? { lo: low[b], hi: high[b] } : undefined;
    if (b === liveBucket && liveValue != null) {
      out.push({ t, v: liveValue, ...spread });
      continue;
    }
    if (held[b] <= 0) continue;
    // A bucket holding one constant value returns exactly that value. Going
    // through sum/held can be off by one floating point step, which would
    // make an idle sensor look "changed" on every recompute.
    const v = low[b] === high[b] ? low[b] : Math.min(high[b], Math.max(low[b], sum[b] / held[b]));
    out.push({ t, v, ...spread });
  }
  return out;
}

// Cut a raw series into runs of one state across [startMs, endMs). The last
// run always ends at `endMs` (the state is still in effect), so the window a
// timeline should draw is [lastSegment.end - windowMs, lastSegment.end].
// "unavailable" and "unknown" stay as their own segments; a timeline can
// choose to draw them as gaps.
export function toSegments(series: readonly RawPoint[], startMs: number, endMs: number): StateSegment[] {
  if (!(endMs > startMs)) return [];
  const out: StateSegment[] = [];
  for (let i = Math.max(0, lastIndexAtOrBefore(series, startMs)); i < series.length; i += 1) {
    const point = series[i];
    if (point.t >= endMs) break;
    const start = Math.max(point.t, startMs);
    const end = Math.min(i + 1 < series.length ? series[i + 1].t : endMs, endMs);
    if (end <= start) continue;
    const last = out[out.length - 1];
    if (last && last.state === point.s && last.end === start) last.end = end;
    else out.push({ state: point.s, start, end });
  }
  return out;
}

// What a reading did over a stretch of time, for the line under a hero ("H 61
// L 42 in 24 h") and the stat cells of a tall pane.
export interface HistorySummary {
  lo: number;
  hi: number;
  // Time-weighted, like the buckets of resample().
  mean: number;
  // The reading in effect at `from`, for "+0.3 vs 24 h".
  first: number;
  // Where the numbers really start. Later than the window's start when the
  // recorder does not go back that far, so a caller can tell a full day from
  // twenty minutes and say nothing about the latter.
  from: number;
  to: number;
  // For a meter: what it counted in that stretch, resets and all (see counted).
  used: number;
  // How much of that stretch had a reading in it. A sensor that was offline
  // most of the day spans 24 h and knows two of them.
  knownMs: number;
}

// Notes to self: this reads the raw points, not the buckets. A bucket is an
// average, so the high of a bucketed series is lower than the real one (a
// kettle that drew 3 kW for two minutes is a 0.4 kW bucket), and a number
// labeled H has to be the high.
//
// The hours of the statistics know their real extremes, so with them it still holds.
export function summarize(
  series: readonly RawPoint[],
  startMs: number,
  endMs: number,
  hours: readonly HourRow[] = NO_HOURS,
): HistorySummary | null {
  let out: HistorySummary | null = null;
  let weighted = 0;
  let last: number | null = null;
  eachStretch(series, hours, startMs, endMs, (from, to, value, hour) => {
    const lo = hour ? hour.lo : value;
    const hi = hour ? hour.hi : value;
    out ??= { lo, hi, mean: value, first: hour ? hour.first : value, from, to, used: 0, knownMs: 0 };
    out.used += hour ? shareOf(hour, from, to) : counted(last ?? value, value, 'up');
    last = hour ? hour.last : value;
    out.lo = Math.min(out.lo, lo);
    out.hi = Math.max(out.hi, hi);
    out.to = to;
    out.knownMs += to - from;
    weighted += value * (to - from);
  });
  return finished(out, weighted);
}

// On its own because TypeScript does not see that a callback has filled `out`.
// Clamped because the division can land a hair outside a flat series.
function finished(out: HistorySummary | null, weighted: number): HistorySummary | null {
  if (out) out.mean = Math.min(out.hi, Math.max(out.lo, weighted / out.knownMs));
  return out;
}

// ---- days ----------------------------------------------------------------------

export interface HistoryDay {
  // The midnight it began at.
  from: number;
  // What a meter counted that day, or the average of a reading. Null for a day too
  // little is known of.
  value: number | null;
  // What a meter had come to by this time of the day. Twelve by four in the afternoon is
  // a lot when it is usually nine, and against whole days it looked like little.
  byNow: number | null;
  // The real lowest and highest of a reading. A meter has neither.
  lo: number | null;
  hi: number | null;
  today: boolean;
}

// Less of a finished day than this and its average is of a morning, not a day.
const MIN_KNOWN = 0.75;
// How far before the first stretch to look for what a meter showed when that began. An
// inverter sleeps from dusk to dawn.
const LEAD_IN_MS = DAY_MS;

// A stretch between two moments, and what is known of it.
interface Span {
  from: number;
  to: number;
  // `byMark` is what was counted before this moment.
  mark: number;
  sum: number;
  held: number;
  used: number;
  byMark: number;
  lo: number;
  hi: number;
  // There is something from before it began.
  joined: boolean;
}

// One stretch after the other, oldest first, the last one up to `now`.
function spansOf(
  series: readonly RawPoint[],
  starts: readonly number[],
  now: number,
  meter: MeterKind | null,
  hours: readonly HourRow[],
  marks: readonly number[] = [],
): Span[] {
  const nothing = { sum: 0, held: 0, used: 0, byMark: 0, lo: Infinity, hi: -Infinity, joined: false };
  const spans = starts.map((from, i): Span => {
    const to = starts[i + 1] ?? now;
    return { from, to, mark: Math.min(to, marks[i] ?? to), ...nothing };
  });
  if (spans.length === 0) return spans;
  let at = 0;
  let last: number | null = null;
  let since = Infinity;
  eachStretch(series, hours, starts[0] - LEAD_IN_MS, now, (from, to, value, hour) => {
    since = Math.min(since, from);
    while (at < spans.length - 1 && spans[at].to <= from) at += 1;
    // A reading that comes in counts for the moment it came in.
    if (!hour && meter && last != null && from >= spans[at].from) {
      const used = counted(last, value, meter);
      spans[at].used += used;
      if (from < spans[at].mark) spans[at].byMark += used;
    }
    last = hour ? hour.last : value;
    for (let i = at; i < spans.length && spans[i].from < to; i += 1) {
      const span = spans[i];
      const start = Math.max(from, span.from);
      const end = Math.min(to, span.to);
      if (end <= start) continue;
      if (hour) {
        span.used += shareOf(hour, start, end);
        if (span.mark > start) span.byMark += shareOf(hour, start, Math.min(end, span.mark));
      }
      span.sum += value * (end - start);
      span.held += end - start;
      span.lo = Math.min(span.lo, hour ? hour.lo : value);
      span.hi = Math.max(span.hi, hour ? hour.hi : value);
      span.joined ||= since < span.from;
    }
  });
  return spans;
}

// Is enough known of a finished day? An average needs most of its hours. What a meter
// counted does not: the first reading after a gap has all of it. An inverter that is
// offline every night, a plug that is switched off, a charger that is there with the car
// had no days at all while they were judged by their hours. So a meter needs one reading
// from before that day and one in it. After a radio was silent for two days, all of it is
// on the day it came back, which is where Home Assistant's energy page has it too.
const isKnownDay = ({ from, to, held, joined }: Span, meter: MeterKind | null): boolean =>
  held >= (to - from) * MIN_KNOWN || (meter != null && held > 0 && joined);

// A figure per day. `midnights` are the starts of the days, oldest first, the last one
// that of today: they are 23 to 25 hours apart, so nobody but the caller can know them.
// `marks` are this time of the day on each of them, for `byNow`.
//
// Notes to self: Home Assistant can make days itself (period: 'day'), and they are not
// used. A row of a day does not say how much of the day it knows: a thermometer whose
// battery died at five in the morning gets a day of 3 degrees between two of ten. The
// last hour of yesterday is missing from it until ten past midnight, too. Hours say
// both, and Home Assistant reads the same rows from its database either way.
export function daysOf(
  series: readonly RawPoint[],
  midnights: readonly number[],
  now: number,
  meter: MeterKind | null,
  hours: readonly HourRow[] = NO_HOURS,
  marks: readonly number[] = midnights.map((from) => from + now - midnights[midnights.length - 1]),
): HistoryDay[] {
  return spansOf(series, midnights, now, meter, hours, marks).map((span, i, all) => {
    const { from, sum, held, used, byMark, lo, hi } = span;
    const today = i === all.length - 1;
    const known = today ? held > 0 : isKnownDay(span, meter);
    if (!known) return { from, value: null, byNow: null, lo: null, hi: null, today };
    return meter
      ? { from, value: used, byNow: byMark, lo: null, hi: null, today }
      : { from, value: sum / held, byNow: null, lo, hi, today };
  });
}

// What a meter counted in one hour of today, and what it counts in that hour on average.
export interface HourOfDay {
  from: number;
  // Null for an hour that is still to come, or that nothing is known of.
  value: number | null;
  // Null while there are too few days to call it usual.
  usual: number | null;
}

// This many finished days make something usual.
export const USUAL_DAYS = 5;

// `starts` has the 24 hours of the clock for every day, today last. Where the clocks go
// forward two of them begin at the same moment, and the first of those is empty.
export function hoursOfToday(
  series: readonly RawPoint[],
  starts: ReadonlyArray<readonly number[]>,
  now: number,
  meter: MeterKind,
  hours: readonly HourRow[] = NO_HOURS,
): HourOfDay[] {
  if (starts.length === 0) return [];
  const finished = starts.slice(0, -1);
  const today = starts[finished.length];
  const begun = today.filter((from) => from < now);
  const spans = spansOf(series, [...finished.flat(), ...begun], now, meter, hours);
  const days = daysOf(
    series,
    starts.map(([midnight]) => midnight),
    now,
    meter,
    hours,
  );
  const known = finished.flatMap((_, day) => (days[day].value == null ? [] : [day]));
  const spanOf = (day: number, hour: number): Span | undefined => spans[day * today.length + hour];
  return today.map((from, hour) => {
    const span = spanOf(finished.length, hour);
    const sum = known.reduce((all, day) => all + spanOf(day, hour)!.used, 0);
    return {
      from,
      value: span && span.held > 0 ? span.used : null,
      usual: known.length >= USUAL_DAYS ? sum / known.length : null,
    };
  });
}

// ---- meters --------------------------------------------------------------------

// A meter that only climbs, and starts over at zero now and then, or one that also
// counts back (a net meter). Null for anything that is not a meter.
export type MeterKind = 'up' | 'net';

// Home Assistant says so in state_class, there is nothing to guess. A plain total
// that says when it was last reset is one of the first kind.
export function meterKind(attributes: Record<string, unknown>): MeterKind | null {
  if (attributes.state_class === 'total_increasing') return 'up';
  if (attributes.state_class !== 'total') return null;
  return attributes.last_reset != null ? 'up' : 'net';
}

// What a meter counted between two readings. The rule for a reset is Home
// Assistant's own (reset_detected in sensor/recorder.py): it lost more than a tenth,
// and what it shows now was counted since. Less than that is a correction. A net
// meter has no resets to find, it just went down.
export const counted = (before: number, now: number, kind: MeterKind): number =>
  kind === 'up' && now >= 0 && now < before * 0.9 ? now : now - before;

// Local midnight at or before `ms`.
export function startOfLocalDay(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}
