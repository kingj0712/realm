import { DAY_MS, type AgendaEvent } from '../../hass';
import type { FormatLocale } from '../../format/locale';
import { dayStart, isoDay } from '../../format/zone';
import { calendarDaysBetween, formatClock, formatDate, formatWeekday, formatWhen } from '../../format/time';

// The words for the events of a calendar. No React. Where they come from and what is still
// ahead is in hass/live/calendar.ts.

export const isOn = (e: AgendaEvent, now: number) => e.start.getTime() <= now;

// The last day an event is on, as a moment in it. The end of an all-day event is the day
// after, and one that ends at midnight is not on that day.
function lastMoment({ start, end }: AgendaEvent): number {
  return end && end > start ? end.getTime() - 1 : start.getTime();
}

// How many midnights it goes through.
export const nightsOf = (e: AgendaEvent, locale: FormatLocale | undefined): number =>
  calendarDaysBetween(e.start, lastMoment(e), locale);

// A school holiday, a trip: through at least one midnight, and for a day or more. A night
// shift is none.
export const isLong = (e: AgendaEvent, locale: FormatLocale | undefined): boolean =>
  nightsOf(e, locale) > 0 && lastMoment(e) + 1 - e.start.getTime() >= DAY_MS;

// The order of the pane, which leads with what is next. By the time they began that was
// the school holiday, for two weeks, with the dentist of this afternoon under "+9 more".
// So today comes first, what has an hour before what takes all day, then the long ones, the
// first to end first, then what is later.
// Notes to self: and the big one is never a long one when there is something else until
// the end of tomorrow. On the first day of the holiday, and on every evening of it, the
// headline was the thing everybody knew.
export function inPaneOrder(
  events: readonly AgendaEvent[],
  now: number,
  locale: FormatLocale | undefined,
): AgendaEvent[] {
  const tomorrow = dayStart(now, 1, locale);
  const begun = events.filter((e) => e.start.getTime() < tomorrow);
  const today = begun.filter((e) => !isLong(e, locale));
  const ordered = [
    ...today.filter((e) => !e.allDay),
    ...today.filter((e) => e.allDay),
    ...begun.filter((e) => isLong(e, locale)).sort((a, b) => lastMoment(a) - lastMoment(b)),
    ...events.filter((e) => e.start.getTime() >= tomorrow),
  ];
  const lead = ordered.find((e) => mayLead(e, now, locale)) ?? ordered[0];
  return lead ? [lead, ...ordered.filter((e) => e !== lead)] : [];
}

// Today or tomorrow, or on already.
export const isSoon = (e: AgendaEvent, now: number, locale: FormatLocale | undefined): boolean =>
  e.start.getTime() < dayStart(now, 2, locale);
const mayLead = (e: AgendaEvent, now: number, locale: FormatLocale | undefined): boolean =>
  isSoon(e, now, locale) && !isLong(e, locale);

// A long one, while the rest of the calendar is not there yet: something else may come
// before it, and nobody knows whether there is anything.
export const isUnsure = (e: AgendaEvent, now: number, locale: FormatLocale | undefined): boolean =>
  isLong(e, locale) && isSoon(e, now, locale);

// How many more there are today, besides the one that is big. A holiday is none of them.
export const moreToday = (
  rest: readonly AgendaEvent[],
  now: number,
  locale: FormatLocale | undefined,
): number => rest.filter((e) => e.start.getTime() < dayStart(now, 1, locale) && !isLong(e, locale)).length;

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
// that was yesterday, and of a long one it is the end somebody wants to know.
export function timeOf(e: AgendaEvent, now: number, locale: FormatLocale | undefined): string {
  if (isLong(e, locale) && calendarDaysBetween(now, lastMoment(e), locale) > 0) {
    // "to tomorrow" is as wide as the column, and the title begins behind it.
    const last = lastMoment(e);
    const isNear = calendarDaysBetween(now, last, locale) < 7;
    return `to ${isNear ? formatWeekday(last, { locale }) : dayName(last, now, locale)}`;
  }
  if (e.allDay) return 'All day';
  if (e.start.getTime() < dayStart(now, 0, locale)) return 'Now';
  return formatClock(e.start, { locale });
}

// The two of them over the title, where a pane is narrow: "Tomorrow 9:00 AM", "Until Jan 1".
export function overText(e: AgendaEvent, now: number, locale: FormatLocale | undefined): string {
  const time = timeOf(e, now, locale);
  if (time === 'Now') return time;
  const isGoing = isOn(e, now) && isLong(e, locale) && calendarDaysBetween(now, lastMoment(e), locale) > 0;
  return isGoing
    ? `Until ${within(dayName(lastMoment(e), now, locale))}`
    : `${dayOf(e, now, locale)} ${time}`;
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
