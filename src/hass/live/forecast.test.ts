import { describe, expect, it } from 'vitest';
import recorded from './fixtures/forecast.json';
import {
  readEntries,
  readForecast,
  toDays,
  toHours,
  typeForDays,
  typeOf,
  type ForecastEntry,
  type ForecastType,
} from './forecast';
import { fakeEntity } from './fakeHass';

// Browser in Detroit (vitest.global-setup.ts), and so is the house unless a test says
// otherwise.
const NOW = new Date(2026, 11, 24, 20, 47).getTime(); // Thursday evening
const HOUR = 3_600_000;
const house = (house_zone: string) => ({ language: 'en', house_zone });

const entriesOf = (raw: unknown): ForecastEntry[] => {
  const reading = readEntries(raw);
  if (typeof reading === 'string') throw new Error(`no entries: ${reading}`);
  return reading.data;
};
const days = (type: ForecastType, raw: unknown[], now = NOW, locale?: object) =>
  toDays(entriesOf(raw), type, now, locale);
const recordedEvent = (type: ForecastType) =>
  recorded.takes.find((take) => take.sent.forecast_type === type)!.events[0];
const at = (day: number, hour: number) => new Date(2026, 11, day, hour).toISOString();

describe('what a weather entity has', () => {
  const entity = (supported_features?: number) => fakeEntity('weather.home', 'sunny', { supported_features });

  it('makes its days of the daily forecast, else of the halves, else of the hours', () => {
    expect([7, 6, 2, 0, undefined].map((bits) => typeForDays(entity(bits)))).toEqual([
      'daily',
      'twice_daily',
      'hourly',
      null,
      null,
    ]);
  });
});

describe('messages', () => {
  it('has nothing at the moment when there is no list, and is not in trouble', () => {
    expect(readForecast({ type: 'daily', forecast: null })).toBe('none');
    expect(readForecast({ type: 'daily', forecast: [] })).toBe('none');
    expect(readForecast(null)).toBe('none');
    expect(readForecast({ forecast: [null, { datetime: 'soon' }, { temperature: 3 }] })).toBe('none');
  });

  it('reads what a real Home Assistant sent', () => {
    const now = Date.parse(recorded.recordedAt);
    const locale = house(recorded.timeZone);
    const read = (type: ForecastType) => {
      const reading = readForecast(recordedEvent(type));
      return typeof reading === 'string' ? [] : reading.data;
    };
    const daily = toDays(read('daily'), 'daily', now, locale);
    expect(daily.map((d) => [d.key, d.hi, d.lo, d.rain])).toEqual([
      ['2026-12-25', -23.3, -26.1, 60],
      ['2026-12-26', -25, -25.6, 25],
      ['2026-12-27', -27.8, -30, 70],
      ['2026-12-28', -30.6, -30.6, 90],
      ['2026-12-29', -28.3, -28.9, 40],
      ['2026-12-30', -25.6, -28.3, null],
      ['2026-12-31', -22.8, -24.4, null],
    ]);
    expect(daily[0]).toMatchObject({ condition: 'snowy', daysAhead: 0 });

    // Four days and three nights. The 28th has no night, so it keeps its own low.
    const halves = toDays(read('twice_daily'), 'twice_daily', now, locale);
    expect(halves.map((d) => [d.key, d.hi, d.lo, d.rain])).toEqual([
      ['2026-12-25', -23.3, -25.6, 60],
      ['2026-12-26', -27.8, -30.6, 90],
      ['2026-12-27', -28.3, -28.3, 40],
      ['2026-12-28', -22.8, -24.4, null],
    ]);

    // Seven hours from four in the afternoon, asked at ten past midnight.
    const hours = toHours(read('hourly'), now, locale);
    expect(hours.map((h) => [h.temp, h.rain])).toEqual([
      [-23.3, 60],
      [-25, 25],
      [-27.8, 70],
      [-30.6, 90],
      [-28.3, 40],
      [-25.6, 0],
      [-22.8, 0],
    ]);
    // Which is a quarter of a day, so it says something about today and nothing more.
    expect(toDays(read('hourly'), 'hourly', now, locale)).toMatchObject([{ daysAhead: 0, hi: -22.8 }]);
  });
});

