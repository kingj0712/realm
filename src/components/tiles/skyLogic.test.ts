import { describe, expect, it } from 'vitest';
import type { StateSegment } from '../../hass';
import { ownEntries, toAgenda } from '../../hass/live/calendar';
import { dayOf, daysOn, inPaneOrder, moreToday, overText, timeOf, whenLine } from './agenda';
import { cameraFit } from './cameraFit';
import { clockFit } from './clockFit';
import { clockText, nextTarget, timeLeft } from './countdown';
import { deliveries } from './deliveries';
import { parseDigest, readPayload } from './digest';
import { fitLine } from '../pane/fitLine';
import { forecastScale, hoursAhead } from './forecastDays';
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

describe('forecast', () => {
  it('puts every day on one scale, also one without a low', () => {
    const days = [
      { hi: 60, lo: 40 },
      { hi: 70, lo: 33 },
      { hi: 75, lo: null },
    ];
    expect(forecastScale(days)).toEqual({ lo: 33, hi: 75 });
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
  const events = (...all: Array<Record<string, unknown>>) =>
    toAgenda(ownEntries({ all_events: all }), NOW, EN);
  const when = (raw: Record<string, unknown>, now = NOW) =>
    whenLine(toAgenda(ownEntries({ all_events: [raw] }), now, EN)[0], now, EN);

  it('says when it is, or until when', () => {
    expect(when({ start: '2026-12-25T09:00:00', end: '2026-12-25T10:00:00' })).toBe('Tomorrow 09:00');
    expect(when({ start: '2026-12-24T20:00:00', end: '2026-12-24T22:00:00' })).toBe('Now, until 22:00');
  });

  it('keeps an all-day event on its own day, all of that day', () => {
    expect(when({ start: '2026-12-24', end: '2026-12-25' })).toBe('Today, all day');
    expect(when({ start: '2026-12-25', end: '2026-12-26' })).toBe('Tomorrow, all day');
  });

  it('names the last day of one that goes on for days', () => {
    // The end of an all-day event is the day after.
    const holiday = { start: '2026-12-26', end: '2027-01-03' };
    expect(when(holiday)).toBe('Sat to Jan 2');
    const at = (day: number) => new Date(2026, 11, day, 12).getTime();
    expect(when(holiday, at(28))).toBe('Now, until Sat');
    expect(when(holiday, new Date(2027, 0, 1, 12).getTime())).toBe('Now, until tomorrow');
    expect(when(holiday, new Date(2027, 0, 2, 12).getTime())).toBe('Today, all day');
    // It said "until 16:00", and that is on Sunday.
    const trip = { start: '2026-12-23T17:00:00', end: '2026-12-27T16:00:00' };
    expect(when(trip)).toBe('Now, until Sun 16:00');
    // Until midnight is until the end of today.
    expect(when({ start: '2026-12-24T20:00:00', end: '2026-12-25T00:00:00' })).toBe('Now, until 00:00');
  });

  it('names days in words, then by weekday, then by date without a year', () => {
    const list = events(
      { summary: 'a', start: '2026-12-25T09:00:00' },
      { summary: 'b', start: '2026-12-28T09:00:00' },
      { summary: 'c', start: '2027-01-05T09:00:00' },
    );
    expect(list.map((e) => dayOf(e, NOW, EN))).toEqual(['Tomorrow', 'Mon', 'Jan 5']);
  });

  it('lists one that began yesterday under today, without an hour of yesterday', () => {
    const [trip, late] = events(
      { start: '2026-12-23T17:00:00', end: '2026-12-27T16:00:00' },
      { start: '2026-12-24T20:00:00', end: '2026-12-24T22:00:00' },
    );
    // Of a long one the end is what somebody wants to know.
    expect([dayOf(trip, NOW, EN), timeOf(trip, NOW, EN)]).toEqual(['Today', 'to Sun']);
    expect([dayOf(late, NOW, EN), timeOf(late, NOW, EN)]).toEqual(['Today', '20:00']);
    const last = new Date(2026, 11, 27, 9).getTime();
    expect(timeOf(trip, last, EN)).toBe('Now');
  });

  it('says of every long one until when, whether it has an hour or not', () => {
    const [holiday, single, trip] = events(
      { start: '2026-12-19', end: '2027-01-02' },
      { start: '2026-12-26', end: '2026-12-27' },
      { start: '2026-12-29T08:00:00', end: '2026-12-31T20:00:00' },
    );
    const all = [holiday, single, trip];
    // "Now" for the one and "All day" for the other, and neither said until when.
    expect(all.map((e) => timeOf(e, NOW, EN))).toEqual(['to Jan 1', 'All day', 'to Dec 31']);
    const lake = events({ start: '2026-12-22T17:00:00', end: '2026-12-25T16:00:00' })[0];
    expect([timeOf(lake, NOW, EN), overText(lake, NOW, EN)]).toEqual(['to Fri', 'Until tomorrow']);
    expect(all.map((e) => overText(e, NOW, EN))).toEqual(['Until Jan 1', 'Sat All day', 'Tue to Dec 31']);
  });

  it('leads with what is next and not with what has been on for days', () => {
    const list = events(
      { summary: 'Holiday', start: '2026-12-19', end: '2027-01-03' },
      { summary: 'Trip', start: '2026-12-22T17:00:00', end: '2026-12-26T16:00:00' },
      { summary: 'Shift', start: '2026-12-23T22:00:00', end: '2026-12-24T21:00:00' },
      { summary: 'Christmas Eve', start: '2026-12-24', end: '2026-12-25' },
      { summary: 'Dinner', start: '2026-12-24T21:00:00', end: '2026-12-24T23:00:00' },
      { summary: 'Christmas', start: '2026-12-25', end: '2026-12-26' },
    );
    const order = (all: typeof list, now = NOW) => inPaneOrder(all, now, EN).map((e) => e.title);
    // The shift is not over yet and began a day ago, but it is no trip.
    expect(order(list)).toEqual(['Shift', 'Dinner', 'Christmas Eve', 'Trip', 'Holiday', 'Christmas']);
    // What has an hour comes before what takes all day.
    expect(order(list.filter((e) => /Eve|Dinner/.test(e.title)))).toEqual(['Dinner', 'Christmas Eve']);
    // On its first day a holiday is one already, and on an evening with nothing else the
    // dentist of tomorrow is what is next.
    const first = new Date(2026, 11, 19, 9).getTime();
    const vet = events(
      { summary: 'Holiday', start: '2026-12-24', end: '2027-01-03' },
      {
        summary: 'Vet',
        start: '2026-12-24T22:00:00',
      },
    );
    expect(order(vet)).toEqual(['Vet', 'Holiday']);
    expect(order(list.filter((e) => /Trip|Christmas$/.test(e.title)))).toEqual(['Christmas', 'Trip']);
    // Only without anything until the end of tomorrow it leads.
    expect(order(list.slice(0, 1), first)).toEqual(['Holiday']);
    const later = events(
      { summary: 'Holiday', start: '2026-12-19', end: '2027-01-03' },
      { summary: 'Dentist', start: '2026-12-26T09:00:00' },
    );
    expect(order(later)).toEqual(['Holiday', 'Dentist']);
  });

  it('counts what is left of today, and a holiday is none of that', () => {
    const list = inPaneOrder(
      events(
        { summary: 'Holiday', start: '2026-12-19', end: '2027-01-03' },
        { summary: 'Dinner', start: '2026-12-24T21:00:00' },
        { summary: 'Christmas Eve', start: '2026-12-24', end: '2026-12-25' },
        { summary: 'Christmas', start: '2026-12-25', end: '2026-12-26' },
      ),
      NOW,
      EN,
    );
    expect(moreToday(list.slice(1), NOW, EN)).toBe(1);
    expect(moreToday(list.slice(2), NOW, EN)).toBe(0);
  });

  it('marks every day it still has', () => {
    const [holiday, one, late] = events(
      { start: '2026-12-22', end: '2026-12-27' },
      { start: '2026-12-25T09:00:00', end: '2026-12-25T10:00:00' },
      { start: '2026-12-26T22:00:00', end: '2026-12-27T01:00:00' },
    );
    const days = (e: typeof one) => daysOn(e, NOW, EN).map((d) => d.getDate());
    expect(days(holiday)).toEqual([24, 25, 26]);
    expect(days(one)).toEqual([25]);
    expect(days(late)).toEqual([26, 27]);
  });
});

describe('the hours in place of the days', () => {
  const HOUR = 3_600_000;
  const at = (hour: number, day = 24) => new Date(2026, 11, day, hour).getTime();
  const hours = Array.from({ length: 25 }, (_, i) => ({
    ...{ t: at(16) + i * HOUR, ms: HOUR, condition: 'sunny', temp: i, rain: null },
  }));

  it('are every third one from the next on, with the moon in the sky of a night', () => {
    const sun = { rises: at(8, 25), sets: at(17) };
    const items = hoursAhead(hours, at(16) + HOUR / 2, sun, EN);
    expect(items.map((h) => h.name)).toEqual(['17', '20', '23', '02', '05', '08', '11', '14']);
    expect(items.map((h) => h.hi)).toEqual([1, 4, 7, 10, 13, 16, 19, 22]);
    expect(items.map((h) => h.night)).toEqual([true, true, true, true, true, false, false, false]);
    // By night it rises first, and sets in the evening after that.
    const night = hoursAhead(hours, at(18), { rises: at(8, 25), sets: at(17, 25) }, EN);
    expect(night.map((h) => h.night)).toEqual([true, true, true, true, true, false, false, false]);
  });

  it('are those of a service that has one every three hours, all of them', () => {
    const every = Array.from({ length: 8 }, (_, i) => ({ ...hours[0], t: at(17) + i * 3 * HOUR }));
    expect(hoursAhead(every, at(16), null, EN)).toHaveLength(8);
    expect(hoursAhead([], at(16), null, EN)).toEqual([]);
    // A dry hour says nothing about rain.
    const [dry, wet] = hoursAhead(
      [
        { ...every[0], rain: 0 },
        { ...every[1], rain: 40 },
      ],
      at(16),
      null,
      EN,
    );
    expect([dry.rain, wet.rain]).toEqual([null, 40]);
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
