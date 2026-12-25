import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HassEntity } from '../types';
import { createDemoHistory } from './demoHistory';
import { HassStore } from './HassStore';
import {
  HISTORY_IDLE_MS,
  HISTORY_RETRY_MS,
  HISTORY_TICK_MS,
  HISTORY_TTL_MS,
  LONG_SERIES_MS,
} from './HistoryCache';
import { DAY_MS, HOUR_MS, MINUTE_MS, type RawPoint } from './historySeries';

// These go through HassStore on purpose: the cache only matters as the store
// wires it (setEntity and syncFromLive feeding it, live vs demo routing).

// 12:00:30 UTC. Half a minute past the hour so bucket edges, the minute
// slot and "now" are three different instants.
const T0 = Date.UTC(2026, 11, 24, 12, 0, 30);
const NOON = Date.UTC(2026, 11, 24, 12, 0, 0);
const ID = 'sensor.pond_temp';

function entity(entityId: string, state: string, changedMs: number): HassEntity {
  const stamp = new Date(changedMs).toISOString();
  return {
    entity_id: entityId,
    state,
    attributes: {},
    last_changed: stamp,
    last_updated: stamp,
    context: { id: 'ctx', user_id: null, parent_id: null },
  };
}

type Rows = RawPoint[] | ((entityId: string, from: number, to: number) => RawPoint[]);

// A store where ID is a live entity backed by a fake recorder. `current` is
// what the entity reads right now and since when. It has to agree with the
// newest row: after a load the cache adds the current state to the series
// (the recorder can lag), so a fixture that contradicts itself shows up as
// an extra point.
function liveStore(rows: Rows = [], current: [state: string, changedMs: number] = ['20', T0 - 6 * HOUR_MS]) {
  const store = new HassStore();
  const provider = vi.fn(async (entityId: string, from: number, to: number) =>
    typeof rows === 'function' ? rows(entityId, from, to) : rows,
  );
  store.setLiveHistoryProvider(provider);
  store.syncFromLive({ [ID]: entity(ID, current[0], current[1]) });
  return { store, provider };
}

// A promise the test settles by hand, to hold a fetch "in flight".
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

