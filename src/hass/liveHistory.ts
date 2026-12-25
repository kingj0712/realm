import type { LiveHistoryProvider } from './HistoryCache';
import type { RawPoint } from './historySeries';

// The slice of HA's `hass` object this module needs.
export interface HistoryApiHost {
  callApi?: <T = unknown>(method: string, path: string, parameters?: Record<string, unknown>) => Promise<T>;
}

// Path plus query string for HA's REST history endpoint:
//   GET /api/history/period/<start>?filter_entity_id=<id>&end_time=<end>&minimal_response&no_attributes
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
//  - no_attributes: skips the attribute blobs, which we never read here.
//  - significant_changes_only is left at its default (on). For a sensor that
//    means "rows where the state changed", which is exactly the series we
//    want. To turn it off HA needs the literal "0"; "false" still means on.
export function historyPeriodPath(entityId: string, startMs: number, endMs: number): string {
  const start = new Date(startMs).toISOString();
  const end = new Date(endMs).toISOString();
  return (
    `history/period/${start}` +
    `?filter_entity_id=${encodeURIComponent(entityId)}` +
    `&end_time=${encodeURIComponent(end)}` +
    '&minimal_response&no_attributes'
  );
}

// Turn a history/period response into raw points. HA answers with one list
// per requested entity (we only ever ask for one). The first row is a full
// state object, the rest are { state, last_changed } with ISO timestamps.
// Non-numeric states are kept: on/off and zone timelines need them.
export function parseHistoryRows(result: unknown): RawPoint[] {
  const rows: unknown[] = Array.isArray(result) && Array.isArray(result[0]) ? result[0] : [];
  const points: RawPoint[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const { state, last_changed, last_updated } = row as Record<string, unknown>;
    const stamp = last_changed ?? last_updated;
    const t = typeof stamp === 'string' ? Date.parse(stamp) : NaN;
    if (typeof state !== 'string' || !Number.isFinite(t)) continue;
    points.push({ t, s: state });
  }
  return points;
}

// History provider backed by HA's REST API. `getHass` is called per request
// so a refreshed `hass` object is always the one used. Errors are thrown,
// not swallowed: the cache logs them and retries after a pause, where an
// empty answer would be cached as "this entity has no history".
export function createLiveHistoryProvider(getHass: () => HistoryApiHost | null): LiveHistoryProvider {
  return async (entityId, startMs, endMs) => {
    const hass = getHass();
    if (!hass?.callApi) throw new Error('hass.callApi is not available');
    return parseHistoryRows(await hass.callApi('GET', historyPeriodPath(entityId, startMs, endMs)));
  };
}
