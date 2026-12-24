import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ageMs,
  calendarDaysBetween,
  formatAge,
  formatClock,
  formatDate,
  formatDuration,
  formatElapsed,
  formatRemaining,
  formatSince,
  formatWhen,
  isDateOnly,
  isZeroDuration,
  parseHaDate,
  uses12HourClock,
} from './time';

// Notes to self:
// - Every date in here is built from LOCAL parts (new Date(y, m, d, h, min)),
//   so the tests give the same answers in Michigan, in UTC on CI and anywhere
//   else. Do not write ISO strings with a Z or an offset for wall-clock tests.
// - The unit tests run with the zone pinned to America/Detroit all the same
//   (vitest.global-setup.ts). The pin is for parseHaDate: in UTC the buggy
//   parse and the fixed one agree, so its tests could not fail on CI.
// - Newer ICU puts a narrow no-break space before AM and PM, older ICU a
//   plain space. plain() folds every kind of space into one plain space.
const plain = (s: string) => s.replace(/\s/g, ' ');

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

const EN_12 = { language: 'en', time_format: '12' };
const EN_24 = { language: 'en', time_format: '24' };

// Thursday, December 24 2026, 15:00 local.
const NOW = new Date(2026, 11, 24, 15, 0, 0);
const at = (offsetMs: number) => new Date(NOW.getTime() + offsetMs);

afterEach(() => {
  vi.useRealTimers();
});

describe('unit test time zone', () => {
  it('is pinned west of UTC, where a date-only string is the trap', () => {
    // vitest.global-setup.ts sets the zone. If this fails the pin is not
    // being applied, and the parseHaDate tests below can no longer catch the
    // bug they guard: in UTC the naive parse and the fixed one agree.
    expect(new Date(2026, 4, 16).getTimezoneOffset()).toBeGreaterThan(0);
    expect(new Date('2026-05-16').getDate()).toBe(15);
  });
});

describe('isDateOnly', () => {
  it('accepts a bare calendar date and nothing else', () => {
    expect(isDateOnly('2026-05-16')).toBe(true);
    expect(isDateOnly('2026-05-16T00:00:00')).toBe(false);
    expect(isDateOnly('2026-05-16T12:00:00+00:00')).toBe(false);
    expect(isDateOnly('May 16')).toBe(false);
    expect(isDateOnly('')).toBe(false);
  });
});

describe('parseHaDate', () => {
  it('keeps a date-only string on its own calendar day in local time', () => {
    // The old new Date('2026-05-16') was UTC midnight, so west of UTC the
    // local getters said May 15. Local parts must say the 16th everywhere.
    const d = parseHaDate('2026-05-16');
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(4);
    expect(d.getDate()).toBe(16);
    expect(d.getHours()).toBe(0);
    expect(d.getMinutes()).toBe(0);
  });

  it('names the right weekday for a date-only string', () => {
    // 2026-05-16 is a Saturday. The bug rendered it as Friday.
    expect(parseHaDate('2026-05-16').getDay()).toBe(6);
  });

  it('handles the first and last day of a year', () => {
    expect(parseHaDate('2026-01-01').getFullYear()).toBe(2026);
    expect(parseHaDate('2026-01-01').getDate()).toBe(1);
    const nye = parseHaDate('2026-12-31');
    expect([nye.getFullYear(), nye.getMonth(), nye.getDate()]).toEqual([2026, 11, 31]);
  });

  it('leaves strings that carry a time to the normal parser', () => {
    const local = parseHaDate('2026-05-14T15:00:00');
    expect(local.getTime()).toBe(new Date('2026-05-14T15:00:00').getTime());
    const zoned = parseHaDate('2026-05-14T15:00:00+00:00');
    expect(zoned.getTime()).toBe(Date.UTC(2026, 4, 14, 15, 0, 0));
  });

  it('returns an invalid date for text that is not a date', () => {
    expect(Number.isNaN(parseHaDate('not a date').getTime())).toBe(true);
  });
});

