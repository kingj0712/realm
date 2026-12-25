// The events of a calendar entity: messages in, an agenda out. No React, and nothing here
// asks Home Assistant for anything (useAgenda.ts does).
//
// Notes to self:
// - Three shapes of one event. The subscription writes its times as text, REST puts them
//   in { dateTime } or { date }, and the entity itself has its next event in message,
//   start_time and end_time ("2026-12-25 09:00:00", on the clock of the house).
// - An all-day event is a date and no moment: it is on the 27th for whoever looks, and
//   its end is the day after its last.
// - Every turn of a recurring event has the same uid, so a uid is no key.
import type { FormatLocale } from '../../format/locale';
import { isDateOnly, parseHaDate } from '../../format/time';
import { dayStart } from '../../format/zone';
import type { Reading } from './shared';

// One event with its times as they were written. Whose clock they are on is worked out in
// toAgenda, because the answer of Home Assistant is shared and the settings are not in it.
export interface CalendarEntry {
  title: string;
  start: string;
  // Empty when nobody said.
  end: string;
  allDay: boolean;
  where: string;
}

export interface AgendaEvent {
  key: string;
  title: string;
  start: Date;
  end: Date | null;
  allDay: boolean;
  where: string;
}

const UNTITLED = 'Untitled event';

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
// Safari only reads "2026-12-25 09:00:00" with a T in it.
const iso = (v: unknown): string => text(v).replace(/^(\d{4}-\d{2}-\d{2}) (?=\d)/, '$1T');

function timeText(v: unknown): string {
  if (typeof v !== 'object' || v === null) return iso(v);
  const { date, dateTime } = v as { date?: unknown; dateTime?: unknown };
  return iso(dateTime ?? date);
}

function toEntry(raw: unknown, title: unknown, from: unknown, to: unknown): CalendarEntry | null {
  const { all_day, location } = raw as Record<string, unknown>;
  const [start, end] = [timeText(from), timeText(to)];
  if (Number.isNaN(parseHaDate(start).getTime())) return null;
  const allDay = all_day === true || isDateOnly(start);
  const written = (s: string) => (allDay ? s.slice(0, 10) : s);
  return {
    title: text(title) || UNTITLED,
    start: written(start),
    end: Number.isNaN(parseHaDate(end).getTime()) ? '' : written(end),
    allDay,
    where: text(location),
  };
}

function toEntries(list: readonly unknown[]): CalendarEntry[] {
  return list
    .filter((raw): raw is Record<string, unknown> => typeof raw === 'object' && raw !== null)
    .map((raw) => toEntry(raw, raw.summary, raw.start, raw.end))
    .filter((entry) => entry != null);
}

// `{ events }` of calendar/event/subscribe. Null says that the service behind the calendar
// did not answer, so what there was stays.
export function readEvents(message: unknown): Reading<CalendarEntry[]> {
  return readEventList((message as { events?: unknown } | null)?.events);
}

// The answer of GET calendars/<entity_id>.
export function readEventList(answer: unknown): Reading<CalendarEntry[]> {
  return Array.isArray(answer) ? { data: toEntries(answer) } : 'failed';
}

// What the entity itself carries. A calendar of Home Assistant has the event that is on
// now or comes next. The demo and some template sensors have a list, in `all_events`.
export function ownEntries(attributes: Record<string, unknown>): CalendarEntry[] {
  if (Array.isArray(attributes.all_events)) return toEntries(attributes.all_events);
  const own = toEntry(attributes, attributes.message, attributes.start_time, attributes.end_time);
  return own ? [own] : [];
}

// An all-day event is over when its last day is, a timed one at its end. One without an
// end has its day, or its moment.
function overAt({ start, end, allDay }: AgendaEvent, locale: FormatLocale | undefined): number {
  if (allDay && (!end || end <= start)) return dayStart(start.getTime(), 1, locale);
  return (end ?? start).getTime();
}

// What is on now and what comes next, soonest first. On one start the whole day goes
// before the hour.
export function toAgenda(
  entries: readonly CalendarEntry[],
  now: number,
  locale?: FormatLocale,
): AgendaEvent[] {
  const seen = new Map<string, number>();
  return entries
    .map((entry): AgendaEvent => {
      const name = `${entry.start}|${entry.title}`;
      const nth = seen.get(name) ?? 0;
      seen.set(name, nth + 1);
      return {
        ...entry,
        key: nth > 0 ? `${name}|${nth}` : name,
        start: parseHaDate(entry.start, locale),
        end: entry.end ? parseHaDate(entry.end, locale) : null,
      };
    })
    .filter((e) => overAt(e, locale) > now)
    .sort((a, b) => a.start.getTime() - b.start.getTime() || Number(b.allDay) - Number(a.allDay));
}
