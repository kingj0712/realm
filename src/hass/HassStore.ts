import type {
  HassEntity,
  HassEntityRegistryEntry,
  HassFormatEntityState,
  HassLike,
  HassLocale,
  HassRegistries,
  ServiceTarget,
} from '../types';
import {
  HistoryCache,
  type DaysWanted,
  type DemoHistoryProvider,
  type HistoryPhase,
  type LiveHistoryProvider,
} from './HistoryCache';
import {
  DEFAULT_HISTORY_WINDOW_MS,
  type HistoryDay,
  type HistoryPoint,
  type HistorySummary,
  type HourOfDay,
  type StateSegment,
} from './historySeries';
import { LiveLink } from './live/link';
import { SharedLive } from './live/shared';
import { createStatisticsSource } from './live/statistics';
import { refusalText } from './refusal';
import { uid } from './uid';

type EntityListener = (entity: HassEntity | null) => void;
type ServiceHandler = (
  domain: string,
  service: string,
  serviceData?: Record<string, unknown>,
  target?: ServiceTarget,
) => Promise<void> | void;

// Result event surfaced by every callService() round-trip. Subscribers (e.g.
// the global ToastHost) render UI feedback without each tile needing its own
// toast logic. `source` is whichever handler actually ran; `entityIds` is the
// list resolved from the target (may be empty for broadcast services).
export interface ServiceEvent {
  type: 'success' | 'error' | 'no-handler';
  domain: string;
  service: string;
  entityIds: string[];
  source: 'live' | 'demo' | 'none';
  message?: string;
  error?: unknown;
  // The very object the caller passed as target. A pane that sent a command
  // knows its own answer by it (components/pane/command.ts).
  target?: ServiceTarget;
}
type ServiceListener = (event: ServiceEvent) => void;

// The slow-moving part of HA's `hass` object that formatting needs: the
// user's locale, the entity registry (for display_precision) and HA's own
// state formatter. All optional: the demo store has none of them, and the
// formatters in src/format fall back to the browser's settings.
export interface HassEnv {
  locale?: HassLocale;
  entities?: Record<string, HassEntityRegistryEntry>;
  formatEntityState?: HassFormatEntityState;
}

// One shared object for "nothing known", so the snapshot handed to
// useSyncExternalStore keeps its identity until something really changes.
const EMPTY_ENV: HassEnv = Object.freeze({});

// The locale is six short strings, so it is compared by value. If some HA
// version ever rebuilds the object on each update, panes still only
// re-render when a setting really changed.
function sameLocale(a: HassLocale | undefined, b: HassLocale | undefined): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.language === b.language &&
    a.number_format === b.number_format &&
    a.time_format === b.time_format &&
    a.date_format === b.date_format &&
    a.time_zone === b.time_zone &&
    a.first_weekday === b.first_weekday &&
    a.house_zone === b.house_zone
  );
}

function getTargetEntityIds(target?: ServiceTarget): string[] {
  const entityId = target?.entity_id;
  if (Array.isArray(entityId)) return entityId;
  if (typeof entityId === 'string' && entityId) return [entityId];
  return [];
}

// Somebody picked another unit for this entity. One that is offline may have none for a
// moment, and that is no other one, going or coming back.
function isAnotherUnit(before: HassEntity, now: HassEntity): boolean {
  const [was, is] = [before.attributes.unit_of_measurement, now.attributes?.unit_of_measurement];
  return typeof was === 'string' && typeof is === 'string' && was !== is;
}

// What a device is, as opposed to what it says. Only these are in the house the editor
// reads (src/house), so nothing else has to make it read it again. Not the icon: many
// change it with every state, a battery with its level, and one somebody chose themselves
// is in the registry.
const DESCRIBES = [
  'friendly_name',
  'device_class',
  'state_class',
  'unit_of_measurement',
  'supported_features',
] as const;
const isSilent = (state: string) => state === 'unknown' || state === 'unavailable';
const isDescribedAnew = (before: HassEntity, now: HassEntity): boolean =>
  isSilent(before.state) !== isSilent(now.state) ||
  DESCRIBES.some((key) => before.attributes[key] !== now.attributes?.[key]);