describe('isZeroDuration', () => {
  it('treats every zero padding as zero', () => {
    expect(isZeroDuration('0:00')).toBe(true);
    expect(isZeroDuration('00:00')).toBe(true);
    expect(isZeroDuration('0:00:00')).toBe(true);
    expect(isZeroDuration(' 00:00 ')).toBe(true);
    expect(isZeroDuration('0')).toBe(true);
  });

  it('does not hide a duration with time left', () => {
    expect(isZeroDuration('0:32')).toBe(false);
    expect(isZeroDuration('1:00')).toBe(false);
    expect(isZeroDuration('0:00:05')).toBe(false);
  });

  it('does not treat words or blanks as zero', () => {
    expect(isZeroDuration('')).toBe(false);
    expect(isZeroDuration('Done')).toBe(false);
    expect(isZeroDuration('-:--')).toBe(false);
  });
});

describe('uses12HourClock', () => {
  it('obeys an explicit 12 or 24 in the HA profile', () => {
    expect(uses12HourClock({ language: 'de', time_format: '12' })).toBe(true);
    expect(uses12HourClock({ language: 'en', time_format: '24' })).toBe(false);
  });

  // The test above cannot tell "obeyed the setting" from "fell through to
  // the browser" on a machine whose own clock format already matches: with
  // the '12' branch deleted it still passed on a 12-hour runner. These two
  // pin the browser to the OPPOSITE format first. A fresh copy of the module
  // is loaded each time because it remembers the browser's answer.
  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function withBrowserLanguage(language: string) {
    const RealFormat = Intl.DateTimeFormat;
    vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(function (
      locales?: Intl.LocalesArgument,
      options?: Intl.DateTimeFormatOptions,
    ) {
      return new RealFormat(locales ?? language, options);
    } as typeof Intl.DateTimeFormat);
    vi.resetModules();
    return import('./time');
  }

  it('obeys an explicit 12 on a browser that is 24-hour itself', async () => {
    const fresh = await withBrowserLanguage('de');
    // Proof the stub took: left to the browser, this is a 24-hour clock.
    expect(fresh.uses12HourClock()).toBe(false);
    expect(fresh.uses12HourClock({ language: 'de', time_format: '12' })).toBe(true);
    expect(plain(fresh.formatClock(new Date(2026, 11, 24, 20, 47), { locale: { time_format: '12' } }))).toBe(
      '8:47 PM',
    );
  });

  it('obeys an explicit 24 on a browser that is 12-hour itself', async () => {
    const fresh = await withBrowserLanguage('en-US');
    expect(fresh.uses12HourClock()).toBe(true);
    expect(fresh.uses12HourClock({ language: 'en', time_format: '24' })).toBe(false);
    expect(fresh.formatClock(new Date(2026, 11, 24, 20, 47), { locale: { time_format: '24' } })).toBe(
      '20:47',
    );
  });

  it('follows the HA language when the profile says "language"', () => {
    expect(uses12HourClock({ language: 'en', time_format: 'language' })).toBe(true);
    expect(uses12HourClock({ language: 'en-US', time_format: 'language' })).toBe(true);
    expect(uses12HourClock({ language: 'de', time_format: 'language' })).toBe(false);
    expect(uses12HourClock({ language: 'fr', time_format: 'language' })).toBe(false);
  });

  it('follows the browser for "system", for an unknown setting and for no locale', () => {
    const browser = new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hour12 === true;
    expect(uses12HourClock({ language: 'de', time_format: 'system' })).toBe(browser);
    expect(uses12HourClock({ language: 'de', time_format: 'something new' })).toBe(browser);
    expect(uses12HourClock({ language: 'de' })).toBe(browser);
    expect(uses12HourClock()).toBe(browser);
  });

  it('falls back to the browser when the language tag is malformed', () => {
    const browser = new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hour12 === true;
    expect(uses12HourClock({ language: 'not a language!', time_format: 'language' })).toBe(browser);
  });
});

