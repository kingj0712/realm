import { describe, expect, it } from 'vitest';
import type { StateSegment } from '../../hass';
import { dayOf, readAgenda, whenLine } from './agenda';
import { cameraFit } from './cameraFit';
import { clockFit } from './clockFit';
import { clockText, nextTarget, timeLeft } from './countdown';
import { deliveries } from './deliveries';
import { parseDigest, readPayload } from './digest';
import { fitLine } from '../pane/fitLine';
import { forecastScale, readForecast } from './forecastDays';
import { fitSheet } from './weekRoom';
import { firstWeekday, monthWeeks, weeksAround } from './weeks';
import { compassPoint, windName } from './windMath';

// The arithmetic behind the weather, sky, time and calendar panes. Dates are built
// from LOCAL parts, so the expectations hold in any time zone.
const NOW = new Date(2026, 11, 24, 20, 47).getTime(); // Thursday evening
const EN = { language: 'en', time_format: '24' };
const day = (d: Date) => [d.getFullYear(), d.getMonth() + 1, d.getDate()];

describe('wind', () => {
  it('names sixteen points, and wraps around north', () => {
    // Eight points called this SW.
    expect(compassPoint(247)).toBe('WSW');
    expect(['N', 'N', 'N', 'E']).toEqual([0, 359, 360, 90].map(compassPoint));
    expect(compassPoint(-90)).toBe('W');
  });

  it('knows a gentle breeze in every unit, and nothing in one it does not know', () => {
    expect(windName(8.4, 'mph')).toBe('Gentle breeze');
    expect(windName(13.5, 'km/h')).toBe('Gentle breeze');
    expect(windName(3.8, 'm/s')).toBe('Gentle breeze');
    expect(windName(0, 'mph')).toBe('Calm');
    expect(windName(5, 'Bft')).toBeNull();
    expect(windName(NaN, 'mph')).toBeNull();
  });
});

describe('readForecast', () => {
  const entry = (d: number, extra = {}) => ({
    datetime: new Date(2026, 11, d, 12).toISOString(),
    condition: 'sunny',
    temperature: 60,
    templow: 40,
    ...extra,
  });

  it('drops the days that have passed and counts from today', () => {
    const days = readForecast([entry(23), entry(24), entry(25)], NOW);
    expect(days.map((d) => d.daysAhead)).toEqual([0, 1]);
  });

  it('keeps a day without a low, and says no chance of rain when there is none', () => {
    const [dry, wet] = readForecast(
      [
        entry(25, { templow: null, precipitation_probability: 0 }),
        entry(26, { precipitation_probability: 80 }),
      ],
      NOW,
    );
    expect([dry.lo, dry.rain]).toEqual([null, null]);
    expect(wet.rain).toBe(80);
  });

  it('is empty for anything that is not a forecast', () => {
    expect(readForecast(undefined, NOW)).toEqual([]);
    expect(readForecast([null, { datetime: 'soon', temperature: 3 }, { temperature: 3 }], NOW)).toEqual([]);
  });

  it('puts every day on one scale', () => {
    const days = readForecast([entry(25), entry(26, { temperature: 70, templow: 33 })], NOW);
    expect(forecastScale(days)).toEqual({ lo: 33, hi: 70 });
  });
});

describe('countdown', () => {
  const left = (iso: string, now = NOW, repeat: Parameters<typeof nextTarget>[1] = 'none') =>
    timeLeft(nextTarget(iso, repeat, now)!, now);

  it('says days, then tomorrow, then today', () => {
    expect(left('2027-01-16')).toEqual({ kind: 'days', days: 23 });
    expect(left('2026-12-26')).toEqual({ kind: 'days', days: 2 });
    expect(left('2026-12-25')).toEqual({ kind: 'word', word: 'Tomorrow' });
    // All of the day is the day. It used to be over at midnight.
    expect(left('2026-12-24')).toEqual({ kind: 'word', word: 'Today' });
    expect(left('2026-12-23')).toEqual({ kind: 'past', days: 1 });
  });

  it('counts hours and then minutes to a time later today', () => {
    expect(left('2026-12-24T23:47:00')).toEqual({ kind: 'span', ms: 3 * 3_600_000 });
    expect(left('2026-12-24T21:17:00')).toEqual({ kind: 'clock', ms: 30 * 60_000 });
    expect(left('2026-12-24T18:00:00')).toEqual({ kind: 'past', days: 0 });
    // 15 hours away, and still what anyone would call tomorrow.
    expect(left('2026-12-25T12:00:00')).toEqual({ kind: 'word', word: 'Tomorrow' });
  });

  it('rolls a repeat to its next turn, and keeps the day itself', () => {
    const next = (iso: string, repeat: Parameters<typeof nextTarget>[1]) =>
      day(nextTarget(iso, repeat, NOW)!.at);
    expect(next('2020-12-24', 'yearly')).toEqual([2026, 12, 24]);
    expect(next('2020-12-23', 'yearly')).toEqual([2027, 12, 23]);
    expect(next('2026-12-20', 'weekly')).toEqual([2026, 12, 27]);
    expect(next('2026-01-05', 'daily')).toEqual([2026, 12, 24]);
    expect(next('2030-06-01', 'yearly')).toEqual([2030, 6, 1]);
  });

  it('gives the 31st back after a short month', () => {
    const at = (now: Date) => day(nextTarget('2026-01-31', 'monthly', now.getTime())!.at);
    expect(at(new Date(2026, 1, 3))).toEqual([2026, 2, 28]);
    expect(at(new Date(2026, 2, 3))).toEqual([2026, 3, 31]);
    expect(day(nextTarget('2024-02-29', 'yearly', NOW)!.at)).toEqual([2027, 2, 28]);
  });

  it('is null for text that is not a date', () => {
    expect(nextTarget('next summer', 'none', NOW)).toBeNull();
  });

  it('ticks down to zero', () => {
    expect([1_864_000, 59_100, 400, 0].map(clockText)).toEqual(['31:04', '1:00', '0:01', '0:00']);
  });
});

