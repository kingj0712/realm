import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HassEntity, HassLike, HassWsMessage } from '../types';
import { HISTORY_TTL_MS, HOURS_TTL_MS } from './HistoryCache';
import { createDemoHistory } from './demoHistory';
import { HassStore } from './HassStore';
import { DAY_MS, HOUR_MS, MINUTE_MS, type MeterKind, type RawPoint } from './historySeries';
import { FakeConnection, fakeEntity } from './live/fakeHass';

// Long windows: the statistics as the second provider of the cache. Through HassStore and
// with a Home Assistant that answers by hand, because it is about who is asked for what,
// when, and what a pane sees of it. The arithmetic is in historySeries.test.ts.

// 12:34:30 in UTC, and so 07:34:30 for the browser and the house.
const T0 = Date.UTC(2026, 11, 24, 12, 34, 30);
const ID = 'sensor.oil';
const MONTH = 30 * DAY_MS;

// A sensor that reads 100 less one for every day ago, so any value says where it is from.
const levelAt = (t: number) => 100 - (T0 - t) / DAY_MS;
const oil = (more: HassEntity['attributes'] = {}, state = '100'): HassEntity => ({
  ...fakeEntity(ID, state, { state_class: 'measurement', unit_of_measurement: '%', ...more }),
  last_changed: new Date(T0 - MINUTE_MS).toISOString(),
});

interface Row {
  start: number;
  end: number;
  [type: string]: number | null;
}
// Every hour between two moments. The extremes are 5 off the average.
function hoursOf(fromMs: number, toMs: number): Row[] {
  const rows: Row[] = [];
  for (let start = Math.ceil(fromMs / HOUR_MS) * HOUR_MS; start + HOUR_MS <= toMs; start += HOUR_MS) {
    const mean = levelAt(start + HOUR_MS / 2);
    rows.push({
      start,
      end: start + HOUR_MS,
      mean,
      min: mean - 5,
      max: mean + 5,
      state: null,
      change: null,
    });
  }
  return rows;
}

type Statistics = (message: HassWsMessage, from: number) => unknown;

// What Home Assistant has: readings for ten days, hours for good. The last hour is not in
// them, and neither is the one before it until ten past.
function house({
  entity = oil(),
  statistics = (_message, from) => ({ [ID]: hoursOf(from, T0 - 70 * MINUTE_MS) }),
  unit = '%',
  readings = (from) => {
    const points: RawPoint[] = [];
    for (let t = Math.max(from, T0 - 10 * DAY_MS); t <= Date.now(); t += 10 * MINUTE_MS) {
      points.push({ t, s: levelAt(t).toFixed(4) });
    }
    return points;
  },
}: {
  entity?: HassEntity;
  statistics?: Statistics;
  unit?: string;
  readings?: (from: number) => RawPoint[] | Promise<RawPoint[]>;
} = {}) {
  const connection = new FakeConnection();
  const store = new HassStore();
  // How far back the readings were asked for each time, in hours.
  const asked: number[] = [];
  store.setLiveHistoryProvider(async (_id, from) => {
    asked.push(Math.round(((Date.now() - from) / HOUR_MS) * 100) / 100);
    return readings(from);
  });
  const askedHours: number[] = [];
  const answer = { statistics, unit };
  const callWS = vi.fn(async (message: HassWsMessage): Promise<unknown> => {
    if (message.type === 'get_config') return { components: ['recorder'] };
    if (message.type === 'recorder/get_statistics_metadata') {
      return [{ statistic_id: ID, display_unit_of_measurement: answer.unit }];
    }
    const from = Date.parse(message.start_time as string);
    askedHours.push((Math.floor(Date.now() / HOUR_MS) * HOUR_MS - from) / HOUR_MS);
    return answer.statistics(message, from);
  });
  const sync = (next: HassEntity) => {
    const hass = { states: { [ID]: next }, connection, callWS } as unknown as HassLike;
    store.setLiveLink(hass);
    store.syncFromLive(hass.states!);
  };
  sync(entity);
  return { store, connection, sync, answer, asked, askedHours };
}