// The recorder's answer for the 24h before T0: 10 since before the window,
// 20 from six hours ago.
const DAY_ROWS: RawPoint[] = [
  { t: T0 - DAY_MS, s: '10' },
  { t: T0 - 6 * HOUR_MS, s: '20' },
];

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(T0);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('live history: loading', () => {
  it('shares one request between concurrent loads', async () => {
    const { store, provider } = liveStore(DAY_ROWS);
    const loads = [store.loadHistory(ID), store.loadHistory(ID), store.loadHistory(ID)];
    expect(provider).toHaveBeenCalledTimes(1);
    expect(loads[1]).toBe(loads[0]);
    expect(loads[2]).toBe(loads[0]);
    await Promise.all(loads);
    expect(provider).toHaveBeenCalledTimes(1);
    expect(provider).toHaveBeenCalledWith(ID, T0 - DAY_MS, T0);
  });

  it('makes one request for three panes on one sensor', async () => {
    const { store, provider } = liveStore(DAY_ROWS);
    const offs = [
      store.subscribeHistory(ID, () => {}),
      store.subscribeHistory(ID, () => {}),
      store.subscribeHistory(ID, () => {}),
    ];
    await store.loadHistory(ID);
    expect(provider).toHaveBeenCalledTimes(1);
    offs.forEach((off) => off());
  });

  it('asks once, for the longest window, when panes mount together', async () => {
    const { store, provider } = liveStore(DAY_ROWS);
    const offs = [
      store.subscribeHistory(ID, () => {}, DAY_MS),
      store.subscribeHistory(ID, () => {}, 30 * DAY_MS),
      store.subscribeHistory(ID, () => {}, 7 * DAY_MS),
    ];
    await Promise.resolve();
    expect(provider).toHaveBeenCalledTimes(1);
    expect(provider).toHaveBeenCalledWith(ID, T0 - 30 * DAY_MS, T0);
    offs.forEach((off) => off());
  });

  it('asks for nothing when the pane is gone before the commit ends', async () => {
    const { store, provider } = liveStore(DAY_ROWS);
    store.subscribeHistory(ID, () => {})();
    await Promise.resolve();
    expect(provider).not.toHaveBeenCalled();
  });

  it('does not ask again once the window is cached', async () => {
    const { store, provider } = liveStore(DAY_ROWS);
    await store.loadHistory(ID);
    await store.loadHistory(ID);
    // A shorter window is already inside the cached one.
    await store.loadHistory(ID, HOUR_MS);
    expect(provider).toHaveBeenCalledTimes(1);
  });

  it('never fetches from a read', async () => {
    const { store, provider } = liveStore(DAY_ROWS);
    // Reads before any load: empty, and no call. The old getHistory fired
    // the async provider here on every render.
    expect(store.getHistory(ID, 24)).toEqual([]);
    expect(store.getHistoryPoints(ID, 24)).toEqual([]);
    expect(store.getStateHistory(ID)).toEqual([]);
    expect(store.getHistory(ID, 60, 7 * DAY_MS)).toEqual([]);
    expect(provider).not.toHaveBeenCalled();
    // Still no extra calls from reads once data is there.
    await store.loadHistory(ID);
    store.getHistory(ID, 24);
    store.getHistory(ID, 60, 7 * DAY_MS);
    expect(provider).toHaveBeenCalledTimes(1);
  });

  it('fetches the longer window when one is asked for', async () => {
    const { store, provider } = liveStore(DAY_ROWS);
    await store.loadHistory(ID);
    await store.loadHistory(ID, 7 * DAY_MS);
    expect(provider).toHaveBeenCalledTimes(2);
    expect(provider).toHaveBeenLastCalledWith(ID, T0 - 7 * DAY_MS, T0);
    await store.loadHistory(ID, 7 * DAY_MS);
    expect(provider).toHaveBeenCalledTimes(2);
  });

  it('does not reuse a pending request that is too short', async () => {
    const short = deferred<RawPoint[]>();
    const long = deferred<RawPoint[]>();
    const { store, provider } = liveStore();
    provider.mockReturnValueOnce(short.promise).mockReturnValueOnce(long.promise);
    const day = store.loadHistory(ID);
    const week = store.loadHistory(ID, 7 * DAY_MS);
    expect(week).not.toBe(day);
    expect(provider).toHaveBeenCalledTimes(2);
    // A second week-long request rides on the pending one.
    expect(store.loadHistory(ID, 7 * DAY_MS)).toBe(week);
    short.resolve(DAY_ROWS);
    long.resolve([{ t: T0 - 7 * DAY_MS, s: '5' }, ...DAY_ROWS]);
    await Promise.all([day, week]);
    expect(store.getHistory(ID, 7, 7 * DAY_MS)).toHaveLength(7);
  });

  it('keeps a pending request shared while it is still out', async () => {
    const pending = deferred<RawPoint[]>();
    const { store, provider } = liveStore();
    provider.mockReturnValueOnce(pending.promise);
    const first = store.loadHistory(ID);
    vi.setSystemTime(T0 + 5_000);
    expect(store.loadHistory(ID)).toBe(first);
    expect(provider).toHaveBeenCalledTimes(1);
    pending.resolve(DAY_ROWS);
    await first;
  });

  it('logs a failed fetch, backs off, then retries', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { store, provider } = liveStore(DAY_ROWS);
    provider.mockRejectedValueOnce(new Error('recorder down'));
    await expect(store.loadHistory(ID)).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(store.getHistory(ID)).toEqual([]);

    await store.loadHistory(ID);
    expect(provider).toHaveBeenCalledTimes(1);

    vi.setSystemTime(T0 + HISTORY_RETRY_MS);
    await store.loadHistory(ID);
    expect(provider).toHaveBeenCalledTimes(2);
    expect(store.getHistory(ID).length).toBeGreaterThan(0);
  });

  it('retries a failing endpoint after a minute, then less and less often', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { store, provider } = liveStore();
    const calledAt: number[] = [];
    // Fails 200 ms after it is asked, the way a real request does. The retry
    // clock has to run from when the request STARTED: counted from when it
    // failed, the tick one minute later is always 200 ms too early and the
    // retry slips a whole minute.
    provider.mockImplementation(() => {
      calledAt.push((Date.now() - T0) / MINUTE_MS);
      return new Promise<RawPoint[]>((_resolve, reject) => {
        setTimeout(() => reject(new Error('history is not loaded')), 200);
      });
    });
    const off = store.subscribeHistory(ID, () => {});
    await vi.advanceTimersByTimeAsync(40 * MINUTE_MS);
    // Waits of 1, 2, 4 and 8 minutes, then every 10 (the top-up interval).
    expect(calledAt).toEqual([0, 1, 3, 7, 15, 25, 35]);
    off();
  });

  it('warns once per run of failures, not on every attempt', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { store, provider } = liveStore(DAY_ROWS);
    const failing = async () => {
      throw new Error('recorder down');
    };
    provider.mockImplementationOnce(failing).mockImplementationOnce(failing).mockImplementationOnce(failing);
    const off = store.subscribeHistory(ID, () => {});
    // Fails at 0, 1 and 3 minutes; the attempt at 7 minutes works.
    await vi.advanceTimersByTimeAsync(6 * MINUTE_MS);
    expect(provider).toHaveBeenCalledTimes(3);
    expect(warn).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(MINUTE_MS);
    expect(provider).toHaveBeenCalledTimes(4);
    expect(store.getHistory(ID, 24)).toHaveLength(24);

    // A later failure is a new run: it is reported again, and the wait
    // starts over at one minute.
    provider.mockImplementationOnce(failing);
    await vi.advanceTimersByTimeAsync(HISTORY_TTL_MS);
    expect(provider).toHaveBeenCalledTimes(5);
    expect(warn).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(MINUTE_MS);
    expect(provider).toHaveBeenCalledTimes(6);
    off();
  });

  it('survives a provider that throws synchronously', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const store = new HassStore();
    store.setLiveHistoryProvider(() => {
      throw new Error('boom');
    });
    store.syncFromLive({ [ID]: entity(ID, '20', T0) });
    await expect(store.loadHistory(ID)).resolves.toBeUndefined();
  });

  it('ignores empty ids and nonsense windows', async () => {
    const { store, provider } = liveStore(DAY_ROWS);
    await store.loadHistory('');
    await store.loadHistory(ID, 0);
    expect(store.getHistory('', 24)).toEqual([]);
    expect(store.getHistory(ID, 0)).toEqual([]);
    expect(store.getHistory(ID, 24, -1)).toEqual([]);
    expect(provider).not.toHaveBeenCalled();
  });
});

