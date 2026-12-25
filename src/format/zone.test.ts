import { describe, expect, it } from 'vitest';
import { formatClock, formatDate, formatWhen, calendarDaysBetween, parseHaDate } from './time';
import { calendarDate, dayStart, floating, houseDate, isoDay, partsAt, timeAt, viewZone } from './zone';
import { dateStateOf } from './entityDate';
import { splitDays } from '../components/pane/stateDays';
import { nextTarget } from '../components/tiles/countdown';
import { timeTicks } from '../components/tiles/plotAxis';

// The tests run in Detroit (vitest.global-setup.ts). The house of this file is in
// Berlin, six hours ahead, and is looked at from there.
const AWAY = { language: 'en', time_format: '24', house_zone: 'Europe/Berlin' };
const SERVER = { ...AWAY, time_zone: 'server' };
const utc = (text: string) => Date.parse(`${text}Z`);

describe('a time without a zone', () => {
  it('is on the clock of the house', () => {
    expect(parseHaDate('2026-12-25 09:00:00', AWAY).getTime()).toBe(utc('2026-12-25T08:00:00'));
    expect(parseHaDate('2026-07-01T09:30', AWAY).getTime()).toBe(utc('2026-07-01T07:30:00'));
    // Nobody said where the house is: the clock on the wall here.
    expect(parseHaDate('2026-12-25 09:00:00').getTime()).toBe(utc('2026-12-25T14:00:00'));
    // One that names its zone is what it says.
    expect(parseHaDate('2026-12-25T09:00:00+00:00', AWAY).getTime()).toBe(utc('2026-12-25T09:00:00'));
  });

  it('is written on the clock of the viewer, or of the house when the profile says so', () => {
    expect(formatClock('2026-12-25 09:00:00', { locale: AWAY })).toBe('03:00');
    expect(formatClock('2026-12-25 09:00:00', { locale: SERVER })).toBe('09:00');
  });

  it('leaves a bare date on its day', () => {
    for (const locale of [undefined, AWAY, SERVER]) {
      expect(formatDate('2026-12-27', { locale, year: false })).toBe('Dec 27');
      expect(isoDay(parseHaDate('2026-12-27', locale).getTime(), locale)).toBe('2026-12-27');
    }
  });
});

describe('the clock of the house', () => {
  // One in the morning of the 25th there, seven in the evening of the 24th here.
  const now = utc('2026-12-25T00:00:00');

  it('decides what is today and tomorrow', () => {
    expect(formatWhen('2026-12-25', { locale: AWAY, now })).toBe('Tomorrow');
    expect(formatWhen('2026-12-25', { locale: SERVER, now })).toBe('Today');
    expect(calendarDaysBetween(now, utc('2026-12-25T23:30:00'), SERVER)).toBe(1);
  });

  it('cuts the days at its own midnight, on the short day of the year as well', () => {
    expect(dayStart(now, 0, SERVER)).toBe(utc('2026-12-24T23:00:00'));
    expect(dayStart(now, 0, AWAY)).toBe(utc('2026-12-24T05:00:00'));
    // The clocks go forward in Berlin on March 28 2027.
    const spring = utc('2027-03-28T12:00:00');
    expect(dayStart(spring, 1, SERVER) - dayStart(spring, 0, SERVER)).toBe(23 * 3_600_000);
    const [day] = splitDays([], spring, 1, SERVER);
    expect(day.to - day.from).toBe(23 * 3_600_000);
  });

  it('puts the ticks of an axis on its own hours', () => {
    const ticks = timeTicks(now - 24 * 3_600_000, now, 4, SERVER);
    expect(ticks.map((t) => t.text)).toEqual(['06', '12', '18', '00']);
  });

  it('repeats a countdown at its hour, not at ours', () => {
    const target = nextTarget('2026-12-01 07:00:00', 'daily', now, AWAY);
    expect(target?.at.getTime()).toBe(utc('2026-12-25T06:00:00'));
  });

  it('does not move a day of the calendar, which is no moment', () => {
    const today = calendarDate(now, SERVER);
    expect([today.getMonth(), today.getDate()]).toEqual([11, 25]);
    expect(formatDate(today, { locale: floating(SERVER), year: false })).toBe('Dec 25');
  });
});

describe('zones', () => {
  it('costs nothing when it is the zone of the browser, and survives a bad name', () => {
    expect(viewZone({ ...SERVER, house_zone: 'America/Detroit' })).toBeUndefined();
    expect(viewZone({ ...SERVER, house_zone: 'Mars/Olympus' })).toBeUndefined();
  });

  it('goes both ways', () => {
    for (const zone of [undefined, 'Europe/Berlin', 'Asia/Kolkata', 'Pacific/Auckland']) {
      const p = partsAt(utc('2026-10-04T13:45:10'), zone);
      expect(timeAt(zone, p.year, p.month, p.day, p.hour, p.minute, p.second)).toBe(
        utc('2026-10-04T13:45:10'),
      );
    }
  });
});

describe('a time no clock ever showed', () => {
  it('is the moment the clocks went forward, and in the day that was asked for', () => {
    // In Chile summer time begins at midnight: that day begins at one.
    const zone = 'America/Santiago';
    const sixth = timeAt(zone, 2026, 8, 6);
    expect(sixth).toBe(utc('2026-09-06T04:00:00'));
    expect(houseDate(sixth, { language: 'en', house_zone: zone }).toDateString()).toBe('Sun Sep 06 2026');
    expect(timeAt(zone, 2026, 8, 7) - sixth).toBe(23 * 3_600_000);
    // As Date has it for the zone of the browser.
    expect(timeAt('America/New_York', 2026, 2, 8, 2, 30)).toBe(utc('2026-03-08T07:30:00'));
    expect(timeAt('Australia/Lord_Howe', 2026, 9, 4, 2, 15)).toBe(utc('2026-10-03T15:45:00'));
  });
});

describe('houseDate', () => {
  it('is the day it is in the house, on the calendar of whoever looks', () => {
    // Eight in the evening in Detroit.
    const now = utc('2026-12-25T01:00:00');
    const at = (house_zone?: string) => houseDate(now, { language: 'en', house_zone }).toDateString();
    expect(at()).toBe('Thu Dec 24 2026');
    expect(at('Asia/Tokyo')).toBe('Fri Dec 25 2026');
    expect(at('Pacific/Honolulu')).toBe('Thu Dec 24 2026');
  });
});

describe('dateStateOf', () => {
  const entity = (id: string, state: string, device_class?: string) =>
    dateStateOf({
      entity_id: id,
      state,
      attributes: { device_class },
      last_changed: '',
      last_updated: '',
      context: { id: '', user_id: null, parent_id: null },
    });

  it('knows an entity that is a date from one that only looks like it', () => {
    expect(entity('sensor.trash', '2026-12-27', 'date')).toBe('2026-12-27');
    expect(entity('sensor.alarm', '2026-12-25T05:00:00+00:00', 'timestamp')).not.toBeNull();
    expect(entity('input_datetime.trip', '2026-12-27 08:00:00')).toBe('2026-12-27 08:00:00');
    // A time of day has no day.
    expect(entity('input_datetime.wake', '07:00:00')).toBeNull();
    expect(entity('sensor.version', '2026-12-27')).toBeNull();
    expect(entity('sensor.alarm', 'unknown', 'timestamp')).toBeNull();
  });
});