describe('formatClock', () => {
  const afternoon = new Date(2026, 11, 24, 14, 2, 9);
  const evening = new Date(2026, 11, 24, 20, 47, 0);
  const justPastMidnight = new Date(2026, 11, 24, 0, 5, 0);
  const noon = new Date(2026, 11, 24, 12, 0, 0);

  it('writes 24-hour time with a padded hour', () => {
    expect(formatClock(afternoon, { locale: EN_24 })).toBe('14:02');
    expect(formatClock(new Date(2026, 11, 24, 8, 47), { locale: EN_24 })).toBe('08:47');
  });

  it('writes midnight as 00, never 24', () => {
    expect(formatClock(justPastMidnight, { locale: EN_24 })).toBe('00:05');
  });

  it('writes 12-hour time with a bare hour, not 08:47 PM', () => {
    expect(plain(formatClock(evening, { locale: EN_12 }))).toBe('8:47 PM');
    expect(plain(formatClock(afternoon, { locale: EN_12 }))).toBe('2:02 PM');
  });

  it('gets noon and midnight right in 12-hour time', () => {
    expect(plain(formatClock(noon, { locale: EN_12 }))).toBe('12:00 PM');
    expect(plain(formatClock(justPastMidnight, { locale: EN_12 }))).toBe('12:05 AM');
  });

  it('adds seconds on request', () => {
    expect(formatClock(afternoon, { locale: EN_24, seconds: true })).toBe('14:02:09');
    expect(plain(formatClock(afternoon, { locale: EN_12, seconds: true }))).toBe('2:02:09 PM');
  });

  it('lets one call force a format over the dashboard setting', () => {
    expect(formatClock(afternoon, { locale: EN_12, hour12: false })).toBe('14:02');
    expect(plain(formatClock(afternoon, { locale: EN_24, hour12: true }))).toBe('2:02 PM');
  });

  it('follows the language when the profile says "language"', () => {
    expect(formatClock(afternoon, { locale: { language: 'de', time_format: 'language' } })).toBe('14:02');
    expect(plain(formatClock(afternoon, { locale: { language: 'en', time_format: 'language' } }))).toBe(
      '2:02 PM',
    );
  });

  it('accepts epoch milliseconds and ISO strings', () => {
    expect(formatClock(afternoon.getTime(), { locale: EN_24 })).toBe('14:02');
    expect(formatClock('2026-12-24T14:02:00', { locale: EN_24 })).toBe('14:02');
  });

  it('returns an empty string for a missing or invalid time', () => {
    expect(formatClock('not a date', { locale: EN_24 })).toBe('');
    expect(formatClock(undefined, { locale: EN_24 })).toBe('');
    expect(formatClock(null, { locale: EN_24 })).toBe('');
    expect(formatClock('', { locale: EN_24 })).toBe('');
    expect(formatClock(NaN, { locale: EN_24 })).toBe('');
  });

  it('works with no locale at all', () => {
    expect(formatClock(afternoon)).toMatch(/02/);
  });
});

describe('formatDate', () => {
  const en = { language: 'en-US' };

  it('writes month and day, and leaves the year off for this year', () => {
    expect(formatDate(new Date(2026, 4, 14), { locale: en, now: NOW })).toBe('May 14');
  });

  it('adds the year when it is not this year', () => {
    expect(formatDate(new Date(2025, 4, 14), { locale: en, now: NOW })).toBe('May 14, 2025');
    expect(formatDate(new Date(2027, 0, 2), { locale: en, now: NOW })).toBe('Jan 2, 2027');
  });

  it('can be told to show or hide the year', () => {
    expect(formatDate(new Date(2026, 4, 14), { locale: en, now: NOW, year: true })).toBe('May 14, 2026');
    expect(formatDate(new Date(2025, 4, 14), { locale: en, now: NOW, year: false })).toBe('May 14');
  });

  it('leads with the weekday on request', () => {
    expect(formatDate(NOW, { locale: en, weekday: true, year: false })).toBe('Thu, Dec 24');
  });

  it('uses the word order of the language', () => {
    expect(formatDate(new Date(2026, 4, 14), { locale: { language: 'en-GB' }, now: NOW })).toBe('14 May');
    expect(formatDate(new Date(2026, 4, 14), { locale: { language: 'de' }, now: NOW })).toBe('14. Mai');
  });

  it('keeps a date-only string on its own day', () => {
    expect(formatDate('2026-05-16', { locale: en, now: NOW, weekday: true })).toBe('Sat, May 16');
  });

  it('returns an empty string for an invalid date', () => {
    expect(formatDate('nope', { locale: en })).toBe('');
    expect(formatDate(undefined, { locale: en })).toBe('');
  });
});