describe('live history: resampling', () => {
  it('cuts the window into time buckets on a fixed grid', async () => {
    const { store } = liveStore(DAY_ROWS);
    await store.loadHistory(ID);
    const points = store.getHistoryPoints(ID, 24);
    // Hour buckets on the hour; the last one (12:00 to 13:00) is in progress.
    expect(points).toHaveLength(24);
    expect(points[0].t).toBe(NOON - 23 * HOUR_MS);
    expect(points[23].t).toBe(NOON);
    // 10 until 06:00:30, then 20. The 06:00 bucket holds 30s of the old
    // value and 3570s of the new one.
    const values = points.map((point) => point.v);
    expect(values.slice(0, 17)).toEqual(new Array(17).fill(10));
    expect(values[17]).toBeCloseTo((10 * 30 + 20 * 3570) / 3600, 10);
    expect(values.slice(18)).toEqual(new Array(6).fill(20));
    expect(store.getHistory(ID, 24)).toEqual(values);
  });

  it('serves any point count from the one cached series', async () => {
    const { store, provider } = liveStore(DAY_ROWS);
    await store.loadHistory(ID);
    expect(store.getHistory(ID, 4)).toHaveLength(4);
    expect(store.getHistory(ID, 30)).toHaveLength(30);
    expect(store.getHistory(ID, 60)).toHaveLength(60);
    expect(store.getHistory(ID, 14)).toHaveLength(14);
    expect(provider).toHaveBeenCalledTimes(1);
  });

  it('uses the window parameter', async () => {
    const { store } = liveStore(DAY_ROWS);
    await store.loadHistory(ID);
    // Default is 24h: the day starts at 10 and ends at 20.
    const day = store.getHistory(ID, 4);
    expect(day[0]).toBe(10);
    expect(day[3]).toBe(20);
    // The last hour only ever saw 20.
    expect(store.getHistory(ID, 4, HOUR_MS)).toEqual([20, 20, 20, 20]);
    const quarter = store.getHistoryPoints(ID, 4, HOUR_MS);
    expect(quarter[1].t - quarter[0].t).toBe(15 * MINUTE_MS);
  });

  it('skips buckets with no data instead of inventing them', async () => {
    // Recorded for the last two hours only.
    const { store } = liveStore([{ t: T0 - 2 * HOUR_MS, s: '7' }], ['7', T0 - 2 * HOUR_MS]);
    await store.loadHistory(ID);
    const points = store.getHistoryPoints(ID, 24);
    expect(points).toHaveLength(3);
    expect(points[0].t).toBe(NOON - 2 * HOUR_MS);
    expect(points.every((point) => point.v === 7)).toBe(true);
  });

  it('keeps non-numeric states out of the numeric series', async () => {
    const { store } = liveStore(
      [
        { t: T0 - DAY_MS, s: '5' },
        { t: T0 - 4 * HOUR_MS, s: 'unavailable' },
        { t: T0 - 2 * HOUR_MS, s: '9' },
      ],
      ['9', T0 - 2 * HOUR_MS],
    );
    await store.loadHistory(ID);
    const values = store.getHistory(ID, 24);
    expect(values.every((value) => value === 5 || value === 9)).toBe(true);
    // Unavailable from 08:00:30 to 10:00:30. The 08:00 and 10:00 buckets
    // each still saw a reading; only the 09:00 bucket has nothing in it.
    expect(values).toHaveLength(23);
    const stamps = store.getHistoryPoints(ID, 24).map((point) => point.t);
    expect(stamps).not.toContain(NOON - 3 * HOUR_MS);
    expect(stamps).toContain(NOON - 4 * HOUR_MS);
    expect(stamps).toContain(NOON - 2 * HOUR_MS);
  });

  it('clamps an absurd point count', async () => {
    const { store } = liveStore(DAY_ROWS);
    await store.loadHistory(ID);
    expect(store.getHistory(ID, 1e9).length).toBeLessThanOrEqual(2000);
  });
});

