import { describe, expect, it } from 'vitest';
import recorded from './fixtures/calendar.json';
import { ownEntries, readEventList, readEvents, toAgenda, type CalendarEntry } from './calendar';

// Browser in Detroit (vitest.global-setup.ts), and so is the house unless a test says
// otherwise.
const NOW = new Date(2026, 11, 24, 20, 47).getTime(); // Thursday evening

const entries = (raw: unknown[]): CalendarEntry[] => {
  const reading = readEvents({ events: raw });
  if (typeof reading === 'string') throw new Error(reading);
  return reading.data;
};
const agenda = (raw: unknown[], now = NOW, locale?: object) => toAgenda(entries(raw), now, locale);
const titles = (raw: unknown[], now = NOW, locale?: object) => agenda(raw, now, locale).map((e) => e.title);

describe('what a real Home Assistant sent', () => {
  const [all, withPlumber, without] = recorded.take.events.map((event) => readEvents(event));

  it('reads the same out of the subscription and out of REST', () => {
    expect(readEventList(recorded.rest.answer)).toEqual(all);
    expect(without).toEqual(all);
  });

  it('has the late, the weekly, the yearly and the long one, in order', () => {
    const now = Date.parse(recorded.recordedAt);
    const list = typeof withPlumber === 'string' ? [] : toAgenda(withPlumber.data, now);
    const day = (d: Date | null) => d && `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}`;
    expect(list.map((e) => [e.title, day(e.start), day(e.end), e.allDay])).toEqual([
      ['Dentist', '12/25 23', '12/26 0', false],
      ['Plumber', '12/26 9', '12/26 10', false],
      ['Swimming', '12/26 17', '12/26 18', false],
      ['School holiday', '12/27 0', '1/3 0', true],
      ['Birthday', '12/29 0', '12/30 0', true],
      ['Swimming', '1/2 17', '1/2 18', false],
      ['Swimming', '1/9 17', '1/9 18', false],
      ['Swimming', '1/16 17', '1/16 18', false],
    ]);
    expect(list[0].where).toBe('Main Street 1');
    // Four turns of one event, with one uid.
    expect(new Set(list.map((e) => e.key)).size).toBe(list.length);
  });

  it('has the first of them in the entity itself', () => {
    const own = toAgenda(ownEntries(recorded.state.attributes), Date.parse(recorded.recordedAt));
    expect(own.map((e) => [e.title, e.start.toISOString(), e.where])).toEqual([
      ['Dentist', '2026-12-26T04:30:00.000Z', 'Main Street 1'],
    ]);
  });
});

describe('answers', () => {
  it('takes null for trouble at the other end, and an empty list for an empty list', () => {
    expect(readEvents({ events: null })).toBe('failed');
    expect(readEvents(null)).toBe('failed');
    expect(readEventList({ message: 'Error reading events' })).toBe('failed');
    expect(readEvents({ events: [] })).toEqual({ data: [] });
  });

  it('reads on past an entry that is none', () => {
    expect(
      titles([null, 'x', { summary: 'Never' }, { summary: 'On', start: '2026-12-25T10:00:00Z' }]),
    ).toEqual(['On']);
  });

  // Somebody was busy, and the pane said there was nothing on.
  it('keeps an event without a title', () => {
    const list = [
      { summary: '', start: '2026-12-25T10:00:00Z', end: '2026-12-25T11:00:00Z' },
      {
        start: { dateTime: '2026-12-26T10:00:00Z' },
        end: { dateTime: '2026-12-26T11:00:00Z' },
        summary: null,
      },
    ];
    expect(titles(list)).toEqual(['Untitled event', 'Untitled event']);
  });
});

describe('toAgenda', () => {
  it('drops what is over and keeps what is on, however long ago it began', () => {
    const list = [
      { summary: 'Later', start: '2026-12-26T10:00:00-05:00', end: '2026-12-26T11:00:00-05:00' },
      { summary: 'Over', start: '2026-12-24T10:00:00-05:00', end: '2026-12-24T11:00:00-05:00' },
      { summary: 'On', start: '2026-12-24T20:00:00-05:00', end: '2026-12-24T22:00:00-05:00' },
      { summary: 'Trip', start: '2026-12-01T20:00:00-05:00', end: '2026-12-28T22:00:00-05:00' },
      { summary: 'Holiday', start: '2026-12-19', end: '2027-01-03', all_day: true },
      { summary: 'Yesterday', start: '2026-12-23', end: '2026-12-24', all_day: true },
    ];
    expect(titles(list)).toEqual(['Trip', 'Holiday', 'On', 'Later']);
  });

  it('puts the whole day before its first hour', () => {
    const list = [
      { summary: 'Midnight mass', start: '2026-12-25T00:00:00-05:00', end: '2026-12-25T01:00:00-05:00' },
      { summary: 'Christmas', start: '2026-12-25', end: '2026-12-26', all_day: true },
    ];
    expect(titles(list)).toEqual(['Christmas', 'Midnight mass']);
  });

  it('keeps an all-day event for all of its day, also without a proper end', () => {
    const night = new Date(2026, 11, 25, 23, 59).getTime();
    const day = (extra: object) => [{ summary: 'Christmas', start: '2026-12-25', all_day: true, ...extra }];
    for (const extra of [{}, { end: '2026-12-25' }, { end: '2026-12-26' }]) {
      expect(titles(day(extra), night)).toEqual(['Christmas']);
      expect(titles(day(extra), night + 60_000)).toEqual([]);
    }
  });

  it('has two of the same at the same time twice, under two keys', () => {
    const twin = { summary: 'Bin', start: '2026-12-25T10:00:00Z', end: '2026-12-25T11:00:00Z' };
    const list = agenda([twin, twin]);
    expect(new Set(list.map((e) => e.key)).size).toBe(2);
  });

  it('knows a moment by its zone and a day by its name', () => {
    const berlin = { language: 'en', house_zone: 'Europe/Berlin' };
    const list = [
      { summary: 'Call', start: '2026-12-25T09:00:00+01:00', end: '2026-12-25T10:00:00+01:00' },
      { summary: 'Christmas', start: '2026-12-25', end: '2026-12-26', all_day: true },
    ];
    // Three in the morning in Detroit, and Christmas is on the 25th there as well.
    const seen = agenda(list, NOW, berlin);
    expect(seen.map((e) => [e.title, e.start.getDate(), e.start.getHours()])).toEqual([
      ['Christmas', 25, 0],
      ['Call', 25, 3],
    ]);
  });
});

describe('ownEntries', () => {
  it('reads the one event a calendar carries, on the clock of the house', () => {
    const own = { message: 'Vet', start_time: '2026-12-25 09:00:00', end_time: '2026-12-25 10:00:00' };
    const at = (locale?: object) => toAgenda(ownEntries(own), NOW, locale)[0].start.getHours();
    expect(at()).toBe(9);
    expect(at({ house_zone: 'Europe/Berlin' })).toBe(3);
  });

  it('takes an all-day one as a day', () => {
    const own = {
      message: 'Trip',
      all_day: true,
      start_time: '2026-12-24 00:00:00',
      location: ' Main Street 12 ',
    };
    const [trip] = toAgenda(ownEntries(own), NOW);
    expect([trip.allDay, trip.where, trip.start.getDate()]).toEqual([true, 'Main Street 12', 24]);
  });

  it('has nothing for a calendar with nothing ahead', () => {
    expect(ownEntries({ friendly_name: 'Family' })).toEqual([]);
  });
});