describe('calendarDaysBetween', () => {
  it('counts dates, not elapsed hours', () => {
    // Twenty minutes apart, one calendar day apart.
    expect(calendarDaysBetween(new Date(2026, 11, 24, 23, 50), new Date(2026, 11, 25, 0, 10))).toBe(1);
    // Almost 24 hours apart, same calendar day.
    expect(calendarDaysBetween(new Date(2026, 11, 24, 0, 1), new Date(2026, 11, 24, 23, 59))).toBe(0);
  });

  it('is negative for a day in the past', () => {
    expect(calendarDaysBetween(NOW, new Date(2026, 11, 23, 23, 59))).toBe(-1);
    expect(calendarDaysBetween(NOW, new Date(2026, 11, 17, 8, 0))).toBe(-7);
  });

  it('is not thrown off by a 23 or 25 hour day', () => {
    // US clocks change on March 8 and November 1 in 2026. In a zone with no
    // daylight saving these are plain days and the answers are the same.
    expect(calendarDaysBetween(new Date(2026, 2, 7, 12), new Date(2026, 2, 9, 12))).toBe(2);
    expect(calendarDaysBetween(new Date(2026, 2, 7, 23, 30), new Date(2026, 2, 8, 0, 30))).toBe(1);
    expect(calendarDaysBetween(new Date(2026, 9, 31, 12), new Date(2026, 10, 2, 12))).toBe(2);
  });

  it('crosses month and year ends', () => {
    expect(calendarDaysBetween(new Date(2026, 11, 31, 22), new Date(2027, 0, 1, 2))).toBe(1);
    expect(calendarDaysBetween(new Date(2026, 1, 28), new Date(2026, 2, 1))).toBe(1);
  });

  it('takes date-only strings as local days', () => {
    expect(calendarDaysBetween(new Date(2026, 4, 15, 23, 0), '2026-05-16')).toBe(1);
    expect(calendarDaysBetween('2026-05-16', '2026-05-16')).toBe(0);
  });

  it('is NaN when either side is not a date', () => {
    expect(calendarDaysBetween('nope', NOW)).toBeNaN();
    expect(calendarDaysBetween(NOW, 'nope')).toBeNaN();
  });
});

describe('ageMs', () => {
  it('is the time since the date', () => {
    expect(ageMs(at(-5 * MIN), NOW)).toBe(5 * MIN);
    expect(ageMs(at(-3 * DAY), NOW)).toBe(3 * DAY);
  });

  it('is negative for a time in the future', () => {
    expect(ageMs(at(2 * MIN), NOW)).toBe(-2 * MIN);
  });

  it('is NaN for a missing or invalid date, so nothing is called stale by accident', () => {
    expect(ageMs(undefined, NOW)).toBeNaN();
    expect(ageMs('never', NOW)).toBeNaN();
    expect(ageMs(undefined, NOW) > 2 * DAY).toBe(false);
  });

  it('uses the current time when none is given', () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    expect(ageMs(at(-90_000))).toBe(90_000);
  });
});