describe('live history: snapshots', () => {
  it('returns the same array until something changes', async () => {
    const { store } = liveStore(DAY_ROWS);
    await store.loadHistory(ID);
    const values = store.getHistory(ID, 24);
    const points = store.getHistoryPoints(ID, 24);
    const segments = store.getStateHistory(ID);
    vi.setSystemTime(T0 + 20_000);
    expect(store.getHistory(ID, 24)).toBe(values);
    expect(store.getHistoryPoints(ID, 24)).toBe(points);
    expect(store.getStateHistory(ID)).toBe(segments);
  });

  it('keeps the same array for an idle sensor as the minutes pass', async () => {
    const { store } = liveStore(DAY_ROWS);
    await store.loadHistory(ID);
    const values = store.getHistory(ID, 24);
    const points = store.getHistoryPoints(ID, 24);
    for (let minute = 1; minute <= 9; minute += 1) {
      vi.setSystemTime(T0 + minute * MINUTE_MS);
      expect(store.getHistory(ID, 24)).toBe(values);
      expect(store.getHistoryPoints(ID, 24)).toBe(points);
    }
  });

  it('slides the window when a bucket boundary passes', async () => {
    const { store } = liveStore(DAY_ROWS);
    await store.loadHistory(ID);
    const before = store.getHistoryPoints(ID, 24);
    vi.setSystemTime(NOON + HOUR_MS + 5_000);
    const after = store.getHistoryPoints(ID, 24);
    expect(after).not.toBe(before);
    expect(after[0].t).toBe(before[0].t + HOUR_MS);
    expect(after[after.length - 1].t).toBe(NOON + HOUR_MS);
  });

  it('keeps every snapshot that is in use, however many there are', async () => {
    const { store } = liveStore(DAY_ROWS);
    await store.loadHistory(ID);
    // Twenty panes on one sensor, each with its own point count. More than
    // the cache means to keep, but all of them are being read right now.
    // Throwing any of them away hands React a new array on its next read,
    // which it takes for a change, and the render loop never ends.
    const counts = Array.from({ length: 20 }, (_, i) => 10 + i);
    const first = counts.map((count) => store.getHistory(ID, count));
    const second = counts.map((count) => store.getHistory(ID, count));
    second.forEach((values, i) => expect(values).toBe(first[i]));
    // Still true once a state change has been through all of them.
    store.syncFromLive({ [ID]: entity(ID, '21', T0 + 1_000) });
    const third = counts.map((count) => store.getHistory(ID, count));
    counts.forEach((count, i) => expect(store.getHistory(ID, count)).toBe(third[i]));
  });

  it('clears out snapshots nobody has read for a while', async () => {
    const { store } = liveStore(DAY_ROWS);
    await store.loadHistory(ID);
    // What dragging a point count in the Inspector leaves behind: twenty
    // snapshots, of which the tile goes on reading one.
    const counts = Array.from({ length: 20 }, (_, i) => 10 + i);
    const first = counts.map((count) => store.getHistory(ID, count));
    for (let minute = 1; minute <= 3; minute += 1) {
      vi.setSystemTime(T0 + minute * MINUTE_MS);
      // Idle sensor, same hour: the tile in use keeps its array.
      expect(store.getHistory(ID, 10)).toBe(first[0]);
    }
    // The other nineteen are gone: reading one now builds it again (equal
    // values in a new array, where a kept snapshot would hand back the old).
    const again = store.getHistory(ID, 11);
    expect(again).toEqual(first[1]);
    expect(again).not.toBe(first[1]);
  });

  it('extends the open segment every minute', async () => {
    const { store } = liveStore(DAY_ROWS);
    await store.loadHistory(ID);
    const before = store.getStateHistory(ID);
    vi.setSystemTime(T0 + MINUTE_MS);
    const after = store.getStateHistory(ID);
    expect(after[after.length - 1].end - before[before.length - 1].end).toBe(MINUTE_MS);
  });
});

describe('live history: state changes', () => {
  it('appends the new state instead of refetching', async () => {
    const { store, provider } = liveStore(DAY_ROWS);
    await store.loadHistory(ID);
    const before = store.getHistory(ID, 24);

    vi.setSystemTime(T0 + 20_000);
    store.syncFromLive({ [ID]: entity(ID, '90', T0 + 20_000) });

    const after = store.getHistory(ID, 24);
    expect(after).not.toBe(before);
    expect(after).toHaveLength(24);
    // Finished buckets are untouched; the bucket in progress shows the new
    // reading straight away.
    expect(after.slice(0, 23)).toEqual(before.slice(0, 23));
    expect(after[23]).toBe(90);
    expect(provider).toHaveBeenCalledTimes(1);
    await store.loadHistory(ID);
    expect(provider).toHaveBeenCalledTimes(1);
  });

  it('tells history subscribers about the append', async () => {
    const { store } = liveStore(DAY_ROWS);
    const listener = vi.fn();
    const off = store.subscribeHistory(ID, listener);
    await store.loadHistory(ID);
    listener.mockClear();
    store.syncFromLive({ [ID]: entity(ID, '21', T0 + 1_000) });
    expect(listener).toHaveBeenCalledTimes(1);
    off();
  });

  it('does not record attribute-only updates', async () => {
    const { store } = liveStore(DAY_ROWS);
    const listener = vi.fn();
    const off = store.subscribeHistory(ID, listener);
    await store.loadHistory(ID);
    listener.mockClear();
    const values = store.getHistory(ID, 24);
    store.syncFromLive({ [ID]: { ...entity(ID, '20', T0 - 6 * HOUR_MS), attributes: { battery: 80 } } });
    expect(listener).not.toHaveBeenCalled();
    expect(store.getHistory(ID, 24)).toBe(values);
    off();
  });

  it('shows a point that arrives while the first fetch is out', async () => {
    const pending = deferred<RawPoint[]>();
    const { store, provider } = liveStore();
    provider.mockReturnValueOnce(pending.promise);
    const load = store.loadHistory(ID);
    // The recorder has not written this change yet, so the fetch misses it.
    store.syncFromLive({ [ID]: entity(ID, '33', T0 + 2_000) });
    pending.resolve(DAY_ROWS);
    await load;
    const segments = store.getStateHistory(ID);
    expect(segments.map((segment) => segment.state)).toEqual(['10', '20', '33']);
    expect(segments[2].start).toBe(T0 + 2_000);
  });

  it('ends on the current state when the recorder has not written it yet', async () => {
    // The recorder commits in batches, and history/period reads the
    // database: a change from the last few seconds is not in the answer.
    // The store already knows it, so the series must not end on 63.
    const { store, provider } = liveStore(
      [
        { t: T0 - DAY_MS, s: '60' },
        { t: T0 - HOUR_MS, s: '63' },
      ],
      ['95', T0 - 2_000],
    );
    await store.loadHistory(ID);
    const values = store.getHistory(ID, 24);
    expect(values).toHaveLength(24);
    expect(values[23]).toBe(95);
    const segments = store.getStateHistory(ID);
    expect(segments.map((segment) => segment.state)).toEqual(['60', '63', '95']);
    expect(segments[2].start).toBe(T0 - 2_000);
    expect(provider).toHaveBeenCalledTimes(1);
  });

  it('ends on the current state when this device clock runs behind', async () => {
    // end_time is the tablet's clock. If HA's clock is ahead, everything
    // HA recorded "after" the tablet's now is cut off the answer.
    const { store } = liveStore([{ t: T0 - DAY_MS, s: '60' }], ['95', T0 + 3 * MINUTE_MS]);
    await store.loadHistory(ID);
    const segments = store.getStateHistory(ID);
    expect(segments[segments.length - 1]).toMatchObject({ state: '95', start: T0 + 3 * MINUTE_MS });
    const values = store.getHistory(ID, 24);
    expect(values[values.length - 1]).toBe(95);
  });

  it('adds nothing when the rows already end on the current state', async () => {
    const { store } = liveStore(DAY_ROWS);
    await store.loadHistory(ID);
    expect(store.getStateHistory(ID).map((segment) => segment.state)).toEqual(['10', '20']);
  });

  it('includes a point stamped ahead of this device clock', async () => {
    const { store } = liveStore(DAY_ROWS);
    await store.loadHistory(ID);
    // HA's clock runs five minutes ahead of the tablet's.
    store.syncFromLive({ [ID]: entity(ID, '44', T0 + 5 * MINUTE_MS) });
    const segments = store.getStateHistory(ID);
    expect(segments[segments.length - 1].state).toBe('44');
  });

  it('returns state timelines for non-numeric entities', async () => {
    const door = 'binary_sensor.barn_door';
    const store = new HassStore();
    const provider = vi.fn(async () => [
      { t: T0 - DAY_MS, s: 'off' },
      { t: T0 - 5 * HOUR_MS, s: 'on' },
      { t: T0 - 4 * HOUR_MS, s: 'off' },
      { t: T0 - HOUR_MS, s: 'on' },
    ]);
    store.setLiveHistoryProvider(provider);
    store.syncFromLive({ [door]: entity(door, 'on', T0 - HOUR_MS) });
    await store.loadHistory(door);

    const segments = store.getStateHistory(door);
    const end = segments[segments.length - 1].end;
    expect(segments).toEqual([
      { state: 'off', start: end - DAY_MS, end: T0 - 5 * HOUR_MS },
      { state: 'on', start: T0 - 5 * HOUR_MS, end: T0 - 4 * HOUR_MS },
      { state: 'off', start: T0 - 4 * HOUR_MS, end: T0 - HOUR_MS },
      { state: 'on', start: T0 - HOUR_MS, end },
    ]);
    // The window closes at the snapshot clock: the next whole minute.
    expect(end).toBe(NOON + MINUTE_MS);
    expect(segments.filter((segment) => segment.state === 'on')).toHaveLength(2);
    // The old provider dropped these rows; the numeric read is just empty.
    expect(store.getHistory(door, 24)).toEqual([]);

    store.syncFromLive({ [door]: entity(door, 'off', T0 + 10_000) });
    const next = store.getStateHistory(door);
    expect(next[next.length - 1]).toMatchObject({ state: 'off', start: T0 + 10_000 });
    expect(provider).toHaveBeenCalledTimes(1);
  });
});

