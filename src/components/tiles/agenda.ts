import type { AgendaEvent } from '../../hass/live/calendar';
import type { FormatLocale } from '../../format/locale';
import { DAY_MS } from '../../hass/historySeries';
import { dayStart, isoDay } from '../../format/zone';
import { calendarDaysBetween, formatClock, formatDate, formatWhen } from '../../format/time';

// The words for the events of a calendar. No React. Where they come from and what is still
// ahead is in hass/live/calendar.ts.

export const isOn = (e: AgendaEvent, now: number) => e.start.getTime() <= now;

// The last day an event is on, as a moment in it. The end of an all-day event is the day
// after, and one that ends at midnight is not on that day.
function lastMoment({ start, end }: AgendaEvent): number {
  return end && end > start ? end.getTime() - 1 : start.getTime();
}

// A school holiday, a trip: on since before today, and for a day or more. A night shift is
// none.
export function isLong(e: AgendaEvent, now: number, locale: FormatLocale | undefined): boolean {
  return e.start.getTime() < dayStart(now, 0, locale) && lastMoment(e) + 1 - e.start.getTime() >= DAY_MS;
}

// The order of the pane. It leads with what is next, and by the time they began that was
// the school holiday, for two weeks, with the dentist of this afternoon under "+9 more".
// So the long ones come after everything else of today, the first to end first.
export function inPaneOrder(
  events: readonly AgendaEvent[],
  now: number,
  locale: FormatLocale | undefined,
): AgendaEvent[] {
  const tomorrow = dayStart(now, 1, locale);
  const rest = events.filter((e) => !isLong(e, now, locale));
  return [
    ...rest.filter((e) => e.start.getTime() < tomorrow),
    ...events.filter((e) => isLong(e, now, locale)).sort((a, b) => lastMoment(a) - lastMoment(b)),
    ...rest.filter((e) => e.start.getTime() >= tomorrow),
  ];
}

// How many midnights it goes through.
export const nightsOf = (e: AgendaEvent, locale: FormatLocale | undefined): number =>
  calendarDaysBetween(e.start, lastMoment(e), locale);

// "Today", "Tomorrow", "Sat", "Jan 4", of a moment that is still ahead.
function dayName(ms: number, now: number, locale: FormatLocale | undefined): string {
  // "Jan 4", with no year: this is a list of the coming weeks.
  if (calendarDaysBetween(now, ms, locale) >= 7) return formatDate(ms, { locale, year: false });
  return formatWhen(isoDay(ms, locale), { locale, now });
}

// The day it is listed under. One that started earlier and still runs belongs to today.
export const dayOf = (e: AgendaEvent, now: number, locale: FormatLocale | undefined): string =>
  dayName(Math.max(now, e.start.getTime()), now, locale);

// Beside the day in a list. The hour an event began at says nothing under "Today" when
// that was yesterday.
export function timeOf(e: AgendaEvent, now: number, locale: FormatLocale | undefined): string {
  if (e.allDay) return 'All day';
  if (e.start.getTime() < dayStart(now, 0, locale)) return 'Now';
  return formatClock(e.start, { locale });
}

// In the middle of a line "Tomorrow" is a word like any other. "Sat" and "Jan 4" are not.
const within = (day: string) => (day === 'Tomorrow' ? 'tomorrow' : day);

// The line under the next event: "Tomorrow 9:00 AM", "Now, until 4:00 PM", "Sun to Jan 2".
export function whenLine(e: AgendaEvent, now: number, locale: FormatLocale | undefined): string {
  const day = dayOf(e, now, locale);
  const last = lastMoment(e);
  const until = within(dayName(Math.max(now, last), now, locale));
  // As many days as it still has, from today.
  const further = calendarDaysBetween(now, last, locale) > 0;
  if (e.allDay) {
    if (!isOn(e, now)) return nightsOf(e, locale) > 0 ? `${day} to ${until}` : `${day}, all day`;
    return further ? `Now, until ${until}` : `${day}, all day`;
  }
  if (!isOn(e, now)) return `${day} ${formatClock(e.start, { locale })}`;
  if (!e.end) return 'Now';
  const clock = formatClock(e.end, { locale });
  return `Now, until ${further ? `${until} ${clock}` : clock}`;
}

// The days it is on, from today, for a sheet of the calendar. Never more than the sheet
// can have.
export function daysOn(e: AgendaEvent, now: number, locale: FormatLocale | undefined): Date[] {
  const from = Math.max(now, e.start.getTime());
  const count = Math.min(calendarDaysBetween(from, lastMoment(e), locale), 41) + 1;
  return Array.from({ length: Math.max(1, count) }, (_, i) => new Date(dayStart(from, i, locale)));
}
