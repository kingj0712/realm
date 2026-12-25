// The forecast of a weather entity: messages in, days and hours out. No React, and
// nothing here asks Home Assistant for anything (useForecast.ts does).
//
// Notes to self:
// - A day of a forecast is a day of the HOUSE, whoever looks at it from wherever. The
//   integrations write it in every way there is: noon on the clock of the house (Met.no),
//   its midnight (WeatherKit), seven in the morning (AccuWeather), a date and no more
//   (IRM KMI), and midnight UTC (Open-Meteo, Meteo-France). The last one names a day and
//   not a moment: in Detroit it was the evening before, and all of the week was off by
//   one.
// - The numbers come in the unit the entity shows. Nothing is converted here.
import type { HassEntity } from '../../types';
import type { FormatLocale } from '../../format/locale';
import { calendarDaysBetween, isDateOnly, parseHaDate } from '../../format/time';
import { parseNumber } from '../../format/value';
import { houseZone, partsAt } from '../../format/zone';
import { DAY_MS, HOUR_MS } from '../historySeries';
import type { Reading } from './shared';

export type ForecastType = 'daily' | 'twice_daily' | 'hourly';

// WeatherEntityFeature.
const FEATURE: Record<ForecastType, number> = { daily: 1, hourly: 2, twice_daily: 4 };
// What the days are made of, the best first.
const FOR_DAYS: readonly ForecastType[] = ['daily', 'twice_daily', 'hourly'];

export function hasForecast({ attributes }: HassEntity, type: ForecastType): boolean {
  return ((Number(attributes.supported_features) || 0) & FEATURE[type]) !== 0;
}

export const typeForDays = (entity: HassEntity): ForecastType | null =>
  FOR_DAYS.find((type) => hasForecast(entity, type)) ?? null;

// One entry as it came, only tidier. Whose day it is depends on the clock of the house,
// so that is worked out later.
export interface ForecastEntry {
  // A moment or a day, as Home Assistant wrote it.
  at: string;
  condition: string;
  temp: number | null;
  low: number | null;
  // Chance of rain or snow in percent.
  rain: number | null;
  // Day or night, for twice_daily.
  day: boolean | null;
}

export interface ForecastDay {
  // The day, "2026-12-24".
  key: string;
  condition: string;
  // Null in the evening, when a service only knows the night that is left of today.
  hi: number | null;
  lo: number | null;
  // Chance of rain or snow, in percent. Null when the service does not say, or
  // says none: a dry day needs no "0%".
  rain: number | null;
  daysAhead: number;
}

export interface ForecastHour {
  // Epoch ms, and how long it is about.
  t: number;
  ms: number;
  condition: string;
  temp: number;
  rain: number | null;
}

// `{ type, forecast }` of weather/subscribe_forecast. Null is what Home Assistant says
// when its own forecast is too old to pass on, and an empty list is the same.
export function readForecast(message: unknown): Reading<ForecastEntry[]> {
  return readEntries((message as { forecast?: unknown } | null)?.forecast);
}

export function readEntries(raw: unknown): Reading<ForecastEntry[]> {
  if (!Array.isArray(raw)) return 'none';
  const entries: ForecastEntry[] = [];
  for (const entry of raw as Array<Record<string, unknown> | null>) {
    const at = entry?.datetime;
    if (!entry || typeof at !== 'string' || Number.isNaN(parseHaDate(at).getTime())) continue;
    entries.push({
      at,
      condition: String(entry.condition ?? ''),
      temp: parseNumber(entry.temperature),
      low: parseNumber(entry.templow),
      rain: parseNumber(entry.precipitation_probability),
      day: typeof entry.is_daytime === 'boolean' ? entry.is_daytime : null,
    });
  }
  return entries.length > 0 ? { data: entries } : 'none';
}

// The `forecast` attribute of an old template weather does not say which kind it is.
export function typeOf(entries: readonly ForecastEntry[]): ForecastType {
  if (entries.some((e) => e.day != null)) return 'twice_daily';
  const [first, second] = entries;
  const gap = second ? parseHaDate(second.at).getTime() - parseHaDate(first.at).getTime() : DAY_MS;
  return gap <= 6 * HOUR_MS ? 'hourly' : 'daily';
}

// ---- days ------------------------------------------------------------------