describe('live history: summary', () => {
  it("keeps yesterday's extreme out of today", async () => {
    // 07:00:30 in the test zone (America/Detroit). 5 was yesterday evening:
    // inside the last 24 hours, outside today.
    const { store } = liveStore(
      [
        { t: T0 - DAY_MS, s: '10' },
        { t: T0 - 12 * HOUR_MS, s: '5' },
        { t: T0 - 11 * HOUR_MS, s: '10' },
        { t: T0 - 2 * HOUR_MS, s: '20' },
      ],
      ['20', T0 - 2 * HOUR_MS],
    );
    await store.loadHistory(ID);
    expect(store.getHistorySummary(ID, DAY_MS)).toMatchObject({ lo: 5, hi: 20, first: 10 });
    expect(store.getHistorySummary(ID, 'today')).toMatchObject({ lo: 10, hi: 20, first: 10 });
  });

  it('notices that a sensor which never moves has been known for longer', async () => {
    const { store } = liveStore([{ t: T0 - HOUR_MS, s: '80' }], ['80', T0 - HOUR_MS]);
    await store.loadHistory(ID);
    const early = store.getHistorySummary(ID, DAY_MS)!;
    expect(Math.round(early.knownMs / HOUR_MS)).toBe(1);
    // The same numbers a minute later are the same object, or every pane on it
    // would render once a minute.
    vi.setSystemTime(T0 + 2 * MINUTE_MS);
    expect(store.getHistorySummary(ID, DAY_MS)).toBe(early);
    vi.setSystemTime(T0 + 22 * HOUR_MS);
    const late = store.getHistorySummary(ID, DAY_MS)!;
    expect(late.to - late.from).toBeGreaterThanOrEqual(22 * HOUR_MS);
    expect(late.knownMs).toBeGreaterThanOrEqual(22 * HOUR_MS);
  });

  it('keeps the same summary for an idle sensor with a full day behind it', async () => {
    const { store } = liveStore([{ t: T0 - 3 * DAY_MS, s: '20' }], ['20', T0 - 3 * DAY_MS]);
    await store.loadHistory(ID);
    const first = store.getHistorySummary(ID, DAY_MS);
    vi.setSystemTime(T0 + 7 * MINUTE_MS);
    expect(store.getHistorySummary(ID, DAY_MS)).toBe(first);
  });
});