const settle = () => vi.advanceTimersByTimeAsync(0);
const days = (store: HassStore, count: number, meter: MeterKind | null = null) =>
  store.getHistoryDays(ID, { count, meter, zone: undefined });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(T0);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('a long window', () => {
  it('is hours of the statistics and a day of readings', async () => {
    const { store, asked, askedHours } = house();
    store.subscribeHistory(ID, () => {}, MONTH);
    await settle();
    expect(asked).toEqual([24]);
    expect(askedHours).toEqual([720]);

    const points = store.getHistoryPoints(ID, 120, MONTH);
    expect(points).toHaveLength(120);
    // No step where the two meet, nothing twice and nothing missing: all of it lies on
    // the one line. The last one is what the sensor reads now.
    const width = MONTH / 120;
    points.slice(0, -1).forEach((point, i) => {
      if (i === 0) return; // begins before the window does
      expect(point.v).toBeCloseTo(levelAt(point.t + width / 2), 1);
    });
    expect(points[119].v).toBe(100);
  });

  it('has the real high and low in its figures and behind its line', async () => {
    const { store } = house();
    store.subscribeHistory(ID, () => {}, MONTH);
    await settle();
    const month = store.getHistorySummary(ID, MONTH)!;
    expect(month.lo).toBeCloseTo(levelAt(T0 - MONTH) - 5, 1);
    // The last hour before the readings begin has the highest. Its average has not.
    expect(month.hi).toBeCloseTo(levelAt(T0 - DAY_MS) + 5, 1);
    expect(month.mean).toBeCloseTo(85, 1);
    expect(month.first).toBeCloseTo(70, 1);
    expect(month.knownMs).toBeGreaterThan(MONTH - HOUR_MS);
    const early = store.getHistoryPoints(ID, 120, MONTH)[10];
    expect(early.hi! - early.v).toBeGreaterThan(4.9);
  });

  it('shows nothing until both are in, and then all of it', async () => {
    let release!: (value: unknown) => void;
    const { store } = house({ statistics: () => new Promise((resolve) => (release = resolve)) });
    const told = vi.fn();
    store.subscribeHistory(ID, told, MONTH);
    await settle();
    expect(store.getHistoryPoints(ID, 120, MONTH)).toEqual([]);
    expect(store.getHistorySummary(ID, DAY_MS)).toBeNull();
    expect(days(store, 28)).toBe('waiting');
    release({ [ID]: hoursOf(T0 - MONTH, T0 - 2 * HOUR_MS) });
    await settle();
    expect(told).toHaveBeenCalledTimes(1);
    expect(store.getHistoryPoints(ID, 120, MONTH)).toHaveLength(120);
    expect(store.getHistorySummary(ID, DAY_MS)).not.toBeNull();
  });

  it('does not show a day on the axis of a month while the month is on its way', async () => {
    const { store, asked, askedHours } = house();
    store.subscribeHistory(ID, () => {});
    await settle();
    store.subscribeHistory(ID, () => {}, MONTH);
    expect(store.getHistoryPoints(ID, 24)).toHaveLength(24);
    expect(store.getHistoryPoints(ID, 120, MONTH)).toEqual([]);
    await settle();
    expect(store.getHistoryPoints(ID, 120, MONTH)).toHaveLength(120);
    // The day was there.
    expect(asked).toEqual([24]);
    expect(askedHours).toEqual([720]);
  });

  it('waits for a day that is out already instead of asking for it again', async () => {
    const { store, asked, askedHours } = house();
    const day = store.loadHistory(ID);
    const month = store.loadHistory(ID, MONTH);
    await day;
    await month;
    expect(asked).toEqual([24]);
    expect(askedHours).toEqual([720]);
    expect(store.getHistoryPoints(ID, 120, MONTH)).toHaveLength(120);
  });

  it('is three days of readings when it is no longer than that', async () => {
    const { store, asked, askedHours } = house();
    store.subscribeHistory(ID, () => {}, 3 * DAY_MS);
    await settle();
    expect(asked).toEqual([72]);
    expect(askedHours).toEqual([]);
  });

  it('is readings all the way for a timeline', async () => {
    const { store, asked, askedHours } = house();
    store.subscribeHistory(ID, () => {}, 7 * DAY_MS, true);
    await settle();
    expect(asked).toEqual([168]);
    expect(askedHours).toEqual([]);
    expect(store.getStateHistory(ID, 7 * DAY_MS).length).toBeGreaterThan(900);
  });

  it('keeps only a day of readings, also when it is open for days', async () => {
    const { store, sync, askedHours } = house();
    store.subscribeHistory(ID, () => {}, MONTH);
    await settle();
    await vi.advanceTimersByTimeAsync(2 * DAY_MS);
    sync({ ...oil({}, '102'), last_changed: new Date(Date.now()).toISOString() });
    // Hours are missing by now unless they were asked for again, which is twice a day.
    expect(askedHours.length).toBeGreaterThanOrEqual(4);
    expect(store.getStateHistory(ID, 7 * DAY_MS).length).toBeLessThan(150);
  });
});

