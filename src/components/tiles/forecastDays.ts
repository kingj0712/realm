import type { ForecastDay } from '../../hass/live/forecast';

// A day a pane can draw: only of today the high can be missing.
export type DayAhead = ForecastDay & { hi: number };

export const isAhead = (day: ForecastDay): day is DayAhead => day.daysAhead > 0 && day.hi != null;

// Lowest and highest of a stretch, so every bar of it stands on one scale.
export function forecastScale(days: ReadonlyArray<Pick<DayAhead, 'hi' | 'lo'>>): { lo: number; hi: number } {
  const all = days.flatMap((d) => (d.lo == null ? [d.hi] : [d.lo, d.hi]));
  return { lo: Math.min(...all), hi: Math.max(...all) };
}