describe('live history: refresh', () => {
  it('tops up after the TTL with a short catch-up request', async () => {
    const { store, provider } = liveStore(DAY_ROWS);
    const off = store.subscribeHistory(ID, () => {});
    await store.loadHistory(ID);
    expect(provider).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(HISTORY_TTL_MS - HISTORY_TICK_MS);
    expect(provider).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(HISTORY_TICK_MS);
    expect(provider).toHaveBeenCalledTimes(2);
    // Only the stretch since the last sync (plus a minute of overlap), not
    // another full day.
    expect(provider).toHaveBeenLastCalledWith(ID, T0 - MINUTE_MS, T0 + HISTORY_TTL_MS);
    off();
  });

  it('merges what a top-up finds without losing the cached series', async () => {
    let call = 0;
    const { store } = liveStore(() => {
      call += 1;
      if (call === 1) return DAY_ROWS;
      // A change the state stream never delivered.
      return [
        { t: T0 - MINUTE_MS, s: '20' },
        { t: T0 + 3 * MINUTE_MS, s: '55' },
      ];
    });
    const off = store.subscribeHistory(ID, () => {});
    await store.loadHistory(ID);
    await vi.advanceTimersByTimeAsync(HISTORY_TTL_MS);
    const segments = store.getStateHistory(ID);
    expect(segments.map((segment) => segment.state)).toEqual(['10', '20', '55']);
    expect(segments[2].start).toBe(T0 + 3 * MINUTE_MS);
    off();
  });

  it('notifies subscribers every minute so idle windows keep sliding', async () => {
    const { store } = liveStore(DAY_ROWS);
    const listener = vi.fn();
    const off = store.subscribeHistory(ID, listener);
    await store.loadHistory(ID);
    listener.mockClear();
    await vi.advanceTimersByTimeAsync(3 * HISTORY_TICK_MS);
    expect(listener).toHaveBeenCalledTimes(3);
    off();
  });

  it('runs one timer while subscribed and none after', async () => {
    const { store } = liveStore(DAY_ROWS);
    expect(vi.getTimerCount()).toBe(0);
    const offA = store.subscribeHistory(ID, () => {});
    const offB = store.subscribeHistory('sensor.other', () => {});
    expect(vi.getTimerCount()).toBe(1);
    offA();
    expect(vi.getTimerCount()).toBe(1);
    offB();
    expect(vi.getTimerCount()).toBe(0);
    // Unsubscribing twice is harmless.
    offB();
    await store.loadHistory(ID);
  });

  it('drops points that age out of the window', async () => {
    const { store } = liveStore(
      (_id, from) => [
        { t: from, s: '1' },
        { t: T0 - 23 * HOUR_MS, s: '2' },
        { t: T0 - 22 * HOUR_MS, s: '3' },
      ],
      ['3', T0 - 22 * HOUR_MS],
    );
    // A mounted tile: a series nobody shows is let go long before 90 minutes.
    const off = store.subscribeHistory(ID, () => {});
    await store.loadHistory(ID);
    const states = (windowMs: number) => store.getStateHistory(ID, windowMs).map((segment) => segment.state);
    expect(states(DAY_MS)).toEqual(['1', '2', '3']);
    // 90 minutes on, a new state arrives. "1" ended before the 24h window
    // opened, so it is dropped; "2" stays as the state the window opens with.
    vi.setSystemTime(T0 + 90 * MINUTE_MS);
    store.syncFromLive({ [ID]: entity(ID, '4', T0 + 90 * MINUTE_MS) });
    expect(states(DAY_MS)).toEqual(['2', '3', '4']);
    // Looking further back shows it is really gone, not just out of view.
    expect(states(7 * DAY_MS)).toEqual(['2', '3', '4']);
    off();
  });

  it('lets go of a series once nobody has shown it for a while', async () => {
    const { store, provider } = liveStore(DAY_ROWS);
    const off = store.subscribeHistory(ID, () => {});
    await store.loadHistory(ID);
    off();

    // Still there for a quick remount (a tab switch and back), and still
    // kept up to date.
    vi.setSystemTime(T0 + MINUTE_MS);
    store.syncFromLive({ [ID]: entity(ID, '21', T0 + MINUTE_MS) });
    const values = store.getHistory(ID, 24);
    expect(values).toHaveLength(24);
    expect(values[23]).toBe(21);

    // Past the idle limit, the next change drops the series instead of
    // growing it for a tile that is not there.
    const later = T0 + HISTORY_IDLE_MS + 5_000;
    vi.setSystemTime(later);
    store.syncFromLive({ [ID]: entity(ID, '22', later) });
    expect(store.getHistory(ID, 24)).toEqual([]);
    expect(store.getStateHistory(ID)).toEqual([]);
    expect(provider).toHaveBeenCalledTimes(1);

    // The next tile to mount starts over with one full fetch.
    const again = store.subscribeHistory(ID, () => {});
    await store.loadHistory(ID);
    expect(provider).toHaveBeenCalledTimes(2);
    expect(provider).toHaveBeenLastCalledWith(ID, later - DAY_MS, later);
    again();
  });

  it('keeps a series for as long as a tile shows it', async () => {
    const { store, provider } = liveStore(DAY_ROWS);
    const off = store.subscribeHistory(ID, () => {});
    await store.loadHistory(ID);
    const later = T0 + 3 * HISTORY_IDLE_MS;
    vi.setSystemTime(later);
    store.syncFromLive({ [ID]: entity(ID, '22', later) });
    const segments = store.getStateHistory(ID);
    expect(segments.map((segment) => segment.state)).toEqual(['10', '20', '22']);
    expect(provider).toHaveBeenCalledTimes(1);
    off();
  });

  it('keeps the longer window only while a tile wants it', async () => {
    const { store, provider } = liveStore((_id, from) => [{ t: from, s: '1' }]);
    const off = store.subscribeHistory(ID, () => {}, 7 * DAY_MS);
    await store.loadHistory(ID, 7 * DAY_MS);
    expect(provider).toHaveBeenCalledTimes(1);
    off();
    // The week view closed. The next change trims back to a day, so asking
    // for a week again has to fetch it again.
    vi.setSystemTime(T0 + MINUTE_MS);
    store.syncFromLive({ [ID]: entity(ID, '2', T0 + MINUTE_MS) });
    await store.loadHistory(ID);
    expect(provider).toHaveBeenCalledTimes(1);
    await store.loadHistory(ID, 7 * DAY_MS);
    expect(provider).toHaveBeenCalledTimes(2);
  });
});

