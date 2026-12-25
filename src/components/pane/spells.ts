// The arithmetic of on/off history: how long, how often, since when. Pure.
//
// Notes to self: a stretch of `unavailable` or `unknown` is not a quiet stretch,
// it is one nobody watched. Everything here keeps the two apart. A smoke
// detector that was offline all day has not had "0 alarms", and a door that
// dropped off the network for a minute while it stood open was opened once.
import { formatElapsed } from '../../format/time';
import { formatNumber } from '../../format/value';
import type { FormatLocale } from '../../format/locale';
import { DAY_MS, type StateSegment } from '../../hass/historySeries';
import { amountStat, type Stat } from './statText';
import { spanLabel } from './trend';

export const isKnownState = (state: string) => state !== 'unavailable' && state !== 'unknown';

type Test = (state: string) => boolean;

export interface StateTally {
  events: number;
  // The ones of those that began in this stretch. A door that has been open for three
  // days was not opened once in the last 24 hours.
  began: number;
  // Time spent in the active state.
  activeMs: number;
  // Time with a known state at all. Percentages are of this.
  knownMs: number;
  // The last spell is still going on.
  ongoing: boolean;
}

export function tallyStates(
  segments: readonly StateSegment[],
  isActive: Test,
  isKnown: Test = isKnownState,
): StateTally {
  const tally: StateTally = { events: 0, began: 0, activeMs: 0, knownMs: 0, ongoing: false };
  for (const s of segments) {
    // Skipped, and the spell before it is not over: on, offline, on is one.
    if (!isKnown(s.state)) continue;
    const active = isActive(s.state);
    tally.knownMs += s.end - s.start;
    if (active) tally.activeMs += s.end - s.start;
    if (active && !tally.ongoing) {
      tally.events += 1;
      // The first one was already going when the stretch opened.
      if (s !== segments[0]) tally.began += 1;
    }
    tally.ongoing = active;
  }
  return tally;
}

// The end of a longer history: the last `ms` of it.
export function lastStretch(segments: readonly StateSegment[], ms: number): StateSegment[] {
  if (segments.length === 0) return [];
  const from = segments[segments.length - 1].end - ms;
  return segments.filter((s) => s.end > from).map((s) => (s.start < from ? { ...s, start: from } : s));
}

// A count "in 24 h" needs the 24 h: three events in the two hours the recorder
// knows about is not three events a day.
const KNOWN_SHARE = 0.9;
const knowsDay = (tally: StateTally) => tally.knownMs >= DAY_MS * KNOWN_SHARE;

// "Open, 24 h: 3 times" and "Open time: 1 h", from the last day of `segments`.
// `word` is the word of the active state, so a lock reads "Unlocked time".
// Empty when nothing happened: a pane that says Closed since Monday does not
// also need "0 times" and "None".
export function stateStats(
  segments: readonly StateSegment[],
  isActive: Test,
  word: string,
  locale?: FormatLocale,
): Stat[] {
  const tally = tallyStates(lastStretch(segments, DAY_MS), isActive);
  if (!knowsDay(tally) || tally.events === 0) return [];
  const count =
    tally.began > 0
      ? [{ label: `${word}, 24 h`, value: String(tally.began), unit: tally.began === 1 ? 'time' : 'times' }]
      : [];
  // One, and still going: how long is already in the header.
  if (tally.events === 1 && tally.ongoing) return count;
  return [...count, amountStat(`${word} time`, formatElapsed(tally.activeMs, { locale }))];
}

// "Uptime, 24 h: 99.9%" and "Outages: 1".
export function uptimeStats(
  segments: readonly StateSegment[],
  isDown: Test,
  isKnown: Test,
  locale?: FormatLocale,
): Stat[] {
  const tally = tallyStates(lastStretch(segments, DAY_MS), isDown, isKnown);
  if (!knowsDay(tally)) return [];
  const up = 100 * (1 - tally.activeMs / tally.knownMs);
  // Rounded down, so a 25 second outage never prints as 100% beside "Outages 1".
  const share = tally.events === 0 ? '100' : formatNumber(Math.floor(up * 10) / 10, 1, locale);
  return [
    { label: 'Uptime, 24 h', value: share, unit: '%' },
    { label: 'Outages', value: tally.events === 0 ? 'None' : String(tally.events) },
  ];
}

// "No alarms in 7 days", when that is known: the line that stands in for a week
// of blank bars. Null when something did happen, or when part of the stretch is
// missing. `what` is "No alarms", "No change".
export function quietText(segments: readonly StateSegment[], isActive: Test, what: string): string | null {
  if (segments.length === 0) return null;
  const span = segments[segments.length - 1].end - segments[0].start;
  const { events, knownMs } = tallyStates(segments, isActive);
  if (events > 0 || span < DAY_MS * KNOWN_SHARE || knownMs < span * KNOWN_SHARE) return null;
  const days = Math.round(span / DAY_MS);
  return `${what} in ${days >= 2 ? `${days} days` : '24 h'}`;
}

export interface Held {
  since: number;
  // The history starts in the middle of it: at least this long, maybe years.
  atLeast: boolean;
}

// When the current state really began. Home Assistant stamps last_changed anew
// after every restart and every radio dropout, so a door closed for five days
// said "10 min". The history knows better: walk back over the stretches with no
// state for as long as the state on the far side is the same one.
export function heldSince(state: string, lastChanged: number, segments: readonly StateSegment[]): Held {
  let since = lastChanged;
  let i = segments.length - 1;
  for (; i >= 0; i -= 1) {
    const s = segments[i];
    if (s.state === state) since = Math.min(since, s.start);
    else if (isKnownState(s.state)) break;
  }
  // Ran off the start of the history. The entity's own stamp settles it when it
  // is older than that (no restart since).
  const atLeast = i < 0 && since < lastChanged;
  return { since, atLeast };
}

// "35 min", or "over 24 h" when the history does not go back to the start.
export function heldText(held: Held, now: number, locale?: FormatLocale): string {
  const ms = Math.max(0, now - held.since);
  return held.atLeast ? `over ${spanLabel(ms)}` : formatElapsed(ms, { locale });
}