// Per-entity pub/sub keyed by entity_id. Designed to back useSyncExternalStore:
// each subscriber gets called when its entity_id changes, so React re-renders
// only the components whose entity actually moved.
export class HassStore {
  private states: Record<string, HassEntity>;
  private listeners = new Map<string, Set<EntityListener>>();
  private serviceHandler: ServiceHandler | null = null;
  private liveServiceHandler: ServiceHandler | null = null;
  private liveEntityIds = new Set<string>();
  // Home Assistant has sent its states. From here on a sample is a stand-in for a
  // device nobody has, and may not pass for one (see isHiddenSample).
  private live = false;
  // All history state lives in the cache; the store only feeds it state
  // changes and forwards reads. See HistoryCache.ts for the rules.
  private history = new HistoryCache(
    (entityId) => this.isLiveEntity(entityId),
    // What the entity reads right now, and since when. The cache puts it on
    // the end of a freshly loaded series, which can stop a few seconds short
    // of the present (see HistoryCache.withCurrent).
    (entityId) => {
      const entity = this.states[entityId];
      return entity ? { t: Date.parse(entity.last_changed), s: entity.state } : null;
    },
  );
  private serviceListeners = new Set<ServiceListener>();
  // The way to Home Assistant for what is not in a state. Private: a pane gets answers,
  // never the connection.
  private link = new LiveLink();
  // Forecasts, calendars, to-do items. Components use the hooks in live/.
  readonly liveData = new SharedLive(this.link, this);
  private env: HassEnv = EMPTY_ENV;
  private envListeners = new Set<() => void>();
  private registries: HassRegistries = {};
  private houseVersion = 0;
  private houseListeners = new Set<() => void>();

  constructor(initialStates: Record<string, HassEntity> = {}) {
    this.states = { ...initialStates };
    this.history.setStatistics(
      createStatisticsSource(this.link, (entityId) => this.getEntity(entityId)),
      (listener) => this.link.watch(listener),
    );
  }

  getEntity(entityId: string): HassEntity | null {
    return this.states[entityId] ?? null;
  }

  getAllEntities(): Record<string, HassEntity> {
    return this.states;
  }

  isLiveEntity(entityId: string): boolean {
    return this.liveEntityIds.has(entityId);
  }

  getEntitySource(entityId: string): 'live' | 'demo' {
    return this.isLiveEntity(entityId) ? 'live' : 'demo';
  }

  // Is a real Home Assistant connected? Subscribe with subscribeEnv.
  isLive = (): boolean => this.live;

  // Sample data on an install with real devices. A pane that points at one shows
  // that it is a sample, and nothing else: a leak in the demo basement is not an
  // alarm in this house. The Components page, which is made of samples, looks past
  // this (SamplesShown).
  isHiddenSample(entityId: string): boolean {
    return this.live && !this.liveEntityIds.has(entityId) && entityId in this.states;
  }

  // ---- environment (locale, registry, HA's formatter) ---------------------
  // main.tsx calls setEnv on every `hass` update, which is on every state
  // change. HA replaces the registry and the formatter only when they really
  // change, so those two are compared by identity. Subscribers (useHassEnv)
  // are only told when a pane's text could actually come out different.
  setEnv(next: HassEnv): void {
    const prev = this.env;
    if (
      sameLocale(prev.locale, next.locale) &&
      prev.entities === next.entities &&
      prev.formatEntityState === next.formatEntityState
    ) {
      return;
    }
    this.env = {
      locale: next.locale,
      entities: next.entities,
      formatEntityState: next.formatEntityState,
    };
    this.envListeners.forEach((l) => l());
  }

  getEnv(): HassEnv {
    return this.env;
  }

  // For the environment, for isLive, and for which devices there are.
  subscribeEnv = (listener: () => void): (() => void) => {
    this.envListeners.add(listener);
    return () => {
      this.envListeners.delete(listener);
    };
  };

  // ---- the house (floors, areas, devices, and which entities there are) ---
  // Like setEnv: main.tsx calls it on every update of `hass`, and Home Assistant hands
  // over the same four objects until one of them really changed.
  setRegistries({ floors, areas, devices, entities }: HassRegistries): void {
    const prev = this.registries;
    if (
      prev.floors === floors &&
      prev.areas === areas &&
      prev.devices === devices &&
      prev.entities === entities
    ) {
      return;
    }
    this.registries = { floors, areas, devices, entities };
    this.houseChanged();
  }

  getRegistries(): HassRegistries {
    return this.registries;
  }

  // Goes up with every change that src/house has to look at. Counting is all that
  // happens here: outside the editor nobody reads the house.
  getHouseVersion = (): number => this.houseVersion;

  subscribeHouse = (listener: () => void): (() => void) => {
    this.houseListeners.add(listener);
    return () => {
      this.houseListeners.delete(listener);
    };
  };

  private houseChanged(): void {
    this.houseVersion += 1;
    this.houseListeners.forEach((l) => l());
  }