describe('live history: resets', () => {
  it('reloads mounted tiles when the live provider is installed', async () => {
    const store = new HassStore();
    store.syncFromLive({ [ID]: entity(ID, '20', T0 - 6 * HOUR_MS) });
    const listener = vi.fn();
    const off = store.subscribeHistory(ID, listener);
    const provider = vi.fn(async () => DAY_ROWS);
    store.setLiveHistoryProvider(provider);
    expect(provider).toHaveBeenCalledTimes(1);
    await store.loadHistory(ID);
    expect(listener).toHaveBeenCalled();
    expect(store.getHistory(ID, 24)).toHaveLength(24);
    off();
  });

  it('throws away an answer that belongs to a reset series', async () => {
    const stale = deferred<RawPoint[]>();
    const { store, provider } = liveStore();
    provider.mockReturnValueOnce(stale.promise);
    const load = store.loadHistory(ID);
    store.setLiveHistoryProvider(async () => []);
    stale.resolve(DAY_ROWS);
    await load;
    expect(store.getHistory(ID, 24)).toEqual([]);
  });

  it('replaces generated history when a demo entity turns live', async () => {
    const store = new HassStore({ [ID]: entity(ID, '50', T0 - HOUR_MS) });
    store.setHistoryProvider(createDemoHistory((id) => store.getEntity(id)));
    const provider = vi.fn(async () => DAY_ROWS);
    store.setLiveHistoryProvider(provider);

    const off = store.subscribeHistory(ID, () => {});
    expect(store.getHistory(ID, 24)).toHaveLength(24);
    expect(provider).not.toHaveBeenCalled();

    // HA starts reporting this id: the made-up series goes, the real one
    // is fetched for the tile that is already mounted.
    store.syncFromLive({ [ID]: entity(ID, '20', T0 - 6 * HOUR_MS) });
    expect(provider).toHaveBeenCalledTimes(1);
    // Until the fetch lands, all we know is the state HA just reported.
    expect(new Set(store.getHistory(ID, 24))).toEqual(new Set([20]));
    await store.loadHistory(ID);
    const values = store.getHistory(ID, 24);
    expect(values).toHaveLength(24);
    expect(values[0]).toBe(10);
    expect(values[23]).toBe(20);
    off();
  });
});

