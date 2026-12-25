// Clock times, dates, ages and durations for panes. One module so a dashboard
// shows one clock format, not 24h on the clock and AM/PM on the pane beside it.
//
// Notes to self:
// - The clock format comes from the HA profile (hass.locale.time_format):
//   '12', '24', 'language' (whatever the HA language uses) or 'system'
//   (whatever the browser uses). No locale at all behaves like 'system'.
// - Times are shown in the browser's time zone, or in the one of the house when the HA
//   profile says so (time_zone: 'server'). Which is which is in zone.ts.
// - The hand-written words ("12 min ago", "Yesterday", "left") are English.
//   Any other language goes through Intl, so a German install gets German.
// - HA sends date-only strings ('2026-05-16') for all-day events and pickup
//   days. Always parse those with parseHaDate, never with new Date().
// - "Is this reading old?" must be answered from a timestamp the integration
//   sets for that purpose (a last_run attribute, a completion time). Do not
//   judge a steady sensor by last_updated: since HA 2024.3 a report that does
//   not change the value moves last_reported and leaves last_updated alone.
import { intlLanguage, isEnglish, wordLanguage, type FormatLocale } from './locale';
import { houseZone, partsAt, timeAt, viewZone } from './zone';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

// A Date, epoch milliseconds, or a string from HA (ISO, or date-only).
export type DateInput = Date | number | string;

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;
const NO_ZONE = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?$/;

// True for a bare calendar date like '2026-05-16'. HA sends these for all-day
// calendar events and for things like a trash pickup date. They carry no time
// and no zone.
export function isDateOnly(s: string): boolean {
  return DATE_ONLY.test(s);
}

// Notes to self: '2026-05-16' must stay May 16 in every time zone.
// new Date(s) treats a date-only string as UTC midnight, which is the evening
// before anywhere west of UTC (a Saturday pickup rendered as Friday in
// Michigan). Build date-only strings from their parts in local time instead.
// A time without a zone ("2026-12-25 09:00:00", as a calendar entity and an
// input_datetime write it) is on the clock of the house. Read on the clock of a tablet
// in Berlin, a visit in Detroit at nine was over before it began.
// Anything that names its zone goes through the normal parser untouched.
export function parseHaDate(s: string, locale?: FormatLocale): Date {
  const day = DATE_ONLY.exec(s);
  if (day) return new Date(timeAt(viewZone(locale), +day[1], +day[2] - 1, +day[3]));
  const m = NO_ZONE.exec(s);
  if (!m) return new Date(s);
  return new Date(timeAt(houseZone(locale), +m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0)));
}

// True when a duration string means "nothing left": '0:00', '00:00',
// '0:00:00', a bare '0' and so on. Appliances report idle with different zero
// padding, so compare the parsed numbers and never the text. Text that is not
// numbers ('Done', an empty string, a dash placeholder) is not treated as
// zero: the caller decides what to do with it.
export function isZeroDuration(s: string): boolean {
  return s
    .trim()
    .split(':')
    .every((p) => /^\d+(\.\d+)?$/.test(p) && Number(p) === 0);
}

// null for anything that is not a real point in time, so every formatter
// below can return '' and leave the fallback text to the caller.
function toDate(input: DateInput | null | undefined, locale?: FormatLocale): Date | null {
  if (input == null || input === '') return null;
  const d =
    input instanceof Date ? input : typeof input === 'string' ? parseHaDate(input, locale) : new Date(input);
  return Number.isNaN(d.getTime()) ? null : d;
}

function nowDate(now?: DateInput): Date {
  return toDate(now) ?? new Date();
}

// ---- clock ---------------------------------------------------------------

const hourCycleByLanguage = new Map<string, boolean>();

// Does this language write times with AM and PM? Asked of Intl, not guessed
// from the language code.
function languageUses12Hour(language: string | undefined): boolean {
  const key = language ?? '';
  let answer = hourCycleByLanguage.get(key);
  if (answer == null) {
    const resolved = new Intl.DateTimeFormat(language, { hour: 'numeric' }).resolvedOptions();
    // hour12 is the direct answer. Older engines leave it out and only
    // report the cycle: h11 and h12 are the AM/PM ones.
    answer = resolved.hour12 ?? (resolved.hourCycle === 'h12' || resolved.hourCycle === 'h11');
    hourCycleByLanguage.set(key, answer);
  }
  return answer;
}