describe('refreshing the hours', () => {
  it('happens twice a day, and not with the readings', async () => {
    const { store, asked, askedHours } = house();
    store.subscribeHistory(ID, () => {}, MONTH);
    await settle();
    await vi.advanceTimersByTimeAsync(HISTORY_TTL_MS + MINUTE_MS);
    expect(asked).toHaveLength(2);
    expect(askedHours).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(HOURS_TTL_MS);
    expect(askedHours).toHaveLength(2);
  });

  it('keeps the old ones when it is refused, and tries again after a minute', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { store, answer, askedHours, asked } = house();
    store.subscribeHistory(ID, () => {}, MONTH);
    await settle();
    answer.statistics = () => Promise.reject({ code: 'unknown_error' });
    await vi.advanceTimersByTimeAsync(HOURS_TTL_MS + 30_000);
    expect(askedHours).toHaveLength(2);
    expect(store.getHistoryPoints(ID, 120, MONTH)).toHaveLength(120);
    await vi.advanceTimersByTimeAsync(3 * MINUTE_MS);
    expect(askedHours).toHaveLength(4);
    expect(warn).toHaveBeenCalledTimes(1);
    // The readings still go back a day only.
    expect(Math.max(...asked)).toBe(24);
  });
});

describe('without statistics', () => {
  // Ten days of the thirty is what the recorder has.
  const seesTenDays = (store: HassStore) => {
    const points = store.getHistoryPoints(ID, 120, MONTH);
    expect(points.length).toBeGreaterThanOrEqual(40);
    expect(points.length).toBeLessThanOrEqual(42);
    expect(store.getHistorySummary(ID, MONTH)?.lo).toBeCloseTo(90, 1);
  };

  it('asks for the readings over the whole window when there are none', async () => {
    const { store, asked, askedHours } = house({ statistics: () => ({}) });
    const told = vi.fn();
    store.subscribeHistory(ID, told, MONTH);
    await settle();
    expect(asked).toEqual([24, 720]);
    expect(told).toHaveBeenCalledTimes(1);
    seesTenDays(store);
    // And from then on it knows.
    await vi.advanceTimersByTimeAsync(HOURS_TTL_MS);
    expect(askedHours).toHaveLength(2);
    expect(Math.max(...asked.slice(2))).toBeLessThan(1);
  });

  it('does the same when it is refused, and changes over when it no longer is', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { store, sync, asked, answer } = house({
      statistics: () => Promise.reject({ code: 'unknown_error' }),
    });
    store.subscribeHistory(ID, () => {}, MONTH);
    await settle();
    expect(asked).toEqual([24, 720]);
    seesTenDays(store);
    answer.statistics = (_message, from) => ({ [ID]: hoursOf(from, T0 - 70 * MINUTE_MS) });
    await vi.advanceTimersByTimeAsync(MINUTE_MS);
    expect(store.getHistoryPoints(ID, 120, MONTH)).toHaveLength(120);
    // The ten days that stood in are let go with the next reading.
    sync({ ...oil({}, '101'), last_changed: new Date(Date.now()).toISOString() });
    expect(store.getStateHistory(ID, MONTH).length).toBeLessThan(150);
  });

  it('says so to a pane that had its day already', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    // Four days old, and the recorder has not a reading more than the day has.
    const { store } = house({
      statistics: () => Promise.reject({ code: 'unknown_command' }),
      readings: () => [{ t: T0 - HOUR_MS, s: '100' }],
    });
    store.subscribeHistory(ID, () => {});
    await settle();
    const told = vi.fn();
    store.subscribeHistory(ID, told, MONTH);
    await settle();
    expect(told).toHaveBeenCalled();
    expect(store.getHistoryPoints(ID, 720, MONTH).length).toBeGreaterThan(0);
  });

  it('never takes rows in another unit', async () => {
    const { store, asked } = house({ unit: 'gal' });
    store.subscribeHistory(ID, () => {}, MONTH);
    await settle();
    expect(asked).toEqual([24, 720]);
    seesTenDays(store);
  });

  it('does not ask for them where the entity has no state_class', async () => {
    for (const state_class of [undefined, 'measurement_angle']) {
      const { store, asked, askedHours } = house({ entity: oil({ state_class }) });
      store.subscribeHistory(ID, () => {}, MONTH);
      await settle();
      expect(asked).toEqual([720]);
      expect(askedHours).toEqual([]);
    }
  });

  it('has the readings as well while the statistics are younger than those', async () => {
    // It got its state_class three days ago.
    const { store, asked } = house({
      statistics: () => ({ [ID]: hoursOf(T0 - 3 * DAY_MS, T0 - 70 * MINUTE_MS) }),
    });
    store.subscribeHistory(ID, () => {}, MONTH);
    await settle();
    expect(asked).toEqual([24, 720]);
    seesTenDays(store);
  });

  it('is content with statistics that are younger than the window but older than the readings', async () => {
    const { store, asked } = house({
      statistics: () => ({ [ID]: hoursOf(T0 - 15 * DAY_MS, T0 - 70 * MINUTE_MS) }),
    });
    store.subscribeHistory(ID, () => {}, MONTH);
    await settle();
    expect(asked).toEqual([24]);
    expect(store.getHistoryPoints(ID, 30, MONTH)).toHaveLength(16);
  });

  it('shows the hours when it is the readings that are refused', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { store } = house({ readings: () => Promise.reject(new Error('404')) });
    store.subscribeHistory(ID, () => {}, MONTH);
    await settle();
    expect(store.getHistoryPoints(ID, 30, MONTH)).toHaveLength(30);
  });
});