describe('weeks', () => {
  it('starts the week where the profile says, else where the language does', () => {
    expect(firstWeekday({ first_weekday: 'saturday' })).toBe(6);
    expect(firstWeekday({ language: 'en-US', first_weekday: 'language' })).toBe(0);
    expect(firstWeekday({ language: 'de' })).toBe(1);
  });

  it('lays out a month in whole weeks', () => {
    const december = monthWeeks(new Date(NOW), 0);
    expect(december).toHaveLength(5);
    expect(day(december[0][0])).toEqual([2026, 11, 29]);
    // February 2026 starts on a Sunday and has 28 days.
    expect(monthWeeks(new Date(2026, 1, 10), 0)).toHaveLength(4);
    expect(monthWeeks(new Date(2026, 7, 10), 0)).toHaveLength(6);
  });

  it('shows this week to the date when both fit, and the weeks around it when not', () => {
    const soon = weeksAround(new Date(NOW), new Date(2027, 0, 16), 4, 0);
    expect(day(soon[0][0])).toEqual([2026, 12, 20]);
    expect(day(soon[3][6])).toEqual([2027, 1, 16]);
    const later = weeksAround(new Date(NOW), new Date(2027, 1, 28), 4, 0);
    expect(later.flat().some((d) => d.getMonth() === 1 && d.getDate() === 28)).toBe(true);
    expect(later).toHaveLength(4);
  });

  it('has no day twice around a daylight-saving change', () => {
    const march = monthWeeks(new Date(2026, 2, 10), 0)
      .flat()
      .map((d) => day(d).join('-'));
    expect(new Set(march).size).toBe(march.length);
  });
});

describe('agenda', () => {
  const events = (...all: Array<Record<string, unknown>>) => readAgenda({ all_events: all }, NOW);

  it('drops what is over, keeps what is on, and sorts by start', () => {
    const list = events(
      { summary: 'Later', start: '2026-12-26T10:00:00', end: '2026-12-26T11:00:00' },
      { summary: 'Over', start: '2026-12-24T10:00:00', end: '2026-12-24T11:00:00' },
      { summary: 'On', start: '2026-12-24T20:00:00', end: '2026-12-24T22:00:00' },
    );
    expect(list.map((e) => e.title)).toEqual(['On', 'Later']);
    expect(whenLine(list[0], NOW, EN)).toBe('Now, until 22:00');
  });

  it('keeps an all-day event on its own day, all of that day', () => {
    const [today, next] = events(
      { summary: 'Christmas Eve', start: '2026-12-24', end: '2026-12-25' },
      { summary: 'Christmas', start: '2026-12-25', end: '2026-12-26' },
    );
    expect(whenLine(today, NOW, EN)).toBe('Today, all day');
    expect(whenLine(next, NOW, EN)).toBe('Tomorrow, all day');
  });

  it('names days in words, then by weekday, then by date without a year', () => {
    const list = events(
      { summary: 'a', start: '2026-12-25T09:00:00' },
      { summary: 'b', start: '2026-12-28T09:00:00' },
      { summary: 'c', start: '2027-01-05T09:00:00' },
    );
    expect(list.map((e) => dayOf(e, NOW, EN))).toEqual(['Tomorrow', 'Mon', 'Jan 5']);
  });

  it('reads the one event a plain Home Assistant calendar has', () => {
    const own = { message: 'Dentist', start_time: '2026-12-25 15:00:00', end_time: '2026-12-25 16:00:00' };
    const [e] = readAgenda({ ...own, location: ' Main Street 12 ' }, NOW);
    expect([e.title, e.where, e.start.getHours()]).toEqual(['Dentist', 'Main Street 12', 15]);
    const [whole] = readAgenda({ message: 'Trip', start_time: '2026-12-24 00:00:00', all_day: true }, NOW);
    expect(whole.allDay).toBe(true);
    expect(readAgenda({}, NOW)).toEqual([]);
  });
});