describe('formatAge', () => {
  const opts = { locale: EN_24, now: NOW };

  it('says "now" inside the first minute', () => {
    expect(formatAge(at(0), opts)).toBe('now');
    expect(formatAge(at(-59_000), opts)).toBe('now');
  });

  it('counts minutes up to the hour', () => {
    expect(formatAge(at(-MIN), opts)).toBe('1 min ago');
    expect(formatAge(at(-12 * MIN - 40_000), opts)).toBe('12 min ago');
    expect(formatAge(at(-59 * MIN), opts)).toBe('59 min ago');
  });

  it('counts hours up to the day', () => {
    expect(formatAge(at(-HOUR), opts)).toBe('1 h ago');
    expect(formatAge(at(-3 * HOUR - 20 * MIN), opts)).toBe('3 h ago');
    expect(formatAge(at(-23 * HOUR - 59 * MIN), opts)).toBe('23 h ago');
  });

  it('counts days, then months, then years', () => {
    expect(formatAge(at(-DAY), opts)).toBe('1 d ago');
    expect(formatAge(at(-9 * DAY), opts)).toBe('9 d ago');
    expect(formatAge(at(-59 * DAY), opts)).toBe('59 d ago');
    expect(formatAge(at(-60 * DAY), opts)).toBe('2 mo ago');
    expect(formatAge(at(-224 * DAY), opts)).toBe('7 mo ago');
    expect(formatAge(at(-729 * DAY), opts)).toBe('24 mo ago');
    expect(formatAge(at(-730 * DAY), opts)).toBe('2 y ago');
    expect(formatAge(at(-1500 * DAY), opts)).toBe('4 y ago');
  });

  it('reads a time slightly in the future as "now" (clock skew)', () => {
    expect(formatAge(at(30_000), opts)).toBe('now');
    expect(formatAge(at(10 * MIN), opts)).toBe('now');
  });

  it('accepts HA timestamps as strings', () => {
    const iso = at(-2 * HOUR).toISOString();
    expect(formatAge(iso, opts)).toBe('2 h ago');
  });

  it('returns an empty string when there is no date', () => {
    expect(formatAge(undefined, opts)).toBe('');
    expect(formatAge('never', opts)).toBe('');
    expect(formatAge(null, opts)).toBe('');
  });

  it('uses the current time when none is given', () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    expect(formatAge(at(-5 * MIN), { locale: EN_24 })).toBe('5 min ago');
  });

  it('leaves the wording to Intl in another language', () => {
    const german = formatAge(at(-12 * MIN), { locale: { language: 'de' }, now: NOW });
    expect(german).toContain('12');
    expect(german).not.toContain('ago');
    expect(formatAge(at(0), { locale: { language: 'de' }, now: NOW })).not.toBe('now');
  });
});

describe('formatWhen, past', () => {
  const opts = { locale: EN_24, now: NOW };

  it('is relative inside the hour', () => {
    expect(formatWhen(at(-20_000), opts)).toBe('now');
    expect(formatWhen(at(-12 * MIN), opts)).toBe('12 min ago');
    expect(formatWhen(at(-59 * MIN), opts)).toBe('59 min ago');
  });

  it('is a clock time earlier today', () => {
    expect(formatWhen(new Date(2026, 11, 24, 10, 30), opts)).toBe('10:30');
    expect(formatWhen(new Date(2026, 11, 24, 0, 5), opts)).toBe('00:05');
  });

  it('says Yesterday with the time', () => {
    expect(formatWhen(new Date(2026, 11, 23, 10, 30), opts)).toBe('Yesterday 10:30');
    // Only 16 hours ago, but it was yesterday.
    expect(formatWhen(new Date(2026, 11, 23, 23, 0), opts)).toBe('Yesterday 23:00');
  });

  it('names the weekday for the rest of the last week', () => {
    expect(formatWhen(new Date(2026, 11, 21, 10, 30), opts)).toBe('Mon 10:30');
    expect(formatWhen(new Date(2026, 11, 18, 7, 0), opts)).toBe('Fri 07:00');
  });

  it('is a date from a week back', () => {
    // Exactly a week ago is also a Thursday, so the weekday alone would lie.
    expect(formatWhen(new Date(2026, 11, 17, 10, 30), opts)).toBe('Dec 17');
    expect(formatWhen(new Date(2026, 4, 14, 11, 0), opts)).toBe('May 14');
  });

  it('adds the year for another year', () => {
    expect(formatWhen(new Date(2025, 4, 14, 11, 0), opts)).toBe('May 14, 2025');
  });

  it('uses the dashboard clock format', () => {
    const twelve = { locale: EN_12, now: NOW };
    expect(plain(formatWhen(new Date(2026, 11, 24, 10, 30), twelve))).toBe('10:30 AM');
    expect(plain(formatWhen(new Date(2026, 11, 23, 10, 30), twelve))).toBe('Yesterday 10:30 AM');
    expect(plain(formatWhen(new Date(2026, 11, 21, 15, 0), twelve))).toBe('Mon 3:00 PM');
  });
});

