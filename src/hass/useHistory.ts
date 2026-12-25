import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { useHass } from './HassProvider';
import type { HassStore } from './HassStore';
import { daysWindow, type HistoryPhase } from './HistoryCache';
import type { LiveView } from './live/shared';
import {
  DEFAULT_HISTORY_WINDOW_MS,
  type HistoryDay,
  type HistoryPoint,
  type HistorySummary,
  type HourOfDay,
  type MeterKind,
  type StateSegment,
} from './historySeries';

// All these hooks work the same way: subscribe to the store's history cache
// for one entity and read a snapshot from it. Subscribing is what starts the
// load and keeps the series fresh, so there is no effect and no local state
// here. Several tiles on one sensor share one cached series and one fetch,
// and a state change appends a point instead of refetching.
//
// The subscribe callback must keep its identity between renders (hence
// useCallback): React resubscribes whenever it changes, and a resubscribe on
// every render would keep restarting the store's refresh timer.
//
// A window of more than three days is read from Home Assistant's statistics where the
// entity has them, which go back for good. `states` is for the timelines: those need
// every state, and get what the recorder still has.
function useHistorySubscription(store: HassStore, entityId: string, windowMs: number, states = false) {
  return useCallback(
    (onChange: () => void) => store.subscribeHistory(entityId, onChange, windowMs, states),
    [store, entityId, windowMs, states],
  );
}

// Numeric history as plain values, oldest first: the last `windowMs` (24h
// unless told otherwise) cut into `points` time buckets, each the average of
// what the sensor read during it. The last value is the current reading (its
// bucket is still filling). Buckets with no data are skipped, so the result
// can be shorter than `points` (and is empty while a live entity's first
// load is still out).
//
// Known limit: plain values carry no timestamps. Placed by array index they
// close every gap up: a sensor with two hours of recorded history draws those
// two hours stretched across the full width, and a night spent unavailable joins
// the evening to the morning with no break. So no pane draws from this any more.
// Anything on a time axis uses useHistoryPoints and positions by `t`.
export function useHistory(
  entityId: string,
  points: number = 24,
  windowMs: number = DEFAULT_HISTORY_WINDOW_MS,
): number[] {
  const store = useHass();
  return useSyncExternalStore(useHistorySubscription(store, entityId, windowMs), () =>
    store.getHistory(entityId, points, windowMs),
  );
}

// Same series with timestamps: `t` is the start of each bucket (epoch ms).
// Use this for anything drawn against a time axis.
export function useHistoryPoints(
  entityId: string,
  points: number = 24,
  windowMs: number = DEFAULT_HISTORY_WINDOW_MS,
): readonly HistoryPoint[] {
  const store = useHass();
  return useSyncExternalStore(useHistorySubscription(store, entityId, windowMs), () =>
    store.getHistoryPoints(entityId, points, windowMs),
  );
}

// Is that window in, on its way, or refused? The points of a long one are empty in the last
// two, and that is not the same as a sensor without a past. A pane asks when something in it
// stands elsewhere, or says something else, once there is a history.
export function useHistoryPhase(entityId: string, windowMs: number): HistoryPhase {
  const store = useHass();
  return useSyncExternalStore(useHistorySubscription(store, entityId, windowMs), () =>
    store.getHistoryPhase(entityId, windowMs),
  );
}

// State timeline for on/off, person and zone entities: runs of one state,
// oldest first, covering the last `windowMs`. The last segment is the
// current state and ends at the window's end, so a timeline draws
// [last.end - windowMs, last.end]. Counting segments with state "on" gives
// "open 4 times in the last 24 hours". Not "today": the window is a rolling
// one and does not start at local midnight. (A run that was already going
// when the window opened is one of the four.)
export function useStateHistory(
  entityId: string,
  windowMs: number = DEFAULT_HISTORY_WINDOW_MS,
): readonly StateSegment[] {
  const store = useHass();
  return useSyncExternalStore(useHistorySubscription(store, entityId, windowMs, true), () =>
    store.getStateHistory(entityId, windowMs),
  );
}

// Subscribe and snapshot for a list of ids. Outside the hook so the last answer is
// plain closure state: the array keeps its identity until one of the inner ones
// changes (as createListSource does in useEntity.ts).
function createHistoriesSource(store: HassStore, ids: readonly string[], windowMs: number) {
  let last: (readonly StateSegment[])[] = [];
  return {
    subscribe: (onChange: () => void) => {
      const offs = ids.map((id) => store.subscribeHistory(id, onChange, windowMs, true));
      return () => offs.forEach((off) => off());
    },
    read: () => {
      const next = ids.map((id) => store.getStateHistory(id, windowMs));
      if (next.length !== last.length || next.some((s, i) => s !== last[i])) last = next;
      return last;
    },
  };
}

// The same for a list of entities, in one hook call: a pane that lists doors
// cannot call a hook per door. One array per id, in order.
export function useStateHistories(
  entityIds: readonly string[],
  windowMs: number = DEFAULT_HISTORY_WINDOW_MS,
): readonly (readonly StateSegment[])[] {
  const store = useHass();
  const key = entityIds.join(',');
  const source = useMemo(
    () => createHistoriesSource(store, key ? key.split(',') : [], windowMs),
    [store, key, windowMs],
  );
  return useSyncExternalStore(source.subscribe, source.read);
}

// The true high and low of a numeric entity, its average and its first
// reading, over the last `span` ms or over 'today' (since local midnight).
// Null until there is a numeric reading in that stretch.
// Look at `knownMs` before printing any of it: on a sensor added an hour ago "H
// 61 L 60" is true and says nothing (components/pane/dayStats.ts does this).
export function useHistorySummary(
  entityId: string,
  span: number | 'today' = DEFAULT_HISTORY_WINDOW_MS,
): HistorySummary | null {
  const store = useHass();
  const windowMs = span === 'today' ? DEFAULT_HISTORY_WINDOW_MS : span;
  return useSyncExternalStore(useHistorySubscription(store, entityId, windowMs), () =>
    store.getHistorySummary(entityId, span),
  );
}

// A figure per day for the last `count` days, today last: what a meter counted that day,
// the average of anything else, null for a day that is hardly known. `zone` is whose days
// they are (houseZone in format/zone.ts).
//
// Nothing recorded is an empty list, and that is an answer. While it is on its way, or was
// refused, there is no list.
export function useHistoryDays(
  entityId: string,
  count: number,
  meter: MeterKind | null,
  zone: string | undefined,
): LiveView<readonly HistoryDay[]> {
  const store = useHass();
  const found = useSyncExternalStore(useHistorySubscription(store, entityId, daysWindow(count)), () =>
    store.getHistoryDays(entityId, { count, meter, zone }),
  );
  return typeof found === 'string' ? { phase: found, data: null } : { phase: 'ready', data: found };
}

// What a meter counted in each hour of today, beside what it counts in that hour on the
// other days. For the window of a pane with days, whose hours these are. Empty until they
// are there.
export function useHistoryHours(
  entityId: string,
  count: number,
  meter: MeterKind | null,
  zone: string | undefined,
): readonly HourOfDay[] {
  const store = useHass();
  return useSyncExternalStore(useHistorySubscription(store, entityId, daysWindow(count)), () =>
    store.getHistoryHours(entityId, { count, meter, zone }),
  );
}
