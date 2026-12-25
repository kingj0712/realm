import { describe, expect, it, vi } from 'vitest';
import type { HassEntity, HassWsMessage } from '../../types';
import { DAY_MS, HOUR_MS, daysOf, type HourRow } from '../historySeries';
import { fakeEntity } from './fakeHass';
import recorded from './fixtures/statistics.json';
import { createStatisticsSource, readHours, sameUnit } from './statistics';

const THERMOMETER = 'sensor.outside_temperature';
const ENERGY = 'sensor.total_energy_kwh';
const WATER = 'sensor.water_meter';

describe('the hours of a recorded answer', () => {
  const { clockChange, replaced, without } = recorded;

  // The midnights are Home Assistant's own here. That Realm finds the same ones is tested
  // in format/zone.test.ts and HistoryCache.statistics.test.ts.
  const daysFrom = (hours: HourRow[], rows: { start: number; end: number }[], meter: 'up' | 'net' | null) =>
    daysOf(
      [],
      rows.map((row) => row.start),
      rows[rows.length - 1].end,
      meter,
      hours,
    );

  it('makes the days Home Assistant makes, also the one with 25 hours', () => {
    const rows = clockChange.days[THERMOMETER];
    expect(rows.map((row) => (row.end - row.start) / HOUR_MS)).toEqual([24, 25, 24]);
    const days = daysFrom(readHours(clockChange.hours[THERMOMETER], 'measured'), rows, null);
    days.forEach((day, i) => expect(day.value).toBeCloseTo(rows[i].mean!, 6));
  });

  it('counts what a meter counted, an hour more in the long day', () => {
    const rows = clockChange.days[ENERGY];
    const days = daysFrom(readHours(clockChange.hours[ENERGY], 'counted'), rows, 'net');
    expect(days.map((day) => day.value)).toEqual(rows.map((row) => row.change));
    expect(days[1].value! - days[0].value!).toBeCloseTo(0.25, 6);
  });

  it('counts through the replacement of a meter', () => {
    const hours = readHours(replaced.hours[WATER], 'counted');
    const rows = replaced.days[WATER];
    expect(daysFrom(hours, rows, 'up').map((day) => day.value)).toEqual([320, 320, 320]);
    // The reading itself starts over, and is never made up from what was before.
    expect(Math.min(...hours.map((hour) => hour.lo))).toBe(20);
    expect(hours[hours.length - 1].last).toBe(rows[2].state);
  });

  it('keeps the real extremes beside the average', () => {
    const [first] = clockChange.hours[THERMOMETER];
    expect(readHours([first], 'measured')[0]).toEqual({
      from: first.start,
      to: first.end,
      mean: first.mean,
      lo: first.min,
      hi: first.max,
      first: first.mean,
      last: first.mean,
      used: 0,
    });
  });

  it('is empty for an entity without statistics', () => {
    expect(without.result).toEqual({});
    expect(readHours((without.result as Record<string, unknown>)['sensor.nothing'], 'measured')).toEqual([]);
  });
});

describe('readHours', () => {
  const row = (i: number, more: object) => ({ start: i * HOUR_MS, end: (i + 1) * HOUR_MS, ...more });

  it('starts an hour of a meter where the one before ended', () => {
    const hours = readHours(
      [row(0, { state: 12, change: 2 }), row(1, { state: 15, change: 3 }), row(3, { state: 21, change: 6 })],
      'counted',
    );
    expect(hours.map((h) => [h.first, h.last, h.mean])).toEqual([
      [10, 12, 11],
      [12, 15, 13.5],
      // Two o'clock is missing, and what was counted then is in the next one.
      [15, 21, 18],
    ]);
  });

  it('does not start a meter below zero when it was reset in its first hour', () => {
    expect(readHours([row(0, { state: 3, change: 40 })], 'counted')[0]).toMatchObject({ first: 3, used: 40 });
    expect(readHours([row(0, { state: -3, change: -5 })], 'counted')[0]).toMatchObject({ first: 2, lo: -3 });
  });

  it('leaves out rows without the figures, and whatever is no row', () => {
    const meter = row(0, { mean: null, min: null, max: null, state: 5, change: 1 });
    const reading = row(1, { mean: 5, min: 4, max: 6, state: null, change: null });
    expect(readHours([meter, reading], 'measured')).toHaveLength(1);
    expect(readHours([meter, reading], 'counted')).toHaveLength(1);
    // A wind direction has an average only.
    expect(readHours([row(0, { mean: 170, min: null, max: null })], 'measured')).toEqual([]);
    for (const nothing of [undefined, null, {}, 'x', [{}], [{ start: 5, end: 5, mean: 1, min: 1, max: 1 }]]) {
      expect(readHours(nothing, 'measured')).toEqual([]);
    }
  });
});

