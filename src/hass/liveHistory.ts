import type { HassEntity } from '../types';
import { RECORDER_KEEPS_MS, type LiveHistoryProvider } from './HistoryCache';
import { MINUTE_MS, type RawPoint } from './historySeries';
import { batched } from './live/batched';
import { sameUnit } from './live/statistics';

// The slice of HA's `hass` object this module needs.
export interface HistoryApiHost {
  states?: Record<string, HassEntity>;
  callApi?: <T = unknown>(method: string, path: string, parameters?: Record<string, unknown>) => Promise<T>;
}

// Path plus query string for HA's REST history endpoint:
//   GET /api/history/period/<start>?filter_entity_id=<id>,<id>&end_time=<end>&minimal_response
//
// Everything goes in the query string, on purpose. hass.callApi() sends its
// third argument as a JSON request BODY, and the browser refuses a body on a
// GET ("Request with GET/HEAD method cannot have body"). The old code passed
// the filters that way, so every live history fetch threw before it left the
// browser and live charts were always empty.
//
// What each parameter does on the HA side (components/history/__init__.py):
//  - filter_entity_id: required, HA answers 400 without it.
//  - end_time: without it HA returns start + 1 day, which is only right for a
//    24h window.
//  - minimal_response: rows after the first carry just state + last_changed.
//  - no_attributes: skips the attribute blobs. Without it and with minimal_response
//    the first row has them, and that costs nothing extra (measured). Except for the
//    domains whose rows always come in full (climate, humidifier): there it is a lot.
//  - significant_changes_only is left at its default (on). For a sensor that
//    means "rows where the state changed", which is exactly the series we
//    want. To turn it off HA needs the literal "0"; "false" still means on.
export function historyPeriodPath(
  entityIds: readonly string[],
  startMs: number,
  endMs: number,
  attributes: 'none' | 'first row' | 'every row' = 'none',
): string {
  const start = new Date(startMs).toISOString();
  const end = new Date(endMs).toISOString();
  return (
    `history/period/${start}` +
    `?filter_entity_id=${entityIds.map(encodeURIComponent).join(',')}` +
    `&end_time=${encodeURIComponent(end)}` +
    { none: '&minimal_response&no_attributes', 'first row': '&minimal_response', 'every row': '' }[attributes]
  );
}

// Turn the rows of one entity into raw points. The first row is a full state object, the
// rest are { state, last_changed } with ISO timestamps. Non-numeric states are kept:
// on/off and zone timelines need them.
//
// With a `unit`, rows that say they are in another one are left out.
export function parseHistoryRows(rows: unknown, unit?: string): RawPoint[] {
  const points: RawPoint[] = [];
  for (const row of Array.isArray(rows) ? (rows as unknown[]) : []) {
    if (!row || typeof row !== 'object') continue;
    if (unit !== undefined && isInAnotherUnit(row, unit)) continue;
    const { state, last_changed, last_updated } = row as Record<string, unknown>;
    const stamp = last_changed ?? last_updated;
    const t = typeof stamp === 'string' ? Date.parse(stamp) : NaN;
    if (typeof state !== 'string' || !Number.isFinite(t)) continue;
    points.push({ t, s: state });
  }
  return points;
}

// HA answers with one list per entity, in the order they were asked for, and without the
// ones it has nothing of. So whose it is has to come from the first row.
function rowsById(answer: unknown): Map<unknown, unknown[]> {
  const lists = Array.isArray(answer) ? answer.filter(Array.isArray) : [];
  return new Map(lists.map((rows) => [rows[0]?.entity_id, rows]));
}

const isInAnotherUnit = (row: unknown, unit: string): boolean => {
  const its = (row as Partial<HassEntity> | null | undefined)?.attributes?.unit_of_measurement;
  return typeof its === 'string' && !sameUnit(its, unit);
};

// History provider backed by HA's REST API. `getHass` is called per request
// so a refreshed `hass` object is always the one used. Errors are thrown,
// not swallowed: the cache logs them and retries after a pause, where an
// empty answer would be cached as "this entity has no history".
//
// Somebody can pick another unit for an entity, and the recorder keeps what it had: a day
// of 15 and then 60 is a chart of a fire, and it is °C and then °F. The first row says
// whether that is so. Then it is asked for again with a unit in every row, and the part
// before the change is left out (the statistics have it, converted).
export function createLiveHistoryProvider(getHass: () => HistoryApiHost | null): LiveHistoryProvider {
  const unitOf = (entityId: string): string | undefined => {
    const unit = getHass()?.states?.[entityId]?.attributes?.unit_of_measurement;
    return typeof unit === 'string' ? unit : undefined;
  };
  const get = (...request: Parameters<typeof historyPeriodPath>): Promise<unknown> => {
    const hass = getHass();
    if (!hass?.callApi) throw new Error('hass.callApi is not available');
    return hass.callApi('GET', historyPeriodPath(...request));
  };

  // The same window, give or take what the clock did while they were asking. Two weeks and
  // a month are the same one too: the recorder has ten days.
  const windowOf = (startMs: number) =>
    Date.now() - startMs >= RECORDER_KEEPS_MS ? 'all' : Math.floor(startMs / MINUTE_MS);

  const ask = batched<{ entityId: string; startMs: number; endMs: number }, RawPoint[]>(
    // Entities without a unit apart: a thermostat is one, see no_attributes above.
    ({ entityId, startMs }) => `${unitOf(entityId) !== undefined} ${windowOf(startMs)}`,
    async (questions) => {
      const ids = [...new Set(questions.map((q) => q.entityId))];
      const start = Math.min(...questions.map((q) => q.startMs));
      const end = Math.max(...questions.map((q) => q.endMs));
      const hasUnits = unitOf(ids[0]) !== undefined;
      const rows = rowsById(await get(ids, start, end, hasUnits ? 'first row' : 'none'));
      const read = async (entityId: string): Promise<RawPoint[]> => {
        const unit = unitOf(entityId);
        const own = rows.get(entityId);
        if (unit === undefined || !isInAnotherUnit(own?.[0], unit)) return parseHistoryRows(own);
        const inFull = rowsById(await get([entityId], start, end, 'every row'));
        return parseHistoryRows(inFull.get(entityId), unit);
      };
      // Each by itself: thirty panes had no history when the second question about one
      // sensor timed out.
      return questions.map((q) => read(q.entityId));
    },
    // Everything is in the address, and proxies stop at 8 KB of it.
    60,
  );
  return (entityId, startMs, endMs) => ask({ entityId, startMs, endMs });
}
