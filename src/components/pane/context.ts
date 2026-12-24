// Which one line goes under a hero (spec 7.1), and the arithmetic behind it.
//
// Notes to self: the rule of this file is "say nothing rather than something
// thin". Every function here can answer null or 'none', and a pane then leaves
// the slot empty. A high and low from the last forty minutes, or a days-left
// figure from an afternoon of data, looks exactly like a good one.
import { DAY_MS, HOUR_MS, type HistoryPoint, type HistorySummary } from '../../hass/historySeries';

export type ContextKind =
  | 'strip' // limits are set: the value against its normal range
  | 'range' // high and low of the last 24 h
  | 'change' // against 24 h ago
  | 'steady' // it did not move at all
  | 'elapsed' // a word, not a number: how long it has said that
  | 'none';

export interface ContextInput {
  numeric: boolean;
  hasBand: boolean;
  deviceClass?: string;
  stateClass?: string;
  // The last 24 hours, the same stretch the trend and the stat cells cover.
  // Notes to self: this line used to say "today", since midnight, and one pane
  // then printed two different lows (L 50 today over LOW 49). One window per
  // pane.
  day: HistorySummary | null;
  // The pane lists the high and low itself, so the line says something else.
  figures?: boolean;
  // How many decimals the pane prints. Two readings that print the same are
  // the same as far as a reader can tell.
  decimals: number;
}

// Less history than this and a high and low describe the last few hours, not
// the day.
const MIN_RANGE_MS = 6 * HOUR_MS;
// "vs 24 h" needs a reading from 24 h ago, give or take.
const DAY_SLACK_MS = 2 * HOUR_MS;

// Is there enough of the day to print its high, low and average? Counted in
// hours with a reading, so a sensor that was offline all day does not pass.
export const knowsRange = (day: HistorySummary | null): day is HistorySummary =>
  day != null && day.knownMs >= MIN_RANGE_MS;
// Is there a reading from 24 hours ago to compare with?
export const knowsYesterday = (day: HistorySummary | null): day is HistorySummary =>
  day != null && day.to - day.from >= DAY_MS - DAY_SLACK_MS;

// Quantities whose high and low say nothing: a counter only climbs, and the
// low of a battery is the reading itself.
const BY_CHANGE = new Set(['battery', 'energy', 'gas', 'water', 'monetary', 'distance', 'weight']);

export function chooseContext(input: ContextInput): ContextKind {
  const { numeric, hasBand, day, figures = false, decimals } = input;
  if (!numeric) return 'elapsed';
  if (hasBand) return 'strip';
  const flat = day != null && day.lo.toFixed(decimals) === day.hi.toFixed(decimals);
  const counts = input.stateClass?.startsWith('total') || BY_CHANGE.has(input.deviceClass ?? '');
  if (knowsYesterday(day) && flat) return 'steady';
  if (counts || figures) return knowsYesterday(day) ? 'change' : 'none';
  return knowsRange(day) && !flat ? 'range' : 'none';
}

// How long a store lasts at the rate it has been going down, in days.
export interface Projection {
  days: number;
  perDay: number;
}

const MIN_BURN_WINDOW_MS = 5 * DAY_MS;
// Points of level that make a rise a delivery.
const FILL_RISE = 4;
// Samples on each side of a rise that have to agree it happened (a day of them
// at the tank's four a day).
const FILL_SIDE = 4;
// The fall has to stand this many times clear of the scatter around it.
const MIN_FALL_TO_SCATTER = 3;

const median = (values: readonly number[]): number => {
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

// Where the level last went up and stayed up. Medians and not two neighbors: a
// float that slops 5 points in the wind is not a delivery, and salt tipped in
// over an afternoon is one, though no single step of it is big.
function lastFill(points: readonly HistoryPoint[]): number {
  for (let i = points.length - 2; i > 0; i -= 1) {
    const before = median(points.slice(Math.max(0, i - FILL_SIDE), i).map((p) => p.v));
    const after = median(points.slice(i, i + FILL_SIDE).map((p) => p.v));
    if (after - before > FILL_RISE) return i;
  }
  return 0;
}

// Notes to self:
// - Only the stretch since the last fill counts, or a tank topped up last week
//   projects as gaining oil.
// - The rate is a least-squares line, not last minus first, so one odd sample
//   at either end does not decide the answer.
// - A tank nobody draws from still wobbles, and a wobble has a slope too. So the
//   fall over the run has to be three times the scatter around the line, which a
//   flat tank practically never manages by chance (context.test.ts tries 500).
// - Null (and so no line on the pane) for under five days of data, for a drop of
//   under a point, and for anything over two years.
export function projectDepletion(points: readonly HistoryPoint[], level: number): Projection | null {
  const run = points.slice(lastFill(points));
  if (run.length < 8 || !(level > 0)) return null;
  const spanMs = run[run.length - 1].t - run[0].t;
  if (spanMs < MIN_BURN_WINDOW_MS) return null;

  const n = run.length;
  const meanT = run.reduce((sum, p) => sum + p.t, 0) / n;
  const meanV = run.reduce((sum, p) => sum + p.v, 0) / n;
  let top = 0;
  let bottom = 0;
  for (const p of run) {
    top += (p.t - meanT) * (p.v - meanV);
    bottom += (p.t - meanT) ** 2;
  }
  const slope = top / bottom;
  const perDay = -slope * DAY_MS;
  const fall = perDay * (spanMs / DAY_MS);
  const scatter = Math.sqrt(run.reduce((sum, p) => sum + (p.v - meanV - slope * (p.t - meanT)) ** 2, 0) / n);
  if (!(fall >= 1) || fall < MIN_FALL_TO_SCATTER * scatter) return null;
  const days = level / perDay;
  return days > 730 ? null : { days, perDay };
}

// Days as a person would say them. The tilde is not decoration: it says this
// is an estimate.
export function daysLeftText(days: number): string {
  if (days < 1) return 'under a day';
  if (days < 1.5) return '~1 day';
  if (days <= 60) return `~${Math.round(days)} days`;
  if (days < 365) return `~${Math.round(days / 30.4)} months`;
  return 'over a year';
}
