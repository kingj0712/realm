import { intlLanguage, type FormatLocale } from '../../format/locale';

// The days of a calendar sheet. No React.
//
// Notes to self: every step here goes by setDate on local dates and never by 24
// hours, or the week of a daylight-saving change has one day twice.

const NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

interface WeekInfo {
  firstDay: number;
}

// 0 is Sunday, like getDay(). From the HA profile, else from the language.
export function firstWeekday(locale: FormatLocale | undefined): number {
  const set = NAMES.indexOf(locale?.first_weekday ?? '');
  if (set >= 0) return set;
  const tag = intlLanguage(locale) ?? new Intl.DateTimeFormat().resolvedOptions().locale;
  // getWeekInfo is a method in new browsers and was a property before that. Older
  // ones have neither; then only the countries that start on Sunday matter.
  const lang = new Intl.Locale(tag).maximize() as Intl.Locale & {
    getWeekInfo?: () => WeekInfo;
    weekInfo?: WeekInfo;
  };
  const info = lang.getWeekInfo?.() ?? lang.weekInfo;
  if (info) return info.firstDay % 7;
  return ['US', 'CA', 'MX', 'JP', 'BR', 'IL', 'AU'].includes(lang.region ?? '') ? 0 : 1;
}

const addDays = (d: Date, days: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);

// The first day of the week `d` is in.
export function weekStart(d: Date, first: number): Date {
  return addDays(d, -((d.getDay() - first + 7) % 7));
}

// `weeks` weeks of seven dates, starting with the week of `from`.
export function weeksFrom(from: Date, weeks: number, first: number): Date[][] {
  const start = weekStart(from, first);
  return Array.from({ length: weeks }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => addDays(start, w * 7 + d)),
  );
}

// All weeks of the month `d` is in: four to six.
export function monthWeeks(d: Date, first: number): Date[][] {
  const start = new Date(d.getFullYear(), d.getMonth(), 1);
  const end = new Date(d.getFullYear(), d.getMonth() + 1, 0);
  const days = Math.round((weekStart(end, first).getTime() - weekStart(start, first).getTime()) / 86_400_000);
  return weeksFrom(start, Math.round(days / 7) + 1, first);
}

// The weeks to show for a date some way off: from this week, `room` of them at
// most. Further away than that, the weeks around the date itself.
export function weeksAround(now: Date, target: Date, room: number, first: number): Date[][] {
  const days = Math.round(
    (weekStart(target, first).getTime() - weekStart(now, first).getTime()) / 86_400_000,
  );
  const apart = Math.round(days / 7);
  if (apart >= 0 && apart < room) return weeksFrom(now, room, first);
  return weeksFrom(addDays(target, -7 * Math.floor((room - 1) / 2)), room, first);
}
