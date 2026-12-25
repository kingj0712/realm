// One figure per day, for the bars and the calendar. Pure, plus one hook that
// picks where the days come from.
//
// Notes to self:
// - Two sources. An attribute with a list in it (history_28d and the like), one
//   value per day with the last one today: the list carries no dates, so that is
//   the agreement. Or, for a sensor without one, which is nearly every real
//   sensor, the recorder. The pane used to cut the last 24 hours into 14 pieces
//   there and call them 14 days.
// - They are the days of the house, whoever looks from where: its meters start over at
//   that midnight, and a list in an attribute was made there. So `from` is a floating
//   date and is printed with floating(locale), see format/zone.ts.
// - A day the recorder does not know is null, and is drawn as a gap. A bar of
//   zero would say nothing was used.
// - What is counted needs no word for "since when": a meter that starts over every night,
//   one that never does and one that does so on the first of the month all have the same
//   days, and the pane is about those.
// - A sensor with a state_class has its days in the statistics, for good. Of any other
//   the recorder has ten, unless it is told otherwise, so 28 days asked for may be 9
//   given. Days before the first known one are left off, and the pane
//   says how many there are.
import type { HassEntity } from '../../types';
import type { FormatLocale } from '../../format/locale';
import { formatDate, formatWeekday } from '../../format/time';
import { floating, houseDate, houseZone } from '../../format/zone';
import { formatCompact, formatNumber, joinUnitText, withMinus } from '../../format/value';
import {
  MINUTE_MS,
  meterKind,
  useHassEnv,
  useHistoryDays,
  type HistoryDay,
  type LiveView,
  type MeterKind,
} from '../../hass';
import { USUAL_DAYS } from '../../hass/historySeries';
import { attrText } from '../pane';
import { useMinute } from '../pane/clock';

// As the cache has them, but `from` is a floating date: the day itself, not the moment it
// began.
export type DayValue = HistoryDay;

// Days before the first known one are left off.
const trimStart = (days: DayValue[]): DayValue[] => {
  const first = days.findIndex((d) => d.value != null);
  return first < 0 ? [] : days.slice(first);
};

// The last `count` entries of a list that ends today. Anything in it that is not
// a number is a day without a reading.
export function daysFromList(raw: unknown, now: number, count: number, locale?: FormatLocale): DayValue[] {
  if (!Array.isArray(raw)) return [];
  const list = raw.slice(-count);
  const last = houseDate(now, locale);
  return trimStart(
    list.map((v, i) => {
      const daysAgo = list.length - 1 - i;
      return {
        from: new Date(last.getFullYear(), last.getMonth(), last.getDate() - daysAgo).getTime(),
        value: typeof v === 'number' && Number.isFinite(v) ? v : null,
        ...{ byNow: null, lo: null, hi: null },
        today: daysAgo === 0,
      };
    }),
  );
}

// Something that is used up or falls (energy, water, rain), so days add up to a
// total. The average of a temperature does too, on paper.
const AMOUNTS = new Set(['energy', 'gas', 'water', 'precipitation']);
const isAmount = (entity: HassEntity): boolean =>
  meterKind(entity.attributes) != null ||
  AMOUNTS.has(attrText(entity, 'device_class') ?? '') ||
  /Wh$/.test(attrText(entity, 'unit_of_measurement') ?? '');

export const hasList = (entity: HassEntity, attribute: string | undefined): boolean =>
  attribute != null && attribute in entity.attributes;

// How its days are counted, or null for a reading, whose days are averages. A template
// for the kWh of today that somebody forgot the state_class of is a meter all the same:
// its day was the average of the morning's zero and the evening's twelve.
export const meterOf = (entity: HassEntity): MeterKind | null =>
  meterKind(entity.attributes) ?? (entity.attributes.state_class == null && isAmount(entity) ? 'up' : null);

// Do its days add up? In a list they are what somebody has put there.
export const addsUp = (entity: HassEntity, attribute: string | undefined): boolean =>
  hasList(entity, attribute) ? isAmount(entity) : meterOf(entity) != null;

// `attribute` names the list. When the entity has something under that name it is
// used, or found to be no list, and nothing else is tried.
export function useDailyValues(
  entity: HassEntity | null,
  attribute: string | undefined,
  count: number,
): LiveView<readonly DayValue[]> {
  const { locale } = useHassEnv();
  const listed = entity != null && hasList(entity, attribute);
  const recorded = useHistoryDays(
    entity && !listed ? entity.entity_id : '',
    count,
    entity && meterOf(entity),
    houseZone(locale),
  );
  // `useMinute` is the end of this minute, which at 23:59 is tomorrow.
  const now = useMinute() - MINUTE_MS;
  if (listed) {
    return { phase: 'ready', data: daysFromList(entity.attributes[attribute!], now, count, locale) };
  }
  if (recorded.phase !== 'ready') return recorded;
  const days = recorded.data.map((day) => ({ ...day, from: houseDate(day.from, locale).getTime() }));
  return { phase: 'ready', data: trimStart(days) };
}

export interface DaysSummary {
  count: number; // days with a figure, today included
  total: number;
  // Of the finished days. With the first hour of a cold morning in it the average of a
  // month was lower than its lowest day.
  average: number;
  // How many days that is.
  averaged: number;
}

