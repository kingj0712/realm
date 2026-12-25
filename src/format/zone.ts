// Which clock a time is read and written on.
//
// Notes to self:
// - Two zones. The HOUSE's is where Home Assistant runs (hass.config.time_zone). It
//   writes some times without a zone ("2026-12-25 09:00:00" for a calendar event), and
//   those are always on the clock of the house. The VIEW's is what the panes print in:
//   the browser's, unless the HA profile says the server's (locale.time_zone).
// - On nearly every screen the two are one and the same. Then everything here is the
//   browser's own Date, with none of the work below.
// - A calendar day, or an hour on an axis, is not a moment and has no zone. Such a
//   "floating" date is a Date at that day or hour on the browser's clock. Print it
//   with floating(locale), or a server zone moves it to the day before.
import type { FormatLocale } from './locale';

const zones = new Map<string, string | undefined>();
let browser: string | undefined;

// Undefined for the browser's own zone, and for a name it does not know.
function known(zone: string | undefined): string | undefined {
  if (!zone) return undefined;
  if (!zones.has(zone)) {
    browser ??= new Intl.DateTimeFormat().resolvedOptions().timeZone;
    let ok: string | undefined;
    try {
      ok = new Intl.DateTimeFormat('en-US', { timeZone: zone }).resolvedOptions().timeZone;
    } catch {
      ok = undefined;
    }
    zones.set(zone, ok === browser ? undefined : ok);
  }
  return zones.get(zone);
}

export const houseZone = (locale?: FormatLocale): string | undefined => known(locale?.house_zone);
export const viewZone = (locale?: FormatLocale): string | undefined =>
  locale?.time_zone === 'server' ? houseZone(locale) : undefined;

// The same settings for a date that has no zone.
export const floating = (locale: FormatLocale | undefined): FormatLocale | undefined =>
  locale && viewZone(locale) ? { ...locale, time_zone: 'local' } : locale;

export interface ClockParts {
  year: number;
  // 0 is January, as in Date.
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

const readers = new Map<string, Intl.DateTimeFormat>();

export function partsAt(ms: number, zone: string | undefined): ClockParts {
  if (!zone) {
    const d = new Date(ms);
    return {
      year: d.getFullYear(),
      month: d.getMonth(),
      day: d.getDate(),
      hour: d.getHours(),
      minute: d.getMinutes(),
      second: d.getSeconds(),
    };
  }
  let reader = readers.get(zone);
  if (!reader) {
    reader = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
    readers.set(zone, reader);
  }
  const at: Record<string, number> = {};
  for (const { type, value } of reader.formatToParts(ms)) at[type] = Number(value);
  return {
    year: at.year,
    month: at.month - 1,
    day: at.day,
    hour: at.hour,
    minute: at.minute,
    second: at.second,
  };
}

// The moment a clock in that zone shows this. Day 0 or minute 90 run over into the
// next unit, as they do in Date.
export function timeAt(
  zone: string | undefined,
  year: number,
  month: number,
  day: number,
  hour: number = 0,
  minute: number = 0,
  second: number = 0,
): number {
  if (!zone) return new Date(year, month, day, hour, minute, second).getTime();
  const wanted = Date.UTC(year, month, day, hour, minute, second);
  const ahead = (ms: number) => {
    const p = partsAt(ms, zone);
    return Date.UTC(p.year, p.month, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
  };
  // Twice: near a clock change the first guess is read with the offset of the other
  // side of it.
  const before = ahead(wanted - ahead(wanted));
  const found = wanted - before;
  const after = ahead(found);
  // No clock ever showed it: they went forward over it. Then it is the moment they did, as
  // it is for Date. In Chile that is a midnight, and the day began at eleven the evening
  // before, under the name of the day before.
  return after === before ? found : wanted - Math.min(before, after);
}

// Midnight of the day `ms` is in, or `days` days further on.
export function dayStart(ms: number, days: number = 0, locale?: FormatLocale): number {
  const zone = viewZone(locale);
  const { year, month, day } = partsAt(ms, zone);
  return timeAt(zone, year, month, day + days);
}

// The same on the clock of the house, which is where a day of its meters begins.
export function houseDate(ms: number, locale?: FormatLocale): Date {
  const { year, month, day } = partsAt(ms, houseZone(locale));
  return new Date(year, month, day);
}

// The day `ms` is in as a floating date, for a sheet of the calendar.
export function calendarDate(ms: number, locale?: FormatLocale): Date {
  const { year, month, day } = partsAt(ms, viewZone(locale));
  return new Date(year, month, day);
}

const two = (n: number) => String(n).padStart(2, '0');

// The same as text, the way Home Assistant writes a day: "2026-12-24".
export function isoDay(ms: number, locale?: FormatLocale): string {
  const { year, month, day } = partsAt(ms, viewZone(locale));
  return `${year}-${two(month + 1)}-${two(day)}`;
}