describe('formatWhen, future', () => {
  const opts = { locale: EN_12, now: NOW };

  it('is relative inside the hour', () => {
    expect(formatWhen(at(20_000), opts)).toBe('now');
    expect(formatWhen(at(12 * MIN), opts)).toBe('in 12 min');
    expect(formatWhen(at(59 * MIN + 30_000), opts)).toBe('in 59 min');
  });

  it('is a clock time later today', () => {
    expect(plain(formatWhen(new Date(2026, 11, 24, 21, 15), opts))).toBe('9:15 PM');
  });

  it('says Tomorrow with the time', () => {
    expect(plain(formatWhen(new Date(2026, 11, 25, 9, 0), opts))).toBe('Tomorrow 9:00 AM');
  });

  it('names the weekday inside the coming week, then gives the date', () => {
    expect(plain(formatWhen(new Date(2026, 11, 28, 9, 0), opts))).toBe('Mon 9:00 AM');
    expect(formatWhen(new Date(2026, 11, 31, 9, 0), opts)).toBe('Dec 31');
    expect(formatWhen(new Date(2027, 0, 14, 9, 0), opts)).toBe('Jan 14, 2027');
  });
});

describe('formatWhen, date-only strings', () => {
  const opts = { locale: EN_12, now: NOW };

  it('has no time of day to show', () => {
    expect(formatWhen('2026-12-24', opts)).toBe('Today');
    expect(formatWhen('2026-12-25', opts)).toBe('Tomorrow');
    expect(formatWhen('2026-12-23', opts)).toBe('Yesterday');
    expect(formatWhen('2026-12-26', opts)).toBe('Sat');
    expect(formatWhen('2027-01-09', opts)).toBe('Jan 9, 2027');
  });

  it('is never "now" or "in 12 min", even right at midnight', () => {
    const lateEvening = { locale: EN_12, now: new Date(2026, 11, 24, 23, 55) };
    expect(formatWhen('2026-12-25', lateEvening)).toBe('Tomorrow');
    const justAfterMidnight = { locale: EN_12, now: new Date(2026, 11, 24, 0, 2) };
    expect(formatWhen('2026-12-24', justAfterMidnight)).toBe('Today');
  });
});

describe('formatWhen, edges', () => {
  it('returns an empty string for a missing or invalid date', () => {
    expect(formatWhen(undefined)).toBe('');
    expect(formatWhen('soon')).toBe('');
  });

  it('uses the current time when none is given', () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    expect(formatWhen(at(-12 * MIN), { locale: EN_24 })).toBe('12 min ago');
  });

  it('leaves the day words to Intl in another language', () => {
    const german = formatWhen(new Date(2026, 11, 23, 10, 30), {
      locale: { language: 'de', time_format: '24' },
      now: NOW,
    });
    expect(german).toMatch(/^Gestern 10:30$/);
  });
});

