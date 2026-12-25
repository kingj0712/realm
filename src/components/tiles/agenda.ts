import type { FormatLocale } from '../../format/locale';
import { dayStart, isoDay } from '../../format/zone';
import {
  calendarDaysBetween,
  formatClock,
  formatDate,
  formatWhen,
  isDateOnly,
  parseHaDate,
} from '../../format/time';

// The events of a calendar entity, ready to print. No React.
export interface AgendaEvent {
  key: string;
  title: string;
  start: Date;
  end: Date | null;
  allDay: boolean;
  where: string;
}

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
// Home Assistant writes the next event of a calendar as "2026-12-25 09:00:00".
// Safari only reads that with a T in it.
const iso = (v: unknown): string => text(v).replace(/^(\d{4}-\d{2}-\d{2}) (?=\d)/, '$1T');

function toEvent(
  raw: Record<string, unknown>,
  title: string,
  from: string,
  to: string,
  allDay: boolean,
  locale: FormatLocale | undefined,
) {
  const start = parseHaDate(from, locale);
  if (!title || Number.isNaN(start.getTime())) return null;
  const end = to ? parseHaDate(to, locale) : null;
  const event: AgendaEvent = {
    key: `${from}|${title}`,
    title,
    start,
    end: end && !Number.isNaN(end.getTime()) ? end : null,
    allDay,
    where: text(raw.location),
  };
  return event;
}

// When it is over. An all-day event with no end takes its day, a timed one its
// moment. (The end of an all-day event is the day after its last.)
function overAt(e: AgendaEvent, locale: FormatLocale | undefined): number {
  if (e.end) return e.end.getTime();
  return e.allDay ? dayStart(e.start.getTime(), 1, locale) : e.start.getTime();
}

// What is on now and what comes next, soonest first.
// Notes to self: `all_events` is what the demo and some template calendars carry.
// A plain Home Assistant calendar entity has only its current or next event, in
// message, start_time and end_time. That is one event, and it is true, so the pane
// shows it until the list can be fetched.
export function readAgenda(
  attributes: Record<string, unknown>,
  now: number,
  locale?: FormatLocale,
): AgendaEvent[] {
  const list = Array.isArray(attributes.all_events)
    ? attributes.all_events
        .filter((e): e is Record<string, unknown> => typeof e === 'object' && e !== null)
        .map((e) => toEvent(e, text(e.summary), iso(e.start), iso(e.end), isDateOnly(iso(e.start)), locale))
    : [readOwn(attributes, locale)];
  return list
    .filter((e): e is AgendaEvent => e != null && overAt(e, locale) > now)
    .sort((a, b) => a.start.getTime() - b.start.getTime());
}

function readOwn(attributes: Record<string, unknown>, locale: FormatLocale | undefined) {
  const allDay = attributes.all_day === true;
  const day = (v: unknown) => (allDay ? iso(v).slice(0, 10) : iso(v));
  return toEvent(
    attributes,
    text(attributes.message),
    day(attributes.start_time),
    day(attributes.end_time),
    allDay,
    locale,
  );
}

export const isOn = (e: AgendaEvent, now: number) => e.start.getTime() <= now;

// "Today", "Tomorrow", "Sat", "Jan 4". One that started earlier and still runs
// belongs to today.
export function dayOf(e: AgendaEvent, now: number, locale: FormatLocale | undefined): string {
  const ahead = calendarDaysBetween(now, e.start, locale);
  // "Jan 4", with no year: this is a list of the coming weeks.
  if (ahead >= 7) return formatDate(e.start, { locale, year: false });
  return formatWhen(isoDay(ahead < 0 ? now : e.start.getTime(), locale), { locale, now });
}

export const timeOf = (e: AgendaEvent, locale: FormatLocale | undefined): string =>
  e.allDay ? 'All day' : formatClock(e.start, { locale });

// The line under the next event: "Tomorrow 9:00 AM", "Now, until 4:00 PM".
export function whenLine(e: AgendaEvent, now: number, locale: FormatLocale | undefined): string {
  const day = dayOf(e, now, locale);
  if (e.allDay) return `${day}, all day`;
  if (!isOn(e, now)) return `${day} ${formatClock(e.start, { locale })}`;
  return e.end ? `Now, until ${formatClock(e.end, { locale })}` : 'Now';
}
