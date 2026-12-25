import type { FormatLocale } from '../../format/locale';
import { calendarDaysBetween } from '../../format/time';
import { parseNumber } from '../../format/value';

// The daily forecast of a weather entity, read from its attributes. No React.
export interface ForecastDay {
  key: string;
  condition: string;
  hi: number;
  lo: number | null;
  // Chance of rain or snow, in percent. Null when the service does not say, or
  // says none: a dry day needs no "0%".
  rain: number | null;
  daysAhead: number;
}

export function readForecast(raw: unknown, now: number, locale?: FormatLocale): ForecastDay[] {
  if (!Array.isArray(raw)) return [];
  const days: ForecastDay[] = [];
  for (const entry of raw as Array<Record<string, unknown>>) {
    const at = typeof entry?.datetime === 'string' ? entry.datetime : '';
    const hi = parseNumber(entry?.temperature);
    const daysAhead = calendarDaysBetween(now, at, locale);
    // Yesterday's entry stays in the list until the service updates.
    if (hi == null || !(daysAhead >= 0)) continue;
    const chance = parseNumber(entry.precipitation_probability);
    days.push({
      key: at,
      condition: String(entry.condition ?? ''),
      hi,
      lo: parseNumber(entry.templow),
      rain: chance != null && chance >= 5 ? Math.round(chance) : null,
      daysAhead,
    });
  }
  return days;
}

// Lowest and highest of a stretch, so every bar of it stands on one scale.
export function forecastScale(days: readonly ForecastDay[]): { lo: number; hi: number } {
  const all = days.flatMap((d) => (d.lo == null ? [d.hi] : [d.lo, d.hi]));
  return { lo: Math.min(...all), hi: Math.max(...all) };
}