describe('formatSince', () => {
  const opts = { locale: EN_24, now: NOW };

  it('is just the time for today', () => {
    expect(formatSince(new Date(2026, 11, 24, 14, 2), opts)).toBe('14:02');
    // Even a minute ago: no relative words, so the text stays true.
    expect(formatSince(at(-MIN), opts)).toBe('14:59');
  });

  it('adds the weekday inside the last week', () => {
    expect(formatSince(new Date(2026, 11, 23, 14, 2), opts)).toBe('Wed 14:02');
    expect(formatSince(new Date(2026, 11, 18, 6, 30), opts)).toBe('Fri 06:30');
  });

  it('is a date from a week back', () => {
    expect(formatSince(new Date(2026, 11, 17, 14, 2), opts)).toBe('Dec 17');
    expect(formatSince(new Date(2025, 4, 14, 14, 2), opts)).toBe('May 14, 2025');
  });

  it('uses the dashboard clock format', () => {
    expect(plain(formatSince(new Date(2026, 11, 24, 14, 2), { locale: EN_12, now: NOW }))).toBe('2:02 PM');
  });

  it('returns an empty string for a missing or invalid date', () => {
    expect(formatSince(undefined, opts)).toBe('');
    expect(formatSince('whenever', opts)).toBe('');
  });
});

describe('formatDuration', () => {
  it('says "under 1 min" below half a minute', () => {
    expect(formatDuration(0)).toMatch(/1/);
    expect(formatDuration(20_000, { locale: EN_24 })).toBe('under 1 min');
    expect(formatDuration(0, { locale: EN_24 })).toBe('under 1 min');
  });

  it('counts minutes up to the hour', () => {
    expect(formatDuration(48 * MIN, { locale: EN_24 })).toBe('48 min');
    expect(formatDuration(59 * MIN + 20_000, { locale: EN_24 })).toBe('59 min');
    expect(formatDuration(40_000, { locale: EN_24 })).toBe('1 min');
  });

  it('rolls 59.6 minutes over to the hour, never "60 min"', () => {
    expect(formatDuration(59 * MIN + 40_000, { locale: EN_24 })).toBe('1 h');
  });

  it('shows hours with the minutes that are left over', () => {
    expect(formatDuration(65 * MIN, { locale: EN_24 })).toBe('1 h 5 min');
    expect(formatDuration(2 * HOUR, { locale: EN_24 })).toBe('2 h');
    expect(formatDuration(23 * HOUR + 59 * MIN, { locale: EN_24 })).toBe('23 h 59 min');
  });

  it('shows days with the hours that are left over', () => {
    expect(formatDuration(DAY, { locale: EN_24 })).toBe('1 d');
    expect(formatDuration(2 * DAY + 3 * HOUR + 10 * MIN, { locale: EN_24 })).toBe('2 d 3 h');
    // 1 d 23 h 40 min rounds up to 2 d, never "1 d 24 h".
    expect(formatDuration(DAY + 23 * HOUR + 40 * MIN, { locale: EN_24 })).toBe('2 d');
  });

  it('counts negative and invalid input as zero', () => {
    expect(formatDuration(-5 * MIN, { locale: EN_24 })).toBe('under 1 min');
    expect(formatDuration(NaN, { locale: EN_24 })).toBe('under 1 min');
  });

  it('leaves the unit names to Intl in another language', () => {
    const german = formatDuration(48 * MIN, { locale: { language: 'de' } });
    expect(german).toContain('48');
    expect(german).toMatch(/Min/);
  });
});

describe('formatRemaining', () => {
  it('adds "left"', () => {
    expect(formatRemaining(48 * MIN, { locale: EN_24 })).toBe('48 min left');
    expect(formatRemaining(65 * MIN, { locale: EN_24 })).toBe('1 h 5 min left');
    expect(formatRemaining(10_000, { locale: EN_24 })).toBe('under 1 min left');
  });

  it('drops the English word in another language', () => {
    expect(formatRemaining(48 * MIN, { locale: { language: 'de' } })).not.toContain('left');
  });
});

describe('formatElapsed', () => {
  it('is one unit, rounded down', () => {
    const min = 60_000;
    expect(formatElapsed(20_000)).toBe('under 1 min');
    expect(formatElapsed(12.9 * min)).toBe('12 min');
    expect(formatElapsed(179 * min)).toBe('2 h');
    expect(formatElapsed(47 * 60 * min)).toBe('1 d');
    expect(formatElapsed(-5)).toBe('under 1 min');
  });
});
