import { HOUR_MS, type ForecastDay, type ForecastHour } from '../../hass';
import type { FormatLocale } from '../../format/locale';
import { hourText } from './plotAxis';

// A day a pane can draw: only of today the high can be missing. `name` in place of its
// weekday, and `night` for a sky with the moon in it, are for the hours below.
export type DayAhead = ForecastDay & { hi: number; name?: string; night?: boolean };

export const isAhead = (day: ForecastDay): day is DayAhead => day.daysAhead > 0 && day.hi != null;

// Lowest and highest of a stretch, so every bar of it stands on one scale.
export function forecastScale(days: ReadonlyArray<Pick<DayAhead, 'hi' | 'lo'>>): { lo: number; hi: number } {
  const all = days.flatMap((d) => (d.lo == null ? [d.hi] : [d.lo, d.hi]));
  return { lo: Math.min(...all), hi: Math.max(...all) };
}

// This many days are a forecast. A service that only has hours knows one or two, and those
// were a lonely column in a pane of half a screen.
export const FEW_DAYS = 3;
const EVERY_HOURS = 3;

// The columns of the days, filled with hours: every third one from the next full hour on.
export function hoursAhead(
  hours: readonly ForecastHour[],
  now: number,
  sun: { rises: number; sets: number } | null,
  locale: FormatLocale | undefined,
): DayAhead[] {
  const next = hours.filter((h) => h.t > now);
  const first = next[0]?.t ?? 0;
  // It sets before it rises again while it is up.
  const isNight = (t: number) =>
    sun != null && (sun.sets < sun.rises ? t >= sun.sets && t < sun.rises : t < sun.rises || t >= sun.sets);
  return next
    .filter((h) => Math.round((h.t - first) / HOUR_MS) % EVERY_HOURS === 0)
    .map((h) => ({
      ...{ key: String(h.t), name: hourText(h.t, locale), condition: h.condition, night: isNight(h.t) },
      // A dry hour needs no 0%, as a dry day.
      ...{ hi: h.temp, lo: null, rain: h.rain || null, daysAhead: 0 },
    }));
}