describe('demo history through the store', () => {
  function demoStore() {
    const store = new HassStore({
      [ID]: entity(ID, '50', T0 - 10 * MINUTE_MS),
      'binary_sensor.barn_door': entity('binary_sensor.barn_door', 'on', T0 - 30 * MINUTE_MS),
      'climate.house': entity('climate.house', 'heat', T0 - 2 * HOUR_MS),
    });
    store.setHistoryProvider(createDemoHistory((id) => store.getEntity(id)));
    return store;
  }

  it('is there on the first read, with no load', () => {
    const store = demoStore();
    const values = store.getHistory(ID, 30);
    expect(values).toHaveLength(30);
    expect(values.every((value) => Number.isFinite(value))).toBe(true);
  });

  it('is the same array on every read', () => {
    const store = demoStore();
    const values = store.getHistory(ID, 30);
    expect(store.getHistory(ID, 30)).toBe(values);
    vi.setSystemTime(T0 + 30_000);
    expect(store.getHistory(ID, 30)).toBe(values);
  });

  it('is the same picture in a fresh store', () => {
    expect(demoStore().getHistory(ID, 30)).toEqual(demoStore().getHistory(ID, 30));
  });

  it('ends on the current value', () => {
    for (const buckets of [14, 24, 30, 60]) {
      const values = demoStore().getHistory(ID, buckets);
      expect(values[values.length - 1]).toBe(50);
    }
  });

  it('answers a longer window without changing the day already shown', () => {
    const store = demoStore();
    const day = [...store.getHistory(ID, 24)];
    expect(store.getHistory(ID, 7 * 24, 7 * DAY_MS)).toHaveLength(7 * 24);
    expect(store.getHistory(ID, 24)).toEqual(day);
  });

  it('appends a state change and keeps the generated past', () => {
    const store = demoStore();
    const before = [...store.getHistory(ID, 24)];
    const listener = vi.fn();
    const off = store.subscribeHistory(ID, listener);
    vi.setSystemTime(T0 + 20_000);
    store.setEntity(ID, { state: '80' });
    expect(listener).toHaveBeenCalledTimes(1);
    const after = store.getHistory(ID, 24);
    expect(after.slice(0, 23)).toEqual(before.slice(0, 23));
    expect(after[23]).toBe(80);
    off();
  });

  it('still ends on the current value after the cache is reset', () => {
    const store = demoStore();
    const last = (values: number[]) => values[values.length - 1];
    expect(last(store.getHistory(ID, 24))).toBe(50);
    vi.setSystemTime(T0 + 20_000);
    store.setEntity(ID, { state: '95' });
    expect(last(store.getHistory(ID, 24))).toBe(95);
    // Installing a provider throws every cached series away. The generator
    // still remembers the series it built when the entity read 50.
    store.setLiveHistoryProvider(async () => []);
    expect(last(store.getHistory(ID, 24))).toBe(95);
    const segments = store.getStateHistory(ID);
    expect(segments[segments.length - 1]).toMatchObject({ state: '95', start: T0 + 20_000 });
  });

  it('keeps the longer window when a mounted tile switches to it', () => {
    const store = demoStore();
    const offDay = store.subscribeHistory(ID, () => {});
    // Two recorded changes that are more than a day old by the time the
    // week view opens.
    vi.setSystemTime(T0 + 20_000);
    store.setEntity(ID, { state: '80' });
    vi.setSystemTime(T0 + 40_000);
    store.setEntity(ID, { state: '70' });

    vi.setSystemTime(T0 + 2 * DAY_MS);
    // The order React uses when a hook's window changes: read with the new
    // window, drop the old subscription, add the new one.
    store.getStateHistory(ID, 7 * DAY_MS);
    offDay();
    const offWeek = store.subscribeHistory(ID, () => {}, 7 * DAY_MS);

    // The next change trims the series to what the mounted tiles want. With
    // a week mounted, the two old changes have to survive it.
    vi.setSystemTime(T0 + 2 * DAY_MS + 1_000);
    store.setEntity(ID, { state: '90' });
    const states = store.getStateHistory(ID, 7 * DAY_MS).map((segment) => segment.state);
    expect(states.slice(-4)).toEqual(['50', '80', '70', '90']);
    offWeek();
  });

  it('does not treat an attribute change as history', () => {
    const store = demoStore();
    const values = store.getHistory(ID, 24);
    store.setEntity(ID, { attributes: { note: 'x' } });
    expect(store.getHistory(ID, 24)).toBe(values);
  });

  it('generates an on/off timeline for binary entities', () => {
    const store = demoStore();
    const segments = store.getStateHistory('binary_sensor.barn_door');
    expect(segments.length).toBeGreaterThan(3);
    expect(new Set(segments.map((segment) => segment.state))).toEqual(new Set(['on', 'off']));
    const last = segments[segments.length - 1];
    expect(last).toMatchObject({ state: 'on', start: T0 - 30 * MINUTE_MS });
    // Covers the whole day with no holes.
    expect(segments[0].start).toBe(last.end - DAY_MS);
    for (let i = 1; i < segments.length; i += 1) expect(segments[i].start).toBe(segments[i - 1].end);
    expect(store.getStateHistory('binary_sensor.barn_door')).toBe(segments);
  });

  it('shows a state with no opposite only from its last change', () => {
    const segments = demoStore().getStateHistory('climate.house');
    expect(segments).toHaveLength(1);
    expect(segments[0]).toMatchObject({ state: 'heat', start: T0 - 2 * HOUR_MS });
  });

  it('records a toggle on the timeline', () => {
    const store = demoStore();
    store.getStateHistory('binary_sensor.barn_door');
    vi.setSystemTime(T0 + 5_000);
    store.setEntity('binary_sensor.barn_door', { state: 'off' });
    const segments = store.getStateHistory('binary_sensor.barn_door');
    expect(segments[segments.length - 1]).toMatchObject({ state: 'off', start: T0 + 5_000 });
    expect(segments[segments.length - 2]).toMatchObject({ state: 'on', end: T0 + 5_000 });
  });

  it('returns nothing for an entity that does not exist, until it does', () => {
    const store = demoStore();
    expect(store.getHistory('sensor.nope', 24)).toEqual([]);
    expect(store.getStateHistory('sensor.nope')).toEqual([]);
    store.setEntity('sensor.nope', { state: '3' });
    expect(store.getHistory('sensor.nope', 24).length).toBeGreaterThan(0);
  });

  it('resolves loadHistory straight away', async () => {
    const store = demoStore();
    await expect(store.loadHistory(ID)).resolves.toBeUndefined();
    expect(store.getHistory(ID, 24)).toHaveLength(24);
  });
});

describe('a meter that reports every second', () => {
  it('is drawn again every few seconds, not at every reading', async () => {
    const rows = Array.from({ length: 6000 }, (_, i) => ({ t: T0 - (6000 - i) * 1000, s: String(i % 7) }));
    const { store } = liveStore(rows, ['6', T0 - 1000]);
    const told = vi.fn();
    const off = store.subscribeHistory(ID, told);
    await vi.advanceTimersByTimeAsync(0);
    told.mockClear();
    const read = () => store.getHistoryPoints(ID, 96, DAY_MS);
    const tick = (n: number, state: string) => {
      vi.setSystemTime(T0 + n * 1000);
      store.syncFromLive({ [ID]: entity(ID, state, T0 + n * 1000) });
    };

    tick(1, '40');
    await vi.advanceTimersByTimeAsync(0);
    expect(told).toHaveBeenCalledTimes(1);
    const first = read();
    expect(first[first.length - 1].v).toBe(40);

    // A pane renders at every reading and asks each time. The same answer, not a
    // new one worked out from 6,000 points.
    tick(2, '50');
    expect(read()).toBe(first);
    tick(3, '60');
    expect(read()).toBe(first);
    expect(told).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(LONG_SERIES_MS);
    expect(told).toHaveBeenCalledTimes(2);
    const later = read();
    expect(later[later.length - 1].v).toBe(60);
    off();
  });
});
