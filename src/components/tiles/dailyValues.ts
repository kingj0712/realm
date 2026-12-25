// One figure per day, for the bars and the calendar. Pure, plus one hook that
// picks where the days come from.
//
// Notes to self:
// - Two sources. An attribute with a list in it (history_28d and the like), one
//   value per day with the last one today: the list carries no dates, so that is
//   the agreement. Or, for a sensor without one, which is nearly every real
//   sensor, the recorder. The pane used to cut the last 24 hours into 14 pieces
//   there and call them 14 days.
// - A day the recorder does not know is null, and is drawn as a gap. A bar of
//   zero would say nothing was used.
// - The recorder keeps ten days unless it is told otherwise, so 28 days asked for
//   may be 9 given. Days before the first known one are left off, and the pane
//   says how many there are.
import type { HassEntity } from '../../types';
import { intlLanguage, type FormatLocale } from '../../format/locale';
import { formatDate } from '../../format/time';
import { joinUnitText, parseNumber } from '../../format/value';
import { DAY_MS, MINUTE_MS, useStateHistory, type StateSegment } from '../../hass';
import { attrText } from '../pane';
import { useMinute } from '../pane/clock';

export interface DayValue {
  // Local midnight the day began at.
  from: number;
  value: number | null;
  today: boolean;
}

const midnight = (now: number, daysAgo: number): number => {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - daysAgo).getTime();
};

const trimStart = (days: DayValue[]): DayValue[] => {
  const first = days.findIndex((d) => d.value != null);
  return first < 0 ? [] : days.slice(first);
};

// The last `count` entries of a list that ends today. Anything in it that is not
// a number is a day without a reading.
export function daysFromList(raw: unknown, now: number, count: number): DayValue[] {
  if (!Array.isArray(raw)) return [];
  const list = raw.slice(-count);
  return trimStart(
    list.map((v, i) => {
      const daysAgo = list.length - 1 - i;
      return {
        from: midnight(now, daysAgo),
        value: typeof v === 'number' && Number.isFinite(v) ? v : null,
        today: daysAgo === 0,
      };
    }),
  );
}

// Less of a finished day than this and its figure is of a morning, not a day.
const MIN_KNOWN = 0.75;

// The recorded states of a sensor, a figure per local day. A meter (`counter`)
// gives what it counted that day, a reading gives its average.
export function daysFromHistory(
  segments: readonly StateSegment[],
  now: number,
  count: number,
  counter: boolean,
): DayValue[] {
  const days = Array.from({ length: count }, (_, i) => {
    const daysAgo = count - 1 - i;
    return {
      from: midnight(now, daysAgo),
      to: midnight(now, daysAgo - 1),
      daysAgo,
      sum: 0,
      held: 0,
      used: 0,
    };
  });
  let at = 0;
  let before: number | null = null;
  for (const s of segments) {
    const v = parseNumber(s.state);
    if (v == null) continue;
    while (at < days.length && days[at].to <= s.start) at += 1;
    if (at >= days.length) break;
    // A meter that starts over (midnight, a new battery) dropped to about zero,
    // and what it shows now was counted since. A small drop is a correction.
    if (before != null && s.start >= days[at].from) {
      days[at].used += v < before / 2 ? v : v - before;
    }
    before = v;
    for (let d = at; d < days.length && days[d].from < s.end; d += 1) {
      const held = Math.min(s.end, days[d].to) - Math.max(s.start, days[d].from);
      if (held <= 0) continue;
      days[d].sum += v * held;
      days[d].held += held;
    }
  }
  return trimStart(
    days.map(({ from, to, daysAgo, sum, held, used }) => {
      const known = daysAgo === 0 ? held > 0 : held >= (to - from) * MIN_KNOWN;
      return { from, value: !known ? null : counter ? Math.max(0, used) : sum / held, today: daysAgo === 0 };
    }),
  );
}

// Is this a meter? Home Assistant says so, there is nothing to guess.
export const isCounter = (entity: HassEntity): boolean =>
  attrText(entity, 'state_class')?.startsWith('total') === true;

// `attribute` names the list. When the entity has something under that name it is
// used, or found to be no list, and nothing else is tried.
export function useDailyValues(
  entity: HassEntity | null,
  attribute: string | undefined,
  count: number,
): readonly DayValue[] {
  const listed = entity != null && attribute != null && attribute in entity.attributes;
  const recorded = entity && !listed ? entity.entity_id : '';
  const segments = useStateHistory(recorded, count * DAY_MS);
  // `useMinute` is the end of this minute, which at 23:59 is tomorrow.
  const now = useMinute() - MINUTE_MS;
  if (!entity) return [];
  return listed
    ? daysFromList(entity.attributes[attribute], now, count)
    : daysFromHistory(segments, now, count, isCounter(entity));
}

export interface DaysSummary {
  count: number; // days with a figure, today included
  hi: DayValue & { value: number };
  // Of the finished days, or every morning would be the lowest day of the month.
  lo: DayValue & { value: number };
  total: number;
  // Of the finished days for an amount, for the same reason.
  average: number;
}

export function summarizeDays(days: readonly DayValue[], amount: boolean): DaysSummary | null {
  const known = days.filter((d): d is DayValue & { value: number } => d.value != null);
  if (known.length === 0) return null;
  const finished = known.filter((d) => !d.today);
  const done = finished.length > 0 ? finished : known;
  const sum = (list: typeof known) => list.reduce((a, d) => a + d.value, 0);
  const averaged = amount ? done : known;
  return {
    count: known.length,
    hi: known.reduce((a, d) => (d.value > a.value ? d : a)),
    lo: done.reduce((a, d) => (d.value < a.value ? d : a)),
    total: sum(known),
    average: sum(averaged) / averaged.length,
  };
}

// Something that is used up or falls (energy, water, rain), so days add up to a
// total. The average of a temperature does too, on paper.
const AMOUNTS = new Set(['energy', 'gas', 'water', 'precipitation']);
export const isAmount = (entity: HassEntity): boolean =>
  isCounter(entity) ||
  AMOUNTS.has(attrText(entity, 'device_class') ?? '') ||
  /Wh$/.test(attrText(entity, 'unit_of_measurement') ?? '');

const WEEKDAYS = new Map<string, Intl.DateTimeFormat>();

// "Thu", or "T" where a day is 13px wide.
export function weekdayText(ms: number, width: 'short' | 'narrow', locale: FormatLocale | undefined): string {
  const language = intlLanguage(locale);
  const key = `${language ?? ''}|${width}`;
  let f = WEEKDAYS.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(language, { weekday: width });
    WEEKDAYS.set(key, f);
  }
  return f.format(ms);
}

// The whole of one day in words, for a tooltip: "Thu, Dec 24: 38 kWh".
export function dayTitle(
  day: DayValue,
  format: (v: number) => string,
  unit: string,
  locale: FormatLocale | undefined,
): string {
  const text = day.value == null ? 'no data' : joinUnitText(format(day.value), unit);
  return `${formatDate(day.from, { locale, weekday: true })}: ${text}${day.today ? ' so far' : ''}`;
}