describe('the days', () => {
  it('are made of the hours and the readings, the first one from its midnight', async () => {
    const { store, asked, askedHours } = house();
    store.subscribeHistory(ID, () => {}, 28 * DAY_MS + HOUR_MS);
    await settle();
    expect(asked).toEqual([24]);
    expect(askedHours).toEqual([28 * 24 + 1]);
    const found = days(store, 28);
    if (typeof found === 'string') throw new Error(found);
    expect(found).toHaveLength(28);
    expect(new Date(found[27].from).toLocaleString('en-US')).toBe('12/24/2026, 12:00:00 AM');
    expect(found[27].today).toBe(true);
    // Every day is worth its own noon.
    found.slice(0, -1).forEach((day) => expect(day.value).toBeCloseTo(levelAt(day.from + DAY_MS / 2), 1));
    // The same list until something changes.
    expect(days(store, 28)).toBe(found);
  });

  it('are nine when nine are known', async () => {
    const { store } = house({
      statistics: () => ({}),
      readings: () => [{ t: T0 - 8.5 * DAY_MS, s: '40' }],
    });
    store.subscribeHistory(ID, () => {}, 28 * DAY_MS + HOUR_MS);
    await settle();
    const found = days(store, 28);
    if (typeof found === 'string') throw new Error(found);
    expect(found.filter((day) => day.value != null)).toHaveLength(9);
  });

  it('are waited for beside a pane that has its day already', async () => {
    let release!: (value: RawPoint[]) => void;
    for (const state_class of ['measurement', undefined]) {
      let calls = 0;
      const { store } = house({
        entity: oil({ state_class }),
        statistics: () => ({}),
        // The day at once, and what is asked for after that when the test says so.
        readings: (from) =>
          (calls += 1) === 1 ? [{ t: from, s: '90' }] : new Promise((resolve) => (release = resolve)),
      });
      store.subscribeHistory(ID, () => {});
      await settle();
      expect(store.getHistory(ID, 24)).toHaveLength(24);
      store.subscribeHistory(ID, () => {}, 28 * DAY_MS + HOUR_MS);
      expect(days(store, 28)).toBe('waiting');
      await settle();
      // By now it is known that there are no statistics. One day is still not the answer.
      expect(days(store, 28)).toBe('waiting');
      if (state_class) expect(store.getHistoryPoints(ID, 28, 28 * DAY_MS)).toEqual([]);
      release([{ t: T0 - 8.5 * DAY_MS, s: '40' }]);
      await settle();
      const found = days(store, 28);
      if (typeof found === 'string') throw new Error(found);
      expect(found.filter((day) => day.value != null)).toHaveLength(9);
    }
  });

  it('are there when the answer adds nothing to what came in meanwhile', async () => {
    let release!: (value: RawPoint[]) => void;
    const { store, sync } = house({
      entity: oil({ state_class: undefined }),
      readings: () => new Promise((resolve) => (release = resolve)),
    });
    const told = vi.fn();
    store.subscribeHistory(ID, told, 28 * DAY_MS + HOUR_MS);
    await settle();
    sync({ ...oil({ state_class: undefined }, '101'), last_changed: new Date(T0).toISOString() });
    // One reading, and nobody knows yet whether that is all there is.
    expect(days(store, 28)).toBe('waiting');
    told.mockClear();
    release([]);
    await settle();
    expect(told).toHaveBeenCalledTimes(1);
    expect(days(store, 28)).toHaveLength(28);
  });

  it('are not there when nobody would say, which is not the same as none', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const refused = () => Promise.reject(new Error('500'));
    const { store } = house({ statistics: refused, readings: refused });
    const told = vi.fn();
    store.subscribeHistory(ID, told, 28 * DAY_MS + HOUR_MS);
    expect(days(store, 28)).toBe('waiting');
    await settle();
    expect(told).toHaveBeenCalled();
    expect(days(store, 28)).toBe('error');

    const empty = house({ entity: oil({}, 'unknown'), statistics: () => ({}), readings: () => [] });
    empty.store.subscribeHistory(ID, () => {}, 28 * DAY_MS + HOUR_MS);
    await settle();
    const none = days(empty.store, 28);
    if (typeof none === 'string') throw new Error(none);
    expect(none.map((day) => day.value)).toEqual(Array(28).fill(null));
  });
});