describe('sameUnit', () => {
  it('knows the spellings of one unit apart from two units', () => {
    expect(sameUnit('m³', 'm3')).toBe(true);
    expect(sameUnit('\u00b5g/m³', '\u03bcg/m³')).toBe(true);
    expect(sameUnit('RPM', 'rpm')).toBe(true);
    expect(sameUnit(undefined, null)).toBe(true);
    expect(sameUnit('mW', 'MW')).toBe(false);
    expect(sameUnit('gal', '%')).toBe(false);
    expect(sameUnit('%', undefined)).toBe(false);
  });
});

describe('asking', () => {
  const NOW = Date.UTC(2026, 11, 24, 12, 34);
  const HOUR = { start: 0, end: HOUR_MS, mean: 5, min: 4, max: 6, state: null, change: null };

  function source(entities: HassEntity[], units: Record<string, string | null> = {}) {
    const states = new Map(entities.map((entity) => [entity.entity_id, entity]));
    const callWS = vi.fn(async (message: HassWsMessage): Promise<unknown> => {
      const ids = message.statistic_ids as string[];
      if (message.type === 'recorder/statistics_during_period') {
        return Object.fromEntries(ids.map((id) => [id, [HOUR]]));
      }
      return ids.map((statistic_id) => ({
        statistic_id,
        display_unit_of_measurement:
          statistic_id in units
            ? units[statistic_id]
            : states.get(statistic_id)?.attributes.unit_of_measurement,
      }));
    });
    const asked = () =>
      callWS.mock.calls.map(([m]) => m).filter((m) => m.type === 'recorder/statistics_during_period');
    const link = { callWS: callWS as never };
    return { source: createStatisticsSource(link, (id) => states.get(id) ?? null), callWS, asked };
  }
  const sensor = (id: string, state_class = 'measurement', unit_of_measurement = '%') =>
    fakeEntity(id, '5', { state_class, unit_of_measurement });

  it('covers what Home Assistant keeps statistics of', () => {
    const { source: s } = source([
      sensor('sensor.a'),
      sensor('sensor.b', 'total'),
      sensor('sensor.c', 'total_increasing'),
      sensor('sensor.d', 'measurement_angle'),
      fakeEntity('sensor.e', '5'),
    ]);
    expect(['a', 'b', 'c', 'd', 'e', 'f'].filter((id) => s.covers(`sensor.${id}`))).toEqual(['a', 'b', 'c']);
  });

  it('puts what is asked in one go in one question, from the earliest hour', async () => {
    vi.setSystemTime(NOW);
    const { source: s, asked, callWS } = source([sensor('sensor.a'), sensor('sensor.b')]);
    const [a, b] = await Promise.all([
      s.hours('sensor.a', NOW - 7 * DAY_MS),
      s.hours('sensor.b', NOW - 30 * DAY_MS),
      s.hours('sensor.a', NOW - 7 * DAY_MS),
    ]);
    expect(a).toHaveLength(1);
    expect(b).toHaveLength(1);
    expect(callWS).toHaveBeenCalledTimes(2);
    expect(asked()).toEqual([
      {
        type: 'recorder/statistics_during_period',
        start_time: '2026-11-24T12:00:00.000Z',
        statistic_ids: ['sensor.a', 'sensor.b'],
        period: 'hour',
        types: ['mean', 'min', 'max', 'state', 'change'],
      },
    ]);
    vi.useRealTimers();
  });

  it('does not make a week pay for the year beside it', async () => {
    vi.setSystemTime(NOW);
    const { source: s, asked } = source([sensor('sensor.a'), sensor('sensor.b')]);
    await Promise.all([s.hours('sensor.a', NOW - 7 * DAY_MS), s.hours('sensor.b', NOW - 365 * DAY_MS)]);
    expect(asked().map((m) => m.statistic_ids)).toEqual([['sensor.a'], ['sensor.b']]);
    vi.useRealTimers();
  });

  it('has nothing in a unit the entity does not have', async () => {
    const { source: s } = source([sensor('sensor.tank'), sensor('sensor.meter', 'measurement', 'm³')], {
      'sensor.tank': 'gal',
      'sensor.meter': 'm3',
    });
    expect(await s.hours('sensor.tank', 0)).toEqual([]);
    expect(await s.hours('sensor.meter', 0)).toHaveLength(1);
  });

  it('passes a refusal on to everybody who asked', async () => {
    const { source: s, callWS } = source([sensor('sensor.a'), sensor('sensor.b')]);
    callWS.mockRejectedValue({ code: 'unknown_error', message: 'busy' });
    const both = [s.hours('sensor.a', 0), s.hours('sensor.b', 0)];
    await expect(both[0]).rejects.toMatchObject({ code: 'unknown_error' });
    await expect(both[1]).rejects.toMatchObject({ code: 'unknown_error' });
  });
});