const two = (n: number) => String(n).padStart(2, '0');
const dateText = (year: number, month: number, day: number) => `${year}-${two(month + 1)}-${two(day)}`;

// The day on the clock of the house.
function houseDay(ms: number, locale: FormatLocale | undefined): string {
  const { year, month, day } = partsAt(ms, houseZone(locale));
  return dateText(year, month, day);
}

// The day before, or after.
function shiftDay(date: string, by: number): string {
  const [year, month, day] = date.split('-').map(Number);
  const d = new Date(year, month - 1, day + by);
  return dateText(d.getFullYear(), d.getMonth(), d.getDate());
}

interface Dated {
  entry: ForecastEntry;
  date: string;
  // It names a day, and there is no hour in it to go by.
  named: boolean;
}

// `slack` is for days that are given as a moment: midnight and midnight again is 25 hours
// further on where summer time ends, so a service that counts in steps of 24 hours is at
// 23:00 of the day before.
function dated(entries: readonly ForecastEntry[], locale: FormatLocale | undefined, slack: number): Dated[] {
  const at = entries.map((e) => parseHaDate(e.at, locale).getTime());
  // All of them, or it is a coincidence: the night of the US weather service begins at
  // 18:00, and in Chicago that is midnight UTC.
  const inUtc = at.every((ms) => ms % DAY_MS === 0);
  return entries.map((entry, i) => {
    if (isDateOnly(entry.at)) return { entry, date: entry.at, named: true };
    if (inUtc) return { entry, date: new Date(at[i]).toISOString().slice(0, 10), named: true };
    return { entry, date: houseDay(at[i] + slack, locale), named: false };
  });
}

type Day = Omit<ForecastDay, 'daysAhead'>;
type Sorted = Map<string, Day>;

// Under this it is no reason to look twice.
const RAIN_MIN = 5;
const chanceOf = (...all: Array<number | null>): number | null => {
  const most = Math.max(...all.map((chance) => chance ?? 0));
  return most >= RAIN_MIN ? Math.round(most) : null;
};

const dayOf = ({ entry, date }: Dated): Day => ({
  key: date,
  condition: entry.condition,
  hi: entry.temp,
  lo: entry.low,
  rain: chanceOf(entry.rain),
});

function fromDaily(entries: readonly ForecastEntry[], locale: FormatLocale | undefined): Sorted {
  const days: Sorted = new Map();
  for (const one of dated(entries, locale, HOUR_MS)) {
    if (!days.has(one.date)) days.set(one.date, dayOf(one));
  }
  return days;
}

// The day gives the high and the sky, the night after it the low. Some services write the
// low of a night as its temperature and some as its low.
function fromHalves(entries: readonly ForecastEntry[], locale: FormatLocale | undefined): Sorted {
  const all = dated(entries, locale, 0);
  const days: Sorted = new Map();
  for (const one of all) {
    if (one.entry.day !== false && !days.has(one.date)) days.set(one.date, dayOf(one));
  }
  all.forEach(({ entry, date, named }, i) => {
    if (entry.day !== false) return;
    // A night that is under way at two in the morning is the one of the day before, and
    // so is one with the date of the day that follows it.
    const early = !named && partsAt(parseHaDate(entry.at, locale).getTime(), houseZone(locale)).hour < 12;
    const before = all[i + 1]?.entry.day === true && all[i + 1].date === date;
    const key = early || before ? shiftDay(date, -1) : date;
    const low = entry.low ?? entry.temp;
    const day = days.get(key);
    if (day) days.set(key, { ...day, lo: low ?? day.lo, rain: chanceOf(day.rain, entry.rain) });
    else days.set(key, { key, condition: entry.condition, hi: null, lo: low, rain: chanceOf(entry.rain) });
  });
  return days;
}

// How many hours an entry is about: until the next one. Services with an entry every
// three hours are common, and one with a hole in it is not about six hours longer.
function stepsOf(at: readonly number[]): number[] {
  const gaps = at.slice(1).map((ms, i) => ms - at[i]);
  const usual =
    gaps.length > 0 ? Math.min(6 * HOUR_MS, [...gaps].sort((a, b) => a - b)[gaps.length >> 1]) : HOUR_MS;
  return at.map((_, i) => Math.min(gaps[i] ?? usual, usual));
}

interface Hour {
  entry: ForecastEntry;
  t: number;
  ms: number;
}