describe('days', () => {
  const day = (datetime: string, temperature: number | null = 60, extra = {}) => ({
    datetime,
    condition: 'sunny',
    temperature,
    templow: 40,
    ...extra,
  });
  const keys = (raw: unknown[], now = NOW, locale?: object) =>
    days('daily', raw, now, locale).map((d) => `${d.key.slice(5)} ${d.daysAhead}`);

  it('drops the days that have passed and counts from today', () => {
    expect(keys([day(at(23, 12)), day(at(24, 12)), day(at(25, 12))])).toEqual(['12-24 0', '12-25 1']);
  });

  it('keeps a day without a low, and says no chance of rain when there is none', () => {
    const [dry, wet] = days('daily', [
      day(at(25, 12), 60, { templow: null, precipitation_probability: 0 }),
      day(at(26, 12), 60, { precipitation_probability: 80 }),
    ]);
    expect([dry.lo, dry.rain]).toEqual([null, null]);
    expect(wet.rain).toBe(80);
  });

  // The week began yesterday: midnight in London is seven in the evening here.
  it('takes midnight UTC for the name of a day and not for a moment', () => {
    const utc = [24, 25, 26].map((d) => day(`2026-12-${d}T00:00:00+00:00`));
    expect(keys(utc)).toEqual(['12-24 0', '12-25 1', '12-26 2']);
    // Written with the offset of the house it is the same thing.
    const offset = [23, 24, 25].map((d) => day(`2026-12-${d}T19:00:00-05:00`));
    expect(keys(offset)).toEqual(['12-24 0', '12-25 1', '12-26 2']);
    expect(keys(utc, NOW, house('Pacific/Auckland'))).toEqual(['12-25 0', '12-26 1']);
  });

  it('takes noon and midnight of the house, a bare date and a time without a zone', () => {
    const all = (...times: string[]) => keys(times.map((t) => day(t)));
    expect(all('2026-12-24T17:00:00Z', '2026-12-25T17:00:00Z')).toEqual(['12-24 0', '12-25 1']);
    expect(all('2026-12-24T05:00:00Z', '2026-12-25T05:00:00Z')).toEqual(['12-24 0', '12-25 1']);
    expect(all('2026-12-24', '2026-12-25')).toEqual(['12-24 0', '12-25 1']);
    expect(all('2026-12-24T00:00:00', '2026-12-25T00:00:00')).toEqual(['12-24 0', '12-25 1']);
  });

  it('counts the days of the house and not the ones of the screen', () => {
    // Berlin's midnights, on a screen in Detroit where it is still Thursday. Over there
    // it is not.
    const berlin = [23, 24, 25].map((d) => day(`2026-12-${d}T23:00:00Z`));
    expect(keys(berlin, NOW, house('Europe/Berlin'))).toEqual(['12-25 0', '12-26 1']);
  });

  it('loses no day and has none twice where summer time ends', () => {
    // Midnight in Berlin and then steps of 24 hours. The clock went back on the 25th.
    const steps = [0, 1, 2, 3].map((n) =>
      day(new Date(Date.parse('2026-10-23T22:00:00Z') + n * 24 * HOUR).toISOString()),
    );
    const now = Date.parse('2026-10-24T10:00:00Z');
    expect(keys(steps, now, house('Europe/Berlin'))).toEqual(['10-24 0', '10-25 1', '10-26 2', '10-27 3']);
  });

  it('knows a low of today without a high, and no day further on without one', () => {
    const list = days('daily', [day(at(24, 18), null), day(at(25, 12), null), day(at(26, 12))]);
    expect(list.map((d) => [d.daysAhead, d.hi, d.lo])).toEqual([
      [0, null, 40],
      [2, 60, 40],
    ]);
  });
});

describe('days out of halves', () => {
  const half = (datetime: string, is_daytime: boolean, temperature: number, extra = {}) => ({
    datetime,
    is_daytime,
    temperature,
    condition: is_daytime ? 'sunny' : 'clear-night',
    ...extra,
  });
  const read = (raw: unknown[], now = NOW, locale?: object) =>
    days('twice_daily', raw, now, locale).map((d) => [d.daysAhead, d.hi, d.lo, d.condition]);

  it('takes the high of the day and the low of the night after it', () => {
    const [today] = days(
      'twice_daily',
      [
        half(at(25, 6), true, 50, { precipitation_probability: 20 }),
        half(at(25, 18), false, 31, { precipitation_probability: 70 }),
      ],
      new Date(2026, 11, 25, 8).getTime(),
    );
    expect(today).toMatchObject({ hi: 50, lo: 31, rain: 70, condition: 'sunny', daysAhead: 0 });
  });

  it('begins with a night in the evening: a low, and no high that nobody knows', () => {
    expect(
      read([half(at(24, 18), false, 28), half(at(25, 6), true, 50), half(at(25, 18), false, 31)]),
    ).toEqual([
      [0, null, 28, 'clear-night'],
      [1, 50, 31, 'sunny'],
    ]);
  });

  it('gives a night that is under way after midnight to the day before', () => {
    const now = new Date(2026, 11, 25, 2, 10).getTime();
    expect(
      read([half(at(25, 2), false, 28), half(at(25, 6), true, 50), half(at(25, 18), false, 31)], now),
    ).toEqual([[0, 50, 31, 'sunny']]);
  });

  it('is not fooled by a night that begins at midnight UTC', () => {
    // 18:00 in Chicago.
    const chicago = [
      half('2026-12-25T00:00:00+00:00', false, 28),
      half('2026-12-25T12:00:00+00:00', true, 50),
      half('2026-12-26T00:00:00+00:00', false, 31),
    ];
    expect(read(chicago, NOW, house('America/Chicago'))).toEqual([
      [0, null, 28, 'clear-night'],
      [1, 50, 31, 'sunny'],
    ]);
  });

  it('reads halves that have a date and no hour', () => {
    const now = new Date(2026, 11, 25, 5).getTime();
    const dates = [
      half('2026-12-25', false, 0, { temperature: null, templow: 28 }),
      half('2026-12-25', true, 50),
      half('2026-12-25', false, 0, { temperature: null, templow: 31 }),
      half('2026-12-26', true, 48),
    ];
    expect(read(dates, now)).toEqual([
      [0, 50, 31, 'sunny'],
      [1, 48, null, 'sunny'],
    ]);
  });
});