// The dashboard's clock format. Every time on every pane goes through this.
export function uses12HourClock(locale?: FormatLocale): boolean {
  const setting = locale?.time_format;
  if (setting === '12') return true;
  if (setting === '24') return false;
  // 'language' follows the HA language. 'system', an unknown value and no
  // locale at all follow the browser.
  return languageUses12Hour(setting === 'language' ? intlLanguage(locale) : undefined);
}

const dateFormatters = new Map<string, Intl.DateTimeFormat>();

// Intl formatters are slow to build and a clock pane asks every second, so
// each (language, options) pair is built once.
function dateFormatter(
  locale: FormatLocale | undefined,
  options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  const language = intlLanguage(locale);
  const timeZone = viewZone(locale);
  const key = `${language ?? ''}|${timeZone ?? ''}|${JSON.stringify(options)}`;
  let formatter = dateFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(language, { ...options, timeZone });
    dateFormatters.set(key, formatter);
  }
  return formatter;
}

export interface ClockOptions {
  locale?: FormatLocale;
  seconds?: boolean;
  // Force one format for this call. Leave unset to follow the dashboard.
  hour12?: boolean;
}

// "14:02" or "2:02 PM". Empty string for an invalid date.
// 12h uses a bare hour (8:47 PM, not 08:47 PM). 24h pads it (08:47), and uses
// the h23 cycle so midnight is 00:05, never 24:05.
export function formatClock(date: DateInput | null | undefined, opts: ClockOptions = {}): string {
  const d = toDate(date, opts.locale);
  if (!d) return '';
  const twelve = opts.hour12 ?? uses12HourClock(opts.locale);
  const options: Intl.DateTimeFormatOptions = twelve
    ? { hour: 'numeric', minute: '2-digit', hour12: true }
    : { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };
  if (opts.seconds) options.second = '2-digit';
  return dateFormatter(opts.locale, options).format(d);
}

// ---- dates ---------------------------------------------------------------

export interface DateOptions {
  locale?: FormatLocale;
  // Lead with the short weekday: "Thu, Dec 24".
  weekday?: boolean;
  // 'auto' (the default) adds the year only when it is not this year.
  year?: boolean | 'auto';
  now?: DateInput;
}

// "May 14", "Thu, Dec 24", "May 14, 2025". Word order follows the language
// (en-GB gives "14 May").
export function formatDate(date: DateInput | null | undefined, opts: DateOptions = {}): string {
  const d = toDate(date, opts.locale);
  if (!d) return '';
  const year = opts.year ?? 'auto';
  const yearOf = (at: Date) => partsAt(at.getTime(), viewZone(opts.locale)).year;
  const withYear = year === 'auto' ? yearOf(d) !== yearOf(nowDate(opts.now)) : year;
  const options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' };
  if (opts.weekday) options.weekday = 'short';
  if (withYear) options.year = 'numeric';
  return dateFormatter(opts.locale, options).format(d);
}

// "Thu", or "Thursday" and "T" when asked. The name of a day by itself, for the
// head of a forecast column or a calendar week.
export function formatWeekday(
  date: DateInput | null | undefined,
  opts: { locale?: FormatLocale; style?: 'short' | 'long' | 'narrow' } = {},
): string {
  const d = toDate(date, opts.locale);
  if (!d) return '';
  return dateFormatter(opts.locale, { weekday: opts.style ?? 'short' }).format(d);
}

// Whole calendar days from `from` to `to` in local time: 0 the same day, 1
// tomorrow, -1 yesterday. Counted on dates, not on elapsed hours, so 23:50 to
// 00:10 is one day and a 23 or 25 hour day (daylight saving) is still one.
export function calendarDaysBetween(from: DateInput, to: DateInput, locale?: FormatLocale): number {
  const a = toDate(from, locale);
  const b = toDate(to, locale);
  if (!a || !b) return NaN;
  const utc = (d: Date) => {
    const { year, month, day } = partsAt(d.getTime(), viewZone(locale));
    return Date.UTC(year, month, day);
  };
  return Math.round((utc(b) - utc(a)) / DAY);
}

// Milliseconds since `date`. Negative for a time in the future, NaN for an
// invalid date (so `ageMs(x) > limit` is false and nothing is called stale
// by accident).
export function ageMs(date: DateInput | null | undefined, now?: DateInput): number {
  const d = toDate(date);
  return d ? nowDate(now).getTime() - d.getTime() : NaN;
}

// ---- words ---------------------------------------------------------------

type RelativeUnit = 'minute' | 'hour' | 'day' | 'month' | 'year';