describe('deliveries', () => {
  const run = (...states: string[]): StateSegment[] =>
    states.map((state, i) => ({ state, start: i * 100, end: (i + 1) * 100 }));

  it('lists every rise, newest first, and not the emptying', () => {
    expect(deliveries(run('0', '2', '3', '0', '1'))).toEqual([
      { at: 400, count: 1 },
      { at: 200, count: 1 },
      { at: 100, count: 2 },
    ]);
  });

  it('does not count a restart as mail', () => {
    expect(deliveries(run('2', 'unavailable', '2', 'unknown', '3'))).toEqual([{ at: 400, count: 1 }]);
    // Whatever was there when the window opened: nobody knows when it came.
    expect(deliveries(run('3'))).toEqual([]);
  });
});

describe('digest', () => {
  it('reads headings, bullets and nested lines', () => {
    const blocks = parseDigest('Garden:\n  - leeks\n    in rows\n\nJust a line\nAnd one more:');
    expect(blocks[0]).toEqual({
      heading: 'Garden',
      lines: [
        { text: 'leeks', bullet: true },
        { text: '  in rows', bullet: false },
      ],
    });
    expect(blocks[1].heading).toBeUndefined();
    expect(blocks[1].lines).toHaveLength(2);
  });

  it('takes JSON or plain text, and not a web page', () => {
    expect(readPayload('{"title":"Week 52","date":"Dec 20","body":"Hi"}')).toEqual({
      title: 'Week 52',
      date: 'Dec 20',
      content: 'Hi',
    });
    expect(readPayload('Hello')).toEqual({ content: 'Hello' });
    expect(readPayload('42')).toEqual({ content: '42' });
    expect(() => readPayload('<!doctype html><title>Log in</title>')).toThrow('web page');
  });
});

describe('fitSheet', () => {
  it('has two heights for a week and nothing in between, and keeps this one', () => {
    expect(fitSheet(168, 5, 3)).toEqual({ low: false, from: 0, count: 5 });
    expect(fitSheet(130, 5, 3)).toEqual({ low: true, from: 0, count: 5 });
    // Four of the five of December, in the last week.
    expect(fitSheet(112, 5, 4)).toEqual({ low: true, from: 1, count: 4 });
    expect(fitSheet(64, 5, 3)).toEqual({ low: true, from: 2, count: 2 });
    expect(fitSheet(10, 5, 3).count).toBe(0);
  });
});

describe('cameraFit', () => {
  const HD = 16 / 9;
  it('puts the header over nothing at the usual size', () => {
    expect(cameraFit({ w: 336, h: 216 }, HD)).toMatchObject({ mode: 'under', left: 0 });
  });

  it('hangs on the header where the pane is a little higher than the picture', () => {
    // 282 wide on a laptop: 28px left, one line of words.
    const f = cameraFit({ w: 282, h: 216 }, HD);
    expect(f).toMatchObject({ mode: 'under', w: 280, left: 28 });
    expect(f.w / f.h).toBeCloseTo(HD, 1);
    // Too little for a line: the pane shows there, and never a black bar.
    const g = cameraFit({ w: 310, h: 216 }, HD);
    expect(g.left).toBe(0);
    expect(g.w / g.h).toBeCloseTo(HD, 1);
  });

  it('stands beside its words in a wide pane and above them in a tall one', () => {
    for (const box of [
      { w: 336, h: 104 },
      { w: 680, h: 104 },
      { w: 680, h: 216 },
    ]) {
      const f = cameraFit(box, HD);
      expect(f.mode).toBe('beside');
      expect(f.w / f.h).toBeCloseTo(HD, 1);
    }
    expect(cameraFit({ w: 336, h: 328 }, HD).left).toBeGreaterThan(100);
  });

  it('takes all of a pane of about its own shape', () => {
    expect(cameraFit({ w: 680, h: 328 }, HD).mode).toBe('whole');
    expect(cameraFit({ w: 175, h: 104 }, HD).mode).toBe('whole');
  });
});

describe('clockFit', () => {
  const plain = { seconds: false, twelve: false };
  it('grows with the pane and keeps the short baseline', () => {
    const px = (w: number, h: number) => clockFit({ w, h }, plain).px;
    expect(px(336, 104)).toBe(32);
    expect(px(336, 216)).toBe(88);
    expect(px(680, 328)).toBeGreaterThan(px(336, 216));
    expect(px(175, 216)).toBeLessThan(px(336, 216));
  });

  it('gives way for the seconds and for AM and PM', () => {
    const box = { w: 336, h: 216 };
    expect(clockFit(box, { seconds: true, twelve: false }).px).toBeLessThan(clockFit(box, plain).px);
    expect(clockFit({ w: 175, h: 216 }, { seconds: false, twelve: true }).px).toBe(44);
  });
});

describe('fitLine', () => {
  it('drops whole pieces from the end', () => {
    const pieces = ['H 58 L 42', 'wind 8 mph W', 'humidity 62%'];
    expect(fitLine(pieces, 1000)).toBe('H 58 L 42, wind 8 mph W, humidity 62%');
    expect(fitLine(pieces, 140)).toBe('H 58 L 42, wind 8 mph W');
    expect(fitLine(pieces, 10)).toBe('H 58 L 42');
    expect(fitLine([], 10)).toBe('');
  });
});