  // Merge `partial` into the entity and notify subscribers.
  // last_changed only advances when `state` actually changes (matches HA semantics).
  setEntity(entityId: string, partial: Partial<HassEntity>): void {
    const prev = this.states[entityId];
    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    const stateChanged = partial.state != null && partial.state !== prev?.state;
    const next: HassEntity = {
      entity_id: entityId,
      state: partial.state ?? prev?.state ?? 'unknown',
      attributes: { ...(prev?.attributes ?? {}), ...(partial.attributes ?? {}) },
      last_changed: stateChanged ? now : (prev?.last_changed ?? now),
      last_updated: now,
      context: prev?.context ?? { id: uid(), user_id: null, parent_id: null },
    };
    this.states[entityId] = next;
    // Append the new point to the cached series (it used to be thrown away
    // and refetched on every change).
    if (stateChanged) this.history.record(entityId, nowMs, next.state);
    this.listeners.get(entityId)?.forEach((l) => l(next));
    if (!prev) this.houseChanged();
  }

  subscribe(entityId: string, listener: EntityListener): () => void {
    let set = this.listeners.get(entityId);
    if (!set) {
      set = new Set();
      this.listeners.set(entityId, set);
    }
    set.add(listener);
    return () => {
      set?.delete(listener);
      if (set && set.size === 0) this.listeners.delete(entityId);
    };
  }

  setServiceHandler(handler: ServiceHandler): void {
    this.serviceHandler = handler;
  }

  setLiveServiceHandler(handler: ServiceHandler): void {
    this.liveServiceHandler = handler;
  }

  subscribeServiceEvents(listener: ServiceListener): () => void {
    this.serviceListeners.add(listener);
    return () => {
      this.serviceListeners.delete(listener);
    };
  }

  private emitServiceEvent(event: ServiceEvent): void {
    this.serviceListeners.forEach((l) => {
      try {
        l(event);
      } catch (e) {
        console.warn('[realm] service listener threw:', e);
      }
    });
  }

  async callService(
    domain: string,
    service: string,
    serviceData?: Record<string, unknown>,
    target?: ServiceTarget,
  ): Promise<void> {
    const targetedIds = getTargetEntityIds(target);
    // A service without a target is about the house, and that is the real one when there
    // is one.
    const shouldUseLive =
      targetedIds.length > 0 ? targetedIds.some((id) => this.isLiveEntity(id)) : this.live;
    const handler = shouldUseLive ? this.liveServiceHandler : this.serviceHandler;
    if (!handler) {
      this.emitServiceEvent({
        type: 'no-handler',
        domain,
        service,
        entityIds: targetedIds,
        source: 'none',
        message: 'No service handler registered',
        target,
      });
      return;
    }
    try {
      await handler(domain, service, serviceData, target);
      this.emitServiceEvent({
        type: 'success',
        domain,
        service,
        entityIds: targetedIds,
        source: shouldUseLive ? 'live' : 'demo',
        target,
      });
    } catch (e) {
      this.emitServiceEvent({
        type: 'error',
        domain,
        service,
        entityIds: targetedIds,
        source: shouldUseLive ? 'live' : 'demo',
        error: e,
        message: refusalText(e),
        target,
      });
      console.warn('[realm] callService failed:', domain, service, e);
    }
  }

  // main.tsx calls this with every new `hass`.
  setLiveLink(hass: HassLike): void {
    this.link.update(hass);
  }

  // ---- history -----------------------------------------------------------
  // Demo entities get generated history (synchronous). Live entities get
  // recorded history from HA (asynchronous). Components never call these
  // directly; they use useHistory / useHistoryPoints / useStateHistory.
  setHistoryProvider(provider: DemoHistoryProvider): void {
    this.history.setDemoProvider(provider);
  }

  setLiveHistoryProvider(provider: LiveHistoryProvider): void {
    this.history.setLiveProvider(provider);
  }

  // The three reads below are cache reads: they never start a fetch, and
  // they hand back the same array until the data or the minute changes.
  // `points` is how many time buckets to cut the window into.

  // Numeric values only, oldest first. Buckets with no data are left out,
  // so the list can be shorter than `points`.
  getHistory(entityId: string, points: number = 24, windowMs: number = DEFAULT_HISTORY_WINDOW_MS): number[] {
    return this.history.values(entityId, points, windowMs);
  }

  // Same series with a timestamp per bucket, for anything drawn against time.
  getHistoryPoints(
    entityId: string,
    points: number = 24,
    windowMs: number = DEFAULT_HISTORY_WINDOW_MS,
  ): readonly HistoryPoint[] {
    return this.history.points(entityId, points, windowMs);
  }

  // Runs of one state (on/off, home/away, zone names), oldest first.
  getStateHistory(entityId: string, windowMs: number = DEFAULT_HISTORY_WINDOW_MS): readonly StateSegment[] {
    return this.history.segments(entityId, windowMs);
  }

