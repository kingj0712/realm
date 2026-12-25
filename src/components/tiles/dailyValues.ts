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
// - A sensor with a state_class has its days in the statistics, for good. Of any other
//   the recorder has ten, unless it is told otherwise, so 28 days asked for may be 9
//   given. Days before the first known one are left off, and the pane
//   says how many there are.
import type { HassEntity } from '../../types';
import type { FormatLocale } from '../../format/locale';
import { formatDate, formatWeekday } from '../../format/time';
import { floating, houseDate, houseZone } from '../../format/zone';
import { joinUnitText } from '../../format/value';
import { MINUTE_MS, meterKind, useHassEnv, useHistoryDays, type HistoryDay, type LiveView } from '../../hass';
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

// `attribute` names the list. When the entity has something under that name it is
// used, or found to be no list, and nothing else is tried.
export function useDailyValues(
  entity: HassEntity | null,
  attribute: string | undefined,
  count: number,
): LiveView<readonly DayValue[]> {
  const { locale } = useHassEnv();
  const listed = entity != null && attribute != null && attribute in entity.attributes;
  const recorded = useHistoryDays(
    entity && !listed ? entity.entity_id : '',
    count,
    entity && meterKind(entity.attributes),
    houseZone(locale),
  );
  // `useMinute` is the end of this minute, which at 23:59 is tomorrow.
  const now = useMinute() - MINUTE_MS;
  if (listed) {
    return { phase: 'ready', data: daysFromList(entity.attributes[attribute], now, count, locale) };
  }
  if (recorded.phase !== 'ready') return recorded;
  const days = recorded.data.map((day) => ({ ...day, from: houseDate(day.from, locale).getTime() }));
  return { phase: 'ready', data: trimStart(days) };
}

export interface DaysSummary {
  count: number; // days with a figure, today included
  hi: DayValue & { value: number };
  // Of the finished days, or every morning would be the lowest day of the month.
  lo: DayValue & { value: number };
  total: number;
  // Of the finished days too. With the first hour of a cold morning in it the average of a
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
    hi: known.reduce((a, d) => (d.value > a.value ? d : a)),
    lo: done.reduce((a, d) => (d.value < a.value ? d : a)),
    total: sum(known),
    average: sum(done) / done.length,
    averaged: done.length,
  };
}

// Something that is used up or falls (energy, water, rain), so days add up to a
// total. The average of a temperature does too, on paper.
const AMOUNTS = new Set(['energy', 'gas', 'water', 'precipitation']);
export const isAmount = (entity: HassEntity): boolean =>
  meterKind(entity.attributes) != null ||
  AMOUNTS.has(attrText(entity, 'device_class') ?? '') ||
  /Wh$/.test(attrText(entity, 'unit_of_measurement') ?? '');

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