// In order, and each hour once: where summer time ends some services have one twice.
function hoursInOrder(entries: readonly ForecastEntry[], locale: FormatLocale | undefined): Hour[] {
  const byTime = new Map(entries.map((entry) => [parseHaDate(entry.at, locale).getTime(), entry]));
  const at = [...byTime.keys()].sort((a, b) => a - b);
  const steps = stepsOf(at);
  return at.map((t, i) => ({ entry: byTime.get(t)!, t, ms: steps[i] }));
}

const WET = /rain|pour|snow|hail|lightning/;

// The sky of a day out of the sky of its hours. What falls counts from three hours on,
// because that is what somebody looks for. Otherwise it is the one there is most of.
function skyOf(hours: ReadonlyArray<{ condition: string; light: boolean; ms: number }>): string {
  const light = hours.filter((h) => h.light);
  const counted = light.length > 0 ? light : hours;
  const most = (of: typeof hours) => {
    const spent = new Map<string, number>();
    for (const h of of) spent.set(h.condition, (spent.get(h.condition) ?? 0) + h.ms);
    return [...spent].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
  };
  const wet = counted.filter((h) => WET.test(h.condition));
  return most(wet.reduce((sum, h) => sum + h.ms, 0) >= 3 * HOUR_MS ? wet : counted);
}

// A day counts when three quarters of it are known. Of today, whatever is left, as long
// as that is a quarter: at ten in the evening its two last hours have a high and a low,
// and neither of them is the day's.
function fromHours(entries: readonly ForecastEntry[], now: number, locale: FormatLocale | undefined): Sorted {
  const byDay = new Map<string, Hour[]>();
  for (const hour of hoursInOrder(entries, locale)) {
    const date = houseDay(hour.t, locale);
    byDay.set(date, [...(byDay.get(date) ?? []), hour]);
  }
  const today = houseDay(now, locale);
  const days: Sorted = new Map();
  for (const [date, hours] of byDay) {
    const known = hours.reduce((sum, h) => sum + h.ms, 0);
    const temps = hours.map((h) => h.entry.temp).filter((v) => v != null);
    if (temps.length === 0 || known < DAY_MS * (date === today ? 0.25 : 0.75)) continue;
    days.set(date, {
      key: date,
      condition: skyOf(
        hours.map(({ entry, t, ms }) => {
          const { hour } = partsAt(t, houseZone(locale));
          return { condition: entry.condition, light: hour >= 7 && hour < 19, ms };
        }),
      ),
      hi: Math.max(...temps),
      lo: Math.min(...temps),
      rain: chanceOf(...hours.map((h) => h.entry.rain)),
    });
  }
  return days;
}

// Today first. A service leaves yesterday in its list until it has a new one, so what is
// over is dropped here. Of today a low is enough, a day further on has a high.
export function toDays(
  entries: readonly ForecastEntry[],
  type: ForecastType,
  now: number,
  locale?: FormatLocale,
): ForecastDay[] {
  const days =
    type === 'daily'
      ? fromDaily(entries, locale)
      : type === 'twice_daily'
        ? fromHalves(entries, locale)
        : fromHours(entries, now, locale);
  const today = houseDay(now, locale);
  return [...days.values()]
    .map((day) => ({ ...day, daysAhead: calendarDaysBetween(today, day.key) }))
    .filter((day) => (day.daysAhead === 0 ? (day.hi ?? day.lo) != null : day.daysAhead > 0 && day.hi != null))
    .sort((a, b) => a.daysAhead - b.daysAhead);
}

// ---- hours -----------------------------------------------------------------

// Fewer are a number and not a forecast.
const FEWEST_HOURS = 3;

// The next 24 hours, from the hour we are in. The last one is where they end, so a line
// through them reaches it.
export function toHours(
  entries: readonly ForecastEntry[],
  now: number,
  locale?: FormatLocale,
): ForecastHour[] {
  const ahead = hoursInOrder(entries, locale).filter((h) => h.t + h.ms > now && h.entry.temp != null);
  const end = Math.min(now, ahead[0]?.t ?? now) + DAY_MS;
  const hours = ahead
    .filter((h) => h.t <= end)
    .map(({ entry, t, ms }) => ({
      ...{ t, ms, condition: entry.condition, temp: entry.temp!, rain: entry.rain },
    }));
  return hours.length >= FEWEST_HOURS ? hours : [];
}