export function summarizeDays(days: readonly DayValue[]): DaysSummary | null {
  const known = days.filter((d): d is DayValue & { value: number } => d.value != null);
  if (known.length === 0) return null;
  const finished = known.filter((d) => !d.today);
  const done = finished.length > 0 ? finished : known;
  const sum = (list: typeof known) => list.reduce((a, d) => a + d.value, 0);
  return {
    count: known.length,
    total: sum(known),
    average: sum(done) / done.length,
    averaged: done.length,
  };
}

// What it has usually come to by now, in the finished days. Null for less than five of them,
// and for what does not happen on most days: the car is charged on Fridays, and by noon
// that is usually nothing and not the third of a charge.
export function usualByNow(days: readonly DayValue[]): number | null {
  const known = days.flatMap((d) => (d.today || d.byNow == null ? [] : [d.byNow]));
  if (known.length < USUAL_DAYS || known.filter((v) => v > 0).length * 2 <= known.length) return null;
  return known.reduce((a, b) => a + b, 0) / known.length;
}

// The real highest and lowest of a reading, and the day it was. Of a list only the
// averages are known.
export function extremesOf(days: readonly DayValue[]): { hi: Extreme; lo: Extreme } | null {
  const known = days.filter((d) => d.value != null);
  if (known.length === 0) return null;
  const top = (d: DayValue) => d.hi ?? d.value!;
  const floor = (d: DayValue) => d.lo ?? d.value!;
  const hi = known.reduce((a, d) => (top(d) > top(a) ? d : a));
  const lo = known.reduce((a, d) => (floor(d) < floor(a) ? d : a));
  return { hi: { value: top(hi), from: hi.from }, lo: { value: floor(lo), from: lo.from } };
}
interface Extreme {
  value: number;
  from: number;
}

// ---- digits ----------------------------------------------------------------------

export interface DayFormats {
  // The hero and the figures.
  figure: (value: number) => string;
  // On a bar or in a cell, where 35px have to do. Empty for a zero: three weeks without
  // rain are three weeks of 0.00.
  mark: (value: number) => string;
  // The lowest and the highest of a day of a reading, which lie further apart than the
  // averages do.
  edge: (value: number) => string;
  // All there is, for the window and the tooltip.
  exact: (value: number) => string;
}

interface DigitsInput {
  adds: boolean;
  // As the entity prints itself.
  decimals: number;
  // What Home Assistant shows of it, and what the pane asks for.
  displayPrecision?: number | null;
  precision?: number;
  locale: FormatLocale | undefined;
}

// From here on a cell has "22K".
const COMPACT_FROM = 10_000;

// How many digits the numbers of a pane have, decided by its highest day, so all of them
// have the same and none grows one as the day goes on.
//
// Notes to self: Home Assistant sends two decimals for nearly every energy meter by
// itself, so what it says is a limit here and nobody's wish. 379.93 litres in a cell of
// 35px is five digits for a question that one answers. The pane's own setting is a wish.
export function dayFormats(days: readonly DayValue[], input: DigitsInput): DayFormats {
  const { adds, decimals, displayPrecision, precision, locale } = input;
  const values = days.flatMap((d) => (d.value == null ? [] : [d.value]));
  const highest = Math.max(0, ...values.map(Math.abs));
  const write = (digits: number) => (value: number) => withMinus(formatNumber(value, digits, locale));
  const short = (digits: number) => (value: number) => withMinus(formatCompact(value, locale, digits));
  if (!adds) {
    // As coarse as it can be while the days still differ: 9 to 18 degrees need none, a
    // hive between 34.0 and 34.5 does.
    const extremes = extremesOf(days);
    const coarse = (low: number, high: number) => {
      let digits = 0;
      while (digits < decimals && high > low && (high - low) * 10 ** digits < 5) digits += 1;
      return highest >= COMPACT_FROM ? short(3) : write(digits);
    };
    const own = write(decimals);
    return {
      figure: own,
      mark: coarse(Math.min(...values), Math.max(...values)),
      edge: extremes ? coarse(extremes.lo.value, extremes.hi.value) : own,
      exact: own,
    };
  }
  // A meter of whole litres has days of whole litres.
  const isWhole = values.every((v) => Math.abs(v - Math.round(v)) < 1e-6);
  const most = precision ?? (isWhole ? 0 : (displayPrecision ?? Infinity));
  const figures = precision ?? Math.min(most, highest >= 100 ? 0 : highest >= 10 ? 1 : 2);
  const marks = Math.min(most, highest >= 10 ? 0 : highest >= 1 ? 1 : 2);
  const onBar = highest >= COMPACT_FROM ? short(2) : write(marks);
  const mark = (value: number) => (/[1-9]/.test(onBar(value)) ? onBar(value) : '');
  return {
    figure: write(figures),
    mark,
    edge: mark,
    exact: write(precision ?? displayPrecision ?? Math.max(decimals, figures)),
  };
}

// "Thu", or "T" where a day is 13px wide.
export const weekdayText = (ms: number, style: 'short' | 'narrow', locale: FormatLocale | undefined) =>
  formatWeekday(ms, { locale: floating(locale), style });

// The whole of one day in words, for a tooltip: "Thu, Dec 24: 38 kWh".
export function dayTitle(
  day: DayValue,
  format: (v: number) => string,
  unit: string,
  locale: FormatLocale | undefined,
): string {
  const text = day.value == null ? 'no data' : joinUnitText(format(day.value), unit);
  return `${formatDate(day.from, { locale: floating(locale), weekday: true })}: ${text}${day.today ? ' so far' : ''}`;
}