// English short forms, written by hand so they read the same in every
// browser. (Intl's short style differs by engine: "12 min. ago", "12m ago".)
const ENGLISH_UNIT: Record<RelativeUnit, string> = {
  minute: 'min',
  hour: 'h',
  day: 'd',
  month: 'mo',
  year: 'y',
};

const relativeFormatters = new Map<string, Intl.RelativeTimeFormat>();

function relativeFormatter(language: string, numeric: 'always' | 'auto'): Intl.RelativeTimeFormat {
  const key = `${language}|${numeric}`;
  let formatter = relativeFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.RelativeTimeFormat(language, { numeric, style: 'short' });
    relativeFormatters.set(key, formatter);
  }
  return formatter;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// True when the hand-written English words should be used: for English, and
// on a browser too old to have Intl.RelativeTimeFormat (Safari before 14),
// where English words beat a crashed pane.
function writesEnglish(locale?: FormatLocale): boolean {
  return isEnglish(locale) || typeof Intl.RelativeTimeFormat !== 'function';
}

// `value` units in the past (negative) or the future (positive).
function relativeText(value: number, unit: RelativeUnit, locale?: FormatLocale): string {
  if (writesEnglish(locale)) {
    const amount = `${Math.abs(value)} ${ENGLISH_UNIT[unit]}`;
    return value < 0 ? `${amount} ago` : `in ${amount}`;
  }
  return relativeFormatter(wordLanguage(locale), 'always').format(value, unit);
}

function nowText(locale?: FormatLocale): string {
  return writesEnglish(locale) ? 'now' : relativeFormatter(wordLanguage(locale), 'auto').format(0, 'second');
}

// "Yesterday", "Today", "Tomorrow" for offsets -1, 0 and 1.
function dayWord(offset: -1 | 0 | 1, locale?: FormatLocale): string {
  if (writesEnglish(locale)) return offset === 0 ? 'Today' : offset < 0 ? 'Yesterday' : 'Tomorrow';
  return capitalize(relativeFormatter(wordLanguage(locale), 'auto').format(offset, 'day'));
}

export interface RelativeOptions {
  locale?: FormatLocale;
  // Defaults to the current time. Tests and tiles that tick pass their own.
  now?: DateInput;
}

// How long ago, as a short label: "now", "12 min ago", "3 h ago", "2 d ago",
// "7 mo ago", "2 y ago". Always relative, for freshness labels ("last run
// 3 h ago"). A time in the future (clock skew between HA and the browser)
// reads "now". Use formatWhen when the reader wants to know WHEN it happened.
export function formatAge(date: DateInput | null | undefined, opts: RelativeOptions = {}): string {
  const age = ageMs(date, opts.now);
  if (Number.isNaN(age)) return '';
  if (age < MINUTE) return nowText(opts.locale);
  if (age < HOUR) return relativeText(-Math.floor(age / MINUTE), 'minute', opts.locale);
  if (age < DAY) return relativeText(-Math.floor(age / HOUR), 'hour', opts.locale);
  const days = Math.floor(age / DAY);
  if (days < 60) return relativeText(-days, 'day', opts.locale);
  if (days < 730) return relativeText(-Math.floor(days / 30), 'month', opts.locale);
  return relativeText(-Math.floor(days / 365), 'year', opts.locale);
}

// A point in time in the shortest form that is still unambiguous.
//   Past:   "now", "12 min ago", "10:30", "Yesterday 10:30", "Mon 10:30", "May 14"
//   Future: "in 12 min", "9:00 AM", "Tomorrow 9:00 AM", "Mon 9:00 AM", "May 14"
// A date-only string has no time of day, so it reads "Today", "Tomorrow",
// "Sat" or "May 16". Another year adds the year. Empty string for an invalid
// date.
export function formatWhen(date: DateInput | null | undefined, opts: RelativeOptions = {}): string {
  const { locale } = opts;
  const d = toDate(date, locale);
  if (!d) return '';
  const now = nowDate(opts.now);
  const allDay = typeof date === 'string' && isDateOnly(date);
  const days = calendarDaysBetween(now, d, locale);

  if (!allDay) {
    const diff = d.getTime() - now.getTime();
    const minutes = Math.floor(Math.abs(diff) / MINUTE);
    if (minutes < 1) return nowText(locale);
    if (minutes < 60) return relativeText(diff < 0 ? -minutes : minutes, 'minute', locale);
  }
  const clock = allDay ? '' : formatClock(d, { locale });
  const join = (lead: string) => (clock ? `${lead} ${clock}` : lead);

  if (days === 0) return allDay ? dayWord(0, locale) : clock;
  if (days === -1 || days === 1) return join(dayWord(days, locale));
  if (Math.abs(days) < 7) return join(dateFormatter(locale, { weekday: 'short' }).format(d));
  return formatDate(d, { locale, now });
}