describe('what changes around it', () => {
  it('forgets everything when somebody picks another unit', async () => {
    const { store, sync, answer, asked, askedHours } = house();
    store.subscribeHistory(ID, () => {}, MONTH);
    await settle();
    answer.unit = 'gal';
    sync({ ...oil({ unit_of_measurement: 'gal' }, '275'), last_changed: new Date(T0).toISOString() });
    // Not a number in the old unit is left.
    expect(store.getHistoryPoints(ID, 120, MONTH)).toEqual([]);
    expect(store.getHistory(ID, 24)).toEqual([275]);
    await settle();
    expect(asked).toEqual([24, 24]);
    expect(askedHours).toEqual([720, 720]);
    // Offline it has no unit, and that is no other one.
    sync({ ...oil({ unit_of_measurement: undefined }, 'unavailable') });
    sync({ ...oil({ unit_of_measurement: 'gal' }, '274'), last_changed: new Date(T0 + 1).toISOString() });
    await settle();
    expect(asked).toHaveLength(2);
    expect(store.getHistoryPoints(ID, 120, MONTH)).toHaveLength(120);
  });

  it('asks for what happened as soon as the connection is back', async () => {
    const { store, connection, asked } = house();
    const off = store.subscribeHistory(ID, () => {}, MONTH);
    await settle();
    await vi.advanceTimersByTimeAsync(2 * MINUTE_MS);
    expect(asked).toEqual([24]);
    const before = store.getHistoryPoints(ID, 120, MONTH);
    connection.lose();
    expect(store.getHistoryPoints(ID, 120, MONTH)).toBe(before);
    connection.restore();
    await settle();
    // Only what is missing.
    expect(asked).toHaveLength(2);
    expect(asked[1]).toBeLessThan(0.1);
    off();
    expect(connection.listening()).toBe(0);
  });

  it('knows a device that comes in later for what it is', async () => {
    const { store, sync, asked, askedHours } = house({ entity: fakeEntity(ID, 'unavailable') });
    store.subscribeHistory(ID, () => {}, MONTH);
    await settle();
    expect(asked).toEqual([720]);
    sync({ ...oil(), last_changed: new Date(T0).toISOString() });
    await settle();
    // The ten days it had stay, and at the next tick the month is there.
    expect(store.getHistoryPoints(ID, 120, MONTH).length).toBeGreaterThan(38);
    await vi.advanceTimersByTimeAsync(MINUTE_MS);
    expect(askedHours).toEqual([720]);
    expect(asked).toEqual([720]);
    expect(store.getHistoryPoints(ID, 120, MONTH)).toHaveLength(120);
  });

  it('asks for nothing about a sample', async () => {
    const store = new HassStore({ [ID]: oil() });
    const provider = vi.fn(async () => []);
    const callWS = vi.fn(async () => undefined);
    store.setHistoryProvider(createDemoHistory((id) => store.getEntity(id)));
    store.setLiveHistoryProvider(provider);
    store.setLiveLink({ connection: new FakeConnection(), callWS } as unknown as HassLike);
    store.subscribeHistory(ID, () => {}, MONTH);
    expect(store.getHistoryPoints(ID, 120, MONTH)).toHaveLength(120);
    expect(days(store, 28)).toHaveLength(28);
    await settle();
    expect(provider).not.toHaveBeenCalled();
    expect(callWS).not.toHaveBeenCalled();
  });
});