describe('days out of hours', () => {
  const run = (from: number, count: number, step = 1, temp = (h: number) => h % 24, extra = {}) =>
    Array.from({ length: count }, (_, i) => ({
      datetime: new Date(from + i * step * HOUR).toISOString(),
      condition: 'cloudy',
      temperature: temp(i * step),
      ...extra,
    }));

  it('leaves out a day of which less than three quarters are known', () => {
    // From 20:00 today, 45 hours: four of today, all of tomorrow, 17 of the day after.
    const list = days('hourly', run(new Date(2026, 11, 24, 20).getTime(), 45));
    expect(list.map((d) => d.daysAhead)).toEqual([1]);
    const longer = days('hourly', run(new Date(2026, 11, 24, 20).getTime(), 46));
    expect(longer.map((d) => d.daysAhead)).toEqual([1, 2]);
  });

  it('says what is left of today for as long as that is a quarter of it', () => {
    const from = (hour: number) => {
      const t = new Date(2026, 11, 24, hour).getTime();
      return days('hourly', run(t, 24 - hour), t).map((d) => [d.hi, d.lo]);
    };
    expect(from(18)).toEqual([[5, 0]]);
    expect(from(19)).toEqual([]);
  });

  it('counts an entry every three hours for three hours', () => {
    const list = days('hourly', run(new Date(2026, 11, 25, 1).getTime(), 16, 3));
    expect(list.map((d) => d.daysAhead)).toEqual([1, 2]);
  });

  it('gives a day the sky it mostly has, and the rain when there are three hours of it', () => {
    const sky = (wetHours: number) => {
      const hours = run(new Date(2026, 11, 25, 0).getTime(), 24).map((h, i) => ({
        ...h,
        condition: i < 7 || i > 18 ? 'clear-night' : i < 7 + wetHours ? 'rainy' : 'cloudy',
        precipitation_probability: i === 8 ? 70 : 10,
      }));
      return days('hourly', hours)[0];
    };
    expect(sky(2).condition).toBe('cloudy');
    expect(sky(3).condition).toBe('rainy');
    expect(sky(3).rain).toBe(70);
  });

  it('knows which kind an old list is', () => {
    expect(typeOf(entriesOf(run(NOW, 5)))).toBe('hourly');
    expect(typeOf(entriesOf(run(NOW, 5, 24)))).toBe('daily');
    expect(typeOf(entriesOf(run(NOW, 5, 12, () => 3, { is_daytime: true })))).toBe('twice_daily');
    expect(typeOf(entriesOf(run(NOW, 1)))).toBe('daily');
  });
});

describe('the next 24 hours', () => {
  const hour = (t: number, temperature: number | null = 50, rain?: number) => ({
    datetime: new Date(t).toISOString(),
    condition: 'cloudy',
    temperature,
    precipitation_probability: rain,
  });
  const eight = new Date(2026, 11, 24, 20).getTime();
  const list = (raw: unknown[], now = NOW) => toHours(entriesOf(raw), now);

  it('begins with the hour we are in and ends where the 24 hours do', () => {
    const hours = list(Array.from({ length: 48 }, (_, i) => hour(eight + (i - 5) * HOUR)));
    expect(hours[0].t).toBe(eight);
    expect(hours).toHaveLength(25);
    expect(hours[24].t).toBe(eight + 24 * HOUR);
  });

  it('is as long as the hours there are, and nothing under three', () => {
    const short = (count: number) => list(Array.from({ length: count }, (_, i) => hour(eight + i * HOUR)));
    expect(short(7)).toHaveLength(7);
    expect(short(2)).toEqual([]);
  });

  it('has the hours that begin later today, but not the ones of tomorrow night', () => {
    const later = list(Array.from({ length: 30 }, (_, i) => hour(eight + (i + 10) * HOUR)));
    expect(later[0].t).toBe(eight + 10 * HOUR);
    expect(later[later.length - 1].t).toBeLessThanOrEqual(NOW + 24 * HOUR);
  });

  it('puts them in order, each once, and leaves out one without a number', () => {
    const mixed = [
      hour(eight + 2 * HOUR, 52),
      hour(eight, 50, 30),
      hour(eight + HOUR, null),
      hour(eight + 3 * HOUR, 53),
      hour(eight + 3 * HOUR, 53),
    ];
    expect(list(mixed).map((h) => [h.temp, h.rain])).toEqual([
      [50, 30],
      [52, null],
      [53, null],
    ]);
  });
});