// A point in the past for the middle of a sentence ("Offline since ..."):
// "14:02" today, "Wed 14:02" in the last week, "May 14" before that. No
// relative words, so it stays true while the pane sits there unrefreshed.
// Last evening is without its day too: at a quarter past midnight "since 22:46" says
// it all, and "since Thu 22:46" was cut off in half the panes, every night.
const LAST_NIGHT_MS = 12 * 3_600_000;
export function formatSince(date: DateInput | null | undefined, opts: RelativeOptions = {}): string {
  const { locale } = opts;
  const d = toDate(date, locale);
  if (!d) return '';
  const now = nowDate(opts.now);
  const days = Math.abs(calendarDaysBetween(now, d, locale));
  const clock = formatClock(d, { locale });
  if (days === 0 || Math.abs(now.getTime() - d.getTime()) < LAST_NIGHT_MS) return clock;
  if (days < 7) return `${dateFormatter(locale, { weekday: 'short' }).format(d)} ${clock}`;
  return formatDate(d, { locale, now });
}

// ---- durations -----------------------------------------------------------

const unitFormatters = new Map<string, Intl.NumberFormat>();

// "48 min", "2 h", "3 d". English by hand, other languages from Intl.
function amount(value: number, unit: 'minute' | 'hour' | 'day', locale?: FormatLocale): string {
  const english = `${value} ${ENGLISH_UNIT[unit]}`;
  if (isEnglish(locale)) return english;
  const language = wordLanguage(locale);
  const key = `${language}|${unit}`;
  let formatter = unitFormatters.get(key);
  if (!formatter) {
    try {
      formatter = new Intl.NumberFormat(language, { style: 'unit', unit, unitDisplay: 'short' });
    } catch {
      // Unit formatting is newer than the rest of Intl (Safari 14.1).
      return english;
    }
    unitFormatters.set(key, formatter);
  }
  return formatter.format(value);
}

// A length of time in words, at most two units: "under 1 min", "48 min",
// "1 h 5 min", "2 h", "2 d 3 h". Rounded to the minute. This is for text that
// is read, not watched: a live ticking timer shows m:ss, which is the timer
// pane's own business. Negative and invalid input count as zero.
export function formatDuration(ms: number, opts: { locale?: FormatLocale } = {}): string {
  const { locale } = opts;
  const total = Number.isFinite(ms) ? Math.max(0, Math.round(ms / MINUTE)) : 0;
  if (total < 1) return isEnglish(locale) ? 'under 1 min' : `< ${amount(1, 'minute', locale)}`;
  if (total < 60) return amount(total, 'minute', locale);
  if (total < 24 * 60) {
    const hours = Math.floor(total / 60);
    const minutes = total % 60;
    return minutes
      ? `${amount(hours, 'hour', locale)} ${amount(minutes, 'minute', locale)}`
      : amount(hours, 'hour', locale);
  }
  // Round to the hour first so 1 d 23 h 40 min becomes 2 d, not "1 d 24 h".
  const totalHours = Math.round(total / 60);
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  return hours
    ? `${amount(days, 'day', locale)} ${amount(hours, 'hour', locale)}`
    : amount(days, 'day', locale);
}

// How long something has been the case, as one unit: "under 1 min", "12 min",
// "3 h", "2 d". Always rounded down, so "3 h" never means "nearly three". For
// the time in state in a pane header, where formatDuration's "3 h 12 min" is
// more than the reader needs and would change every minute.
export function formatElapsed(ms: number, opts: { locale?: FormatLocale } = {}): string {
  const { locale } = opts;
  const total = Number.isFinite(ms) ? Math.max(0, Math.floor(ms / MINUTE)) : 0;
  if (total < 1) return isEnglish(locale) ? 'under 1 min' : `< ${amount(1, 'minute', locale)}`;
  if (total < 60) return amount(total, 'minute', locale);
  if (total < 24 * 60) return amount(Math.floor(total / 60), 'hour', locale);
  return amount(Math.floor(total / (24 * 60)), 'day', locale);
}