  // High, low, average and first reading, see useHistorySummary.
  getHistorySummary(entityId: string, span: number | 'today'): HistorySummary | null {
    return this.history.summary(entityId, span);
  }

  // A figure per day of the house, see useHistoryDays.
  getHistoryDays(entityId: string, wanted: DaysWanted): readonly HistoryDay[] | 'waiting' | 'error' {
    return this.history.days(entityId, wanted);
  }

  // The hours of today beside the usual ones, see useHistoryHours.
  getHistoryHours(entityId: string, wanted: DaysWanted): readonly HourOfDay[] {
    return this.history.hoursOfDay(entityId, wanted);
  }

  // Whether all of a window is in, see useHistoryPhase.
  getHistoryPhase(entityId: string, windowMs: number): HistoryPhase {
    return this.history.phase(entityId, windowMs);
  }

  // Fill the cache for the last `windowMs`. Concurrent callers share one
  // request. Resolves when the cache is current; never rejects.
  loadHistory(entityId: string, windowMs: number = DEFAULT_HISTORY_WINDOW_MS): Promise<void> {
    return this.history.load(entityId, windowMs);
  }

  // Called when a history read for this entity may have changed. Subscribing
  // also starts the load and keeps the series fresh while mounted. `states` for a
  // timeline, which cannot be made from the statistics.
  subscribeHistory(
    entityId: string,
    listener: () => void,
    windowMs: number = DEFAULT_HISTORY_WINDOW_MS,
    states: boolean = false,
  ): () => void {
    return this.history.subscribe(entityId, listener, windowMs, states);
  }

  // Bulk update from a real HA `hass.states` snapshot. Live is authoritative,
  // so attributes are replaced (not merged). Only listeners whose entity actually
  // changed get notified, so unchanged tiles don't re-render.
  syncFromLive(liveStates: Record<string, HassEntity>): void {
    const ids = Object.keys(liveStates);
    // The panel can be up before Home Assistant has sent anything. That is not a
    // house without devices.
    if (ids.length === 0) return;
    let isOtherHouse = !this.live;
    let isDescribed = false;
    for (const id of ids) {
      const live = liveStates[id];
      // An empty text is a state: a text helper somebody has cleared.
      if (live?.state == null) continue;
      const isNew = !this.liveEntityIds.has(id);
      this.liveEntityIds.add(id);
      if (isNew) isOtherHouse = true;
      const prev = this.states[id];
      const stateChanged = live.state !== prev?.state;
      // The same state from a later moment: it was left and came back while this
      // screen slept. A door that says Closed for a day was opened an hour ago.
      const cameBack = !stateChanged && live.last_changed != null && live.last_changed !== prev.last_changed;
      if (
        !isNew &&
        prev &&
        !stateChanged &&
        !cameBack &&
        // Home Assistant hands over the same object for everything that did not change,
        // which is nearly the whole house at every update. The long comparison is for
        // the few that did, and for a reconnect, when all of them are new objects.
        (prev.attributes === live.attributes ||
          JSON.stringify(prev.attributes) === JSON.stringify(live.attributes))
      ) {
        continue;
      }
      if (prev && isDescribedAnew(prev, live)) isDescribed = true;
      const now = new Date().toISOString();
      this.states[id] = {
        entity_id: id,
        state: live.state,
        attributes: live.attributes ?? {},
        last_changed: live.last_changed ?? prev?.last_changed ?? now,
        last_updated: live.last_updated ?? now,
        context: live.context ?? prev?.context ?? { id: uid(), user_id: null, parent_id: null },
      };
      // The first time HA owns this id any generated demo history under it is fiction. And
      // when somebody picks another unit, everything we hold is in the old one. After the
      // line above: what to ask for depends on what the entity is.
      if (isNew || isAnotherUnit(prev, live)) this.history.reset(id);
      // HA's own timestamp, so the point lines up with fetched history.
      if (stateChanged) this.history.record(id, Date.parse(this.states[id].last_changed), live.state);
      else if (cameBack) this.history.missed(id, live.state);
      this.listeners.get(id)?.forEach((l) => l(this.states[id]));
    }
    // Deleted or renamed in Home Assistant. Its last value is nobody's any more.
    for (const id of [...this.liveEntityIds]) {
      if (id in liveStates) continue;
      this.liveEntityIds.delete(id);
      isOtherHouse = true;
      delete this.states[id];
      this.history.reset(id);
      this.listeners.get(id)?.forEach((l) => l(null));
    }
    this.live = true;
    if (isOtherHouse) this.envListeners.forEach((l) => l());
    if (isOtherHouse || isDescribed) this.houseChanged();
  }
}
