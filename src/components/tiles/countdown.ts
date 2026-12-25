import type { FormatLocale } from '../../format/locale';
import { calendarDaysBetween, isDateOnly, parseHaDate } from '../../format/time';
import { houseZone, partsAt, timeAt, viewZone } from '../../format/zone';

export type Repeat = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly';

const HOUR = 3_600_000;

// The date `n` steps after `start`. Counted from the start each time and with the
// day clamped to its month, so the 31st stays the 31st where there is one (one
// month at a time it fell to the 28th and never came back).
function step(start: Date, repeat: Repeat, n: number, zone: string | undefined): Date {
  const { year: y, month: m, day: d, hour, minute, second } = partsAt(start.getTime(), zone);
  const at = (year: number, month: number, day: number) =>
    new Date(timeAt(zone, year, month, day, hour, minute, second));
  if (repeat === 'daily') return at(y, m, d + n);
  if (repeat === 'weekly') return at(y, m, d + 7 * n);
  const months = m + (repeat === 'yearly' ? 12 * n : n);
  const last = new Date(y, months + 1, 0).getDate();
  return at(y, months, Math.min(d, last));
}

export interface Target {
  at: Date;
  // A date with no time: the whole day is the day.
  allDay: boolean;
}

// The target, or its next turn when it repeats. Null when the text is not a date.
// A day without a time is not over until midnight, so on the day itself a yearly
// birthday says Today and not "365 days".
export function nextTarget(iso: string, repeat: Repeat, now: number, locale?: FormatLocale): Target | null {
  const start = parseHaDate(iso, locale);
  if (Number.isNaN(start.getTime())) return null;
  const allDay = isDateOnly(iso);
  const over = (d: Date) => (allDay ? calendarDaysBetween(now, d, locale) < 0 : d.getTime() < now);
  if (repeat === 'none' || !over(start)) return { at: start, allDay };
  // Every day at seven is seven on the clock of the house.
  const zone = allDay ? viewZone(locale) : houseZone(locale);
  const days = Math.max(0, calendarDaysBetween(start, now, locale));
  // Jump close to now and walk the last few steps.
  let n = Math.max(1, Math.floor(days / { daily: 1, weekly: 7, monthly: 31, yearly: 366 }[repeat]) - 1);
  while (over(step(start, repeat, n, zone))) n += 1;
  return { at: step(start, repeat, n, zone), allDay };
}

// What the big number says, in the unit a person would use.
export type TimeLeft =
  | { kind: 'days'; days: number } // two or more
  | { kind: 'word'; word: 'Today' | 'Tomorrow' }
  | { kind: 'span'; ms: number } // later today, in hours and minutes
  | { kind: 'clock'; ms: number } // under an hour, ticking
  | { kind: 'past'; days: number };

export function timeLeft({ at, allDay }: Target, now: number, locale?: FormatLocale): TimeLeft {
  const days = calendarDaysBetween(now, at, locale);
  const ms = at.getTime() - now;
  if (allDay ? days < 0 : ms <= 0) return { kind: 'past', days: Math.max(0, -days) };
  if (days > 1) return { kind: 'days', days };
  if (days === 1) return { kind: 'word', word: 'Tomorrow' };
  if (allDay) return { kind: 'word', word: 'Today' };
  return ms < HOUR ? { kind: 'clock', ms } : { kind: 'span', ms };
}

// "31:04". Rounded up, so it reads 0:01 until the very end.
export function clockText(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
