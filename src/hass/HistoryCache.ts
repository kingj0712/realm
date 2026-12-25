import {
  DEFAULT_HISTORY_WINDOW_MS,
  HOUR_MS,
  MINUTE_MS,
  insertPoint,
  mergeSeries,
  parseNumericState,
  resample,
  startOfLocalDay,
  summarize,
  toSegments,
  trimSeries,
  type HistoryPoint,
  type HistorySummary,
  type RawPoint,
  type StateSegment,
} from './historySeries';

// Generated history for demo entities. Synchronous and repeatable, so a
// render can read it without waiting and without the picture changing.
export type DemoHistoryProvider = (entityId: string, startMs: number, endMs: number) => RawPoint[];

// Recorded history for live entities. Always asynchronous. Only load() and
// the refresh tick call it, never a read.
export type LiveHistoryProvider = (entityId: string, startMs: number, endMs: number) => Promise<RawPoint[]>;

// Snapshots only move forward once a minute (plus whenever data changes), so
// a render always gets the same array back until there is something new.
export const HISTORY_TICK_MS = MINUTE_MS;
// Live series are topped up from HA this often, to pick up anything the
// state stream missed (a dropped websocket, a sleeping tablet).
export const HISTORY_TTL_MS = 10 * MINUTE_MS;
// After a failed fetch, leave HA alone for this long before trying again.
// The wait doubles with every failure in a row, up to HISTORY_TTL_MS (see
// retryDelay): an endpoint that is gone for good (history not loaded, a 404,
// an auth problem) is then asked once per top-up interval, not once a minute
// per entity for as long as the page is open.
export const HISTORY_RETRY_MS = MINUTE_MS;
// Retries are started by the minute tick, and timers never fire exactly on
// time. Without some slack, a tick that comes a few ms early sees "59.99 s
// since the last try" and the retry slips a whole minute.
const RETRY_SLACK_MS = 5_000;
// A series no tile is showing is kept this long, so a tab switch and back
// costs nothing. After that its next state change drops it (see record()).
// Before this, opening one detail view left that sensor's whole day in
// memory, growing with every change, until the page was reloaded.
export const HISTORY_IDLE_MS = 10 * MINUTE_MS;
// A top-up starts a little before the last sync because the recorder writes
// in batches, so the newest rows may not have been on disk last time.
const CATCH_UP_OVERLAP_MS = MINUTE_MS;
// A meter that reports every second has 86,000 readings a day, and cutting that into a
// trend takes a good part of a frame. Such a series is shown again this often at
// most. The number on the pane is the entity's own and does not wait for it.
const LONG_SERIES = 5_000;
export const LONG_SERIES_MS = 5_000;
// Guard against a typo in a tile's `points` prop allocating millions of buckets.
const MAX_BUCKETS = 2000;
// Snapshots kept per entity before the leftovers are cleared out. Each
// (window, point count) pair is one; a tile whose point count is being
// dragged in the Inspector would otherwise leave one behind per value it
// passed through. A soft cap: snapshots still in use are never dropped, so
// more than this many panes on one sensor simply keep more (see read()).
const MAX_SNAPSHOTS_PER_ENTITY = 16;

// One cached series plus the bookkeeping that decides when to fetch.
interface SeriesEntry {
  points: readonly RawPoint[];
  // Bumped on every change. Unique across the whole cache, so a snapshot
  // made from an entry that was later reset can never look current.
  version: number;
  // A long series that has news for its panes, and when they last had any.
  held: ReturnType<typeof setTimeout> | null;
  shownAt: number;
  // How far back we keep points: the largest window anyone asked for.
  windowMs: number;
  // We know the entity's state from this time on. Infinity until the first
  // load lands (appended points alone do not make a window).
  coveredFrom: number;
  // When the last successful fetch was started (live only).
  syncedAt: number;
  // When the last failed fetch was STARTED, 0 if the last one worked. Not
  // when it failed: the tick that retries comes exactly one minute after the
  // tick that asked, so a clock started at the failure is always one request
  // time short and every retry used to slip to the tick after.
  failedAt: number;
  // Something happened that the state stream did not bring (see missed()). The
  // next load tops up without waiting for its turn.
  behind: boolean;
  // Failed fetches in a row, 0 after a success. Sets the retry wait and
  // keeps the console to one warning per run of failures.
  failures: number;
  // When the last tile showing this entity went away, 0 while one is
  // mounted. See HISTORY_IDLE_MS.
  idleSince: number;
}

interface Snapshot {
  version: number;
  slot: number;
  value: readonly unknown[];
}

interface Subscriber {
  listener: () => void;
  windowMs: number;
}

const NO_POINTS: readonly HistoryPoint[] = Object.freeze([]);
const NO_SEGMENTS: readonly StateSegment[] = Object.freeze([]);
const NO_SUMMARY: readonly HistorySummary[] = Object.freeze([]);
// Typed mutable because existing tiles take number[]; frozen so a caller
// that tries to change the shared empty list fails loudly.
const NO_VALUES = Object.freeze([]) as unknown as number[];
const DONE: Promise<void> = Promise.resolve();

function sameList<T>(a: readonly T[], b: readonly T[], same: (x: T, y: T) => boolean): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (!same(a[i], b[i])) return false;
  }
  return true;
}

// How long to wait after `failures` failed fetches in a row: 1, 2, 4 and 8
// minutes, then the top-up interval.
function retryDelay(failures: number): number {
  return Math.min(HISTORY_RETRY_MS * 2 ** (failures - 1), HISTORY_TTL_MS);
}

const samePoint = (a: HistoryPoint, b: HistoryPoint) =>
  a.t === b.t && a.v === b.v && a.lo === b.lo && a.hi === b.hi;
const sameSegment = (a: StateSegment, b: StateSegment) =>
  a.state === b.state && a.start === b.start && a.end === b.end;
// Notes to self: the times move with the clock, and a summary whose numbers did
// not change should not re-render a pane every minute. But the panes decide
// from the length of the stretch whether there is enough of it to print (see
// components/pane/context.ts), so it does count, in whole hours. Without that a
// flat sensor kept its first summary, and still "knew one hour" a day later.
const hours = (ms: number) => Math.floor(ms / HOUR_MS);
const sameSummary = (a: HistorySummary, b: HistorySummary) =>
  a.lo === b.lo &&
  a.hi === b.hi &&
  a.mean === b.mean &&
  a.first === b.first &&
  a.used === b.used &&
  hours(a.to - a.from) === hours(b.to - b.from) &&
  hours(a.knownMs) === hours(b.knownMs);

// History cache behind HassStore. The rules it exists to enforce:
//  - Reads are cache reads. A read never starts a fetch (the old getHistory
//    fired a REST call on every render until the first one landed).
//  - One raw series per entity, whatever the point count or window. Charts
//    and timelines are resampled from it on demand.
//  - A state change appends one point. Nothing is thrown away and refetched.
//  - Fetches are shared: three panes on one sensor make one call.
export class HistoryCache {
  private demoProvider: DemoHistoryProvider | null = null;
  private liveProvider: LiveHistoryProvider | null = null;
  private series = new Map<string, SeriesEntry>();
  private inflight = new Map<string, { from: number; promise: Promise<void> }>();
  private snapshots = new Map<string, Map<string, Snapshot>>();
  private valueLists = new WeakMap<readonly HistoryPoint[], number[]>();
  private subscribers = new Map<string, Set<Subscriber>>();
  // Entities whose first load waits for the end of the current commit.
  private queued = new Set<string>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private versions = 0;

  // Two callbacks from HassStore, passed in so this class does not need the
  // store. `isLiveEntity` is its live/demo test. `currentState` is what the
  // entity reads right now as a point (its state, stamped with last_changed),
  // or null when there is no such entity.
  constructor(
    private isLiveEntity: (entityId: string) => boolean,
    private currentState: (entityId: string) => RawPoint | null,
  ) {}

  setDemoProvider(provider: DemoHistoryProvider): void {
    this.demoProvider = provider;
    this.resetAll();
  }

  setLiveProvider(provider: LiveHistoryProvider): void {
    this.liveProvider = provider;
    this.resetAll();
  }

  // Live entities fall back to generated history when HA gave us no way to
  // fetch the real thing (same rule the store had before).
  private usesLive(entityId: string): boolean {
    return this.liveProvider != null && this.isLiveEntity(entityId);
  }

  // ---- reads -------------------------------------------------------------

  // Numeric series in `buckets` time buckets across the last `windowMs`.
  // Buckets sit on a fixed grid (multiples of the bucket size since the
  // epoch) instead of sliding with the clock, so a finished bucket keeps its
  // value forever and only the newest one moves. The newest bucket is the
  // one still in progress and carries the latest reading, so a trend always
  // ends on the value the tile shows.
  //
  // The grid is UTC. Its edges fall on local clock boundaries only when the
  // bucket size divides the zone's UTC offset: hourly buckets start on the
  // hour in whole-hour zones (on :30 in India), and DAY buckets start at UTC
  // midnight, which is 19:00 or 20:00 the evening before in Michigan. Every
  // caller today uses sub-day buckets, where that does no harm. Before
  // anything draws one bar per day, build the edges from local midnights
  // (new Date(y, m, d), so DST days come out 23 or 25 hours long); fixed
  // 24 h buckets on this grid would count Wednesday evening as Thursday.
  points(
    entityId: string,
    buckets: number = 24,
    windowMs: number = DEFAULT_HISTORY_WINDOW_MS,
  ): readonly HistoryPoint[] {
    const count = Math.min(MAX_BUCKETS, Math.floor(buckets));
    if (!(count >= 1)) return NO_POINTS;
    return this.read(
      entityId,
      windowMs,
      `p:${windowMs}:${count}`,
      NO_POINTS,
      (series, now) => {
        const bucketMs = windowMs / count;
        const gridEnd = Math.ceil(now / bucketMs) * bucketMs;
        return resample(series, gridEnd - windowMs, gridEnd, count, now);
      },
      samePoint,
    );
  }

  // Same series, values only. Kept for the tiles that predate timestamps.
  values(entityId: string, buckets: number = 24, windowMs: number = DEFAULT_HISTORY_WINDOW_MS): number[] {
    const points = this.points(entityId, buckets, windowMs);
    if (points.length === 0) return NO_VALUES;
    let values = this.valueLists.get(points);
    if (!values) {
      values = points.map((point) => point.v);
      this.valueLists.set(points, values);
    }
    return values;
  }

  // Runs of one state across the last `windowMs`, oldest first. The last
  // segment ends at the snapshot clock, which is up to a minute ahead of the
  // wall clock; use entity.last_changed for "how long has it been on".
  segments(entityId: string, windowMs: number = DEFAULT_HISTORY_WINDOW_MS): readonly StateSegment[] {
    return this.read(
      entityId,
      windowMs,
      `s:${windowMs}`,
      NO_SEGMENTS,
      (series, now) => toSegments(series, now - windowMs, now),
      sameSegment,
    );
  }

  // High, low, average and first reading of the last `windowMs`, or of the
  // calendar day so far for 'today'. Null when there is nothing numeric in it.
  // Kept as a list of nought or one so it can use the shared read path below.
  summary(entityId: string, span: number | 'today'): HistorySummary | null {
    const windowMs = span === 'today' ? DEFAULT_HISTORY_WINDOW_MS : span;
    const found = this.read(
      entityId,
      windowMs,
      `h:${span}`,
      NO_SUMMARY,
      (series, now) => {
        // `now` is the snapshot clock, up to a minute ahead. Taking the day
        // from it would start a new day a minute early.
        const start = span === 'today' ? startOfLocalDay(now - HISTORY_TICK_MS) : now - windowMs;
        const result = summarize(series, start, now);
        return result ? [result] : [];
      },
      sameSummary,
    );
    return found[0] ?? null;
  }

  // Shared read path. The result is memoised on (series version, minute
  // slot): useSyncExternalStore needs the same reference back until
  // something really changed, and a recompute that comes out identical hands
  // back the previous array so an idle sensor never re-renders its tile.
  private read<T>(
    entityId: string,
    windowMs: number,
    key: string,
    empty: readonly T[],
    compute: (series: readonly RawPoint[], now: number) => T[],
    same: (a: T, b: T) => boolean,
  ): readonly T[] {
    if (!entityId || !(windowMs > 0)) return empty;
    // Demo history is generated on the spot (synchronous and repeatable, so
    // this is a lazy fill, not a fetch). Live history is whatever load() has
    // put in the cache so far.
    const entry = this.usesLive(entityId)
      ? this.series.get(entityId)
      : this.seedDemo(entityId, windowMs, Date.now());
    if (!entry || entry.points.length === 0) return empty;

    // +1 so the snapshot clock is always ahead of the wall clock: a point
    // appended this very millisecond still lands inside the window.
    const slot = Math.floor(Date.now() / HISTORY_TICK_MS) + 1;
    let cached = this.snapshots.get(entityId);
    if (!cached) {
      cached = new Map();
      this.snapshots.set(entityId, cached);
    }
    const hit = cached.get(key);
    if (hit && hit.version === entry.version && hit.slot === slot) return hit.value as readonly T[];

    // HA stamps points with its own clock. If this device's clock runs
    // behind, the newest point would sit past "now" and vanish, so the
    // window is stretched to include it.
    const newest = entry.points[entry.points.length - 1].t;
    const now = Math.max(slot * HISTORY_TICK_MS, newest + 1);
    const fresh = compute(entry.points, now);
    let value: readonly T[] = fresh.length > 0 ? fresh : empty;
    if (hit && sameList(hit.value as readonly T[], fresh, same)) value = hit.value as readonly T[];
    if (cached.size >= MAX_SNAPSHOTS_PER_ENTITY) {
      // Over the cap: clear out the leftovers. A leftover is a snapshot
      // nobody has read for more than a minute. Every mounted tile re-reads
      // on each tick, so its own is never that old.
      // Never drop one that is in use. This used to be cached.clear() on the
      // 17th key, and with 17 panes on one sensor each read then evicted the
      // other 16: every pane got a new array on every read, React took each
      // for a change, and the tree died with "Maximum update depth exceeded".
      for (const [staleKey, snapshot] of cached) {
        if (snapshot.slot < slot - 1) cached.delete(staleKey);
      }
    }
    cached.set(key, { version: entry.version, slot, value });
    return value;
  }

  // ---- writes ------------------------------------------------------------

  // A state change happened: add it to the cached series. Entities nobody
  // has asked history for have no series and are skipped; their first load
  // gets the full picture from the provider anyway.
  record(entityId: string, t: number, state: string): void {
    const entry = this.series.get(entityId);
    if (!entry) return;
    if (entry.idleSince > 0 && Date.now() - entry.idleSince >= HISTORY_IDLE_MS) {
      // No tile has shown this entity for a while. Let the series go
      // instead of growing it for nobody; the next tile to mount loads it
      // fresh. Checked here and not on a timer because this is the only
      // place an unwatched series can grow (the refresh timer stops with
      // the last tile).
      this.drop(entityId);
      return;
    }
    const next = insertPoint(entry.points, { t: Number.isFinite(t) ? t : Date.now(), s: state });
    if (next === entry.points) return;
    if (next.length < LONG_SERIES) {
      this.commit(entry, next);
      this.notify(entityId);
      return;
    }
    // The points at once, their version later. Panes read again whenever they render,
    // which is at every reading, and for as long as the version is the same they get
    // the answer they had.
    const { version } = entry;
    this.commit(entry, next);
    entry.version = version;
    if (entry.held != null) return;
    const wait = Math.max(0, entry.shownAt + LONG_SERIES_MS - Date.now());
    entry.held = setTimeout(() => {
      entry.held = null;
      entry.shownAt = Date.now();
      entry.version = this.nextVersion();
      this.notify(entityId);
    }, wait);
  }

  // The entity is back in the state it had, from a later moment on: it was left in
  // between and this screen did not see it. The recorder did. Until it is asked, the
  // history says that a door has been closed all day, and the panes with it.
  missed(entityId: string, state: string): void {
    const entry = this.series.get(entityId);
    // A number that comes back to the same value changes nothing worth a request, and
    // some sensors stamp every reading.
    if (!entry || !this.usesLive(entityId) || parseNumericState(state) != null) return;
    entry.behind = true;
    if (this.subscribers.has(entityId)) void this.load(entityId, this.wantedWindow(entityId));
  }

  // Forget one entity's history (it switched from demo to live, so the
  // generated series under it is fiction now). Mounted tiles are reloaded.
  reset(entityId: string): void {
    this.drop(entityId);
    if (this.subscribers.has(entityId)) {
      void this.load(entityId, this.wantedWindow(entityId));
      this.notify(entityId);
    }
  }

  private resetAll(): void {
    for (const entityId of [...this.series.keys()]) this.drop(entityId);
    this.inflight.clear();
    this.snapshots.clear();
    for (const entityId of [...this.subscribers.keys()]) {
      void this.load(entityId, this.wantedWindow(entityId));
      this.notify(entityId);
    }
  }

  // Forget everything held for one entity. A fetch still out for it finds
  // its series gone when it lands and throws its answer away (see fetch()).
  private drop(entityId: string): void {
    const held = this.series.get(entityId)?.held;
    if (held != null) clearTimeout(held);
    this.series.delete(entityId);
    this.inflight.delete(entityId);
    this.snapshots.delete(entityId);
  }

  private nextVersion(): number {
    this.versions += 1;
    return this.versions;
  }

  private createEntry(entityId: string, windowMs: number): SeriesEntry {
    const entry: SeriesEntry = {
      points: [],
      version: this.nextVersion(),
      held: null,
      shownAt: 0,
      windowMs,
      coveredFrom: Infinity,
      syncedAt: 0,
      failedAt: 0,
      failures: 0,
      behind: false,
      // A series made by a bare read or load(), with no tile mounted, is
      // idle from the start.
      idleSince: this.subscribers.has(entityId) ? 0 : Date.now(),
    };
    this.series.set(entityId, entry);
    return entry;
  }

  // Put the state the store holds right now on the end of a freshly loaded
  // series. The rows can stop short of it: the recorder writes in batches
  // (every 5 s by default) and history/period reads the database, so a
  // change from the last few seconds is not in the answer, and a device
  // clock that runs behind HA's cuts the request off early (end_time is this
  // device's clock). Without this the trend ended on the previous value
  // until the next state change or the 10 minute top-up, while the tile
  // beside it showed the new one. Costs nothing when the rows already end on
  // the current state: insertPoint hands the same array back.
  private withCurrent(entityId: string, points: readonly RawPoint[]): readonly RawPoint[] {
    const current = this.currentState(entityId);
    if (!current) return points;
    return insertPoint(points, { t: Number.isFinite(current.t) ? current.t : Date.now(), s: current.s });
  }

  // Store a changed series: drop what has aged out of the largest window in
  // use (keeping the carry-in point) and bump the version.
  private commit(entry: SeriesEntry, points: readonly RawPoint[]): void {
    const cutoff = Date.now() - entry.windowMs - MINUTE_MS;
    entry.points = trimSeries(points, cutoff);
    // Anything older than the cutoff may be gone now. Stays Infinity while
    // the first load is still out.
    entry.coveredFrom = Math.max(entry.coveredFrom, cutoff);
    entry.version = this.nextVersion();
  }

  private seedDemo(entityId: string, windowMs: number, now: number): SeriesEntry | undefined {
    let entry = this.series.get(entityId);
    const from = now - windowMs;
    // Retention goes up BEFORE the early return, on purpose. When a hook's
    // window grows, React reads with the new window, drops the old
    // subscription (which lowers retention to what is still mounted) and
    // only then adds the new one. That last step lands here with the window
    // already covered, and it still has to put retention back up, or the
    // next state change trims a week view down to a day.
    if (entry) entry.windowMs = Math.max(entry.windowMs, windowMs);
    if (entry && entry.coveredFrom <= from) return entry;
    const rows = this.demoProvider?.(entityId, from, now) ?? [];
    if (!entry) {
      // No entity, no series. Asking again later is cheap and picks the
      // entity up once it exists.
      if (rows.length === 0) return undefined;
      entry = this.createEntry(entityId, windowMs);
    }
    entry.coveredFrom = Math.min(entry.coveredFrom, from);
    // The generator builds each entity's past once, ending on the state it
    // had at that moment. After a reset (or an idle drop) that is an old
    // state, so the present one goes on the end here.
    entry.points = this.withCurrent(entityId, mergeSeries(entry.points, rows));
    entry.version = this.nextVersion();
    return entry;
  }

  // ---- loading -----------------------------------------------------------

  // Make sure the cache covers the last `windowMs` for this entity. Resolves
  // when it does; never rejects (a failed fetch is logged and retried later).
  // Callers that arrive while a fetch is out get that same promise back.
  load(entityId: string, windowMs: number = DEFAULT_HISTORY_WINDOW_MS): Promise<void> {
    if (!entityId || !(windowMs > 0)) return DONE;
    const now = Date.now();
    if (!this.usesLive(entityId)) {
      this.seedDemo(entityId, windowMs, now);
      return DONE;
    }
    const entry = this.series.get(entityId) ?? this.createEntry(entityId, windowMs);
    if (windowMs > entry.windowMs) entry.windowMs = windowMs;

    let from: number;
    if (entry.coveredFrom > now - windowMs) {
      // First load, or someone asked for a longer window than we hold.
      from = now - windowMs;
    } else if (now - entry.syncedAt >= (entry.behind ? HISTORY_TICK_MS : HISTORY_TTL_MS)) {
      // Top-up: only the stretch since the last sync, not the whole window.
      from = entry.syncedAt - CATCH_UP_OVERLAP_MS;
    } else {
      return DONE;
    }
    const pending = this.inflight.get(entityId);
    if (pending && pending.from <= from) return pending.promise;
    if (entry.failures > 0 && now - entry.failedAt < retryDelay(entry.failures) - RETRY_SLACK_MS) {
      return DONE;
    }
    return this.fetch(entityId, entry, from, now);
  }

  private fetch(entityId: string, entry: SeriesEntry, from: number, startedAt: number): Promise<void> {
    const provider = this.liveProvider;
    if (!provider) return DONE;
    let request: Promise<RawPoint[]>;
    try {
      // Called right here, not in a later microtask, so the in-flight entry
      // exists before any other caller can ask.
      request = Promise.resolve(provider(entityId, from, startedAt));
    } catch (error) {
      request = Promise.reject(error);
    }
    const finish = () => {
      if (this.inflight.get(entityId)?.promise === promise) this.inflight.delete(entityId);
      // False when the series was reset while the request was out; its
      // answer belongs to a series that no longer exists.
      return this.series.get(entityId) === entry;
    };
    const promise: Promise<void> = request.then(
      (rows) => {
        if (!finish()) return;
        entry.failedAt = 0;
        entry.failures = 0;
        entry.behind = false;
        entry.syncedAt = startedAt;
        entry.coveredFrom = Math.min(entry.coveredFrom, from);
        const merged = this.withCurrent(entityId, mergeSeries(entry.points, Array.isArray(rows) ? rows : []));
        if (merged === entry.points) return;
        this.commit(entry, merged);
        this.notify(entityId);
      },
      (error) => {
        if (!finish()) return;
        entry.failedAt = startedAt;
        entry.failures += 1;
        // One line per run of failures. With a dozen trend panes and an
        // endpoint that is down, a warning per attempt buried the console.
        if (entry.failures === 1) {
          console.warn('[realm] history fetch failed, will keep retrying:', entityId, error);
        }
      },
    );
    this.inflight.set(entityId, { from, promise });
    return promise;
  }

  // ---- subscriptions -----------------------------------------------------

  // Subscribing means "a tile is showing this entity's history": it starts
  // the load, keeps the series fresh, and calls `listener` whenever a read
  // might return something new. While anything is subscribed one shared
  // timer ticks once a minute (no per-tile timers).
  subscribe(
    entityId: string,
    listener: () => void,
    windowMs: number = DEFAULT_HISTORY_WINDOW_MS,
  ): () => void {
    const subscriber: Subscriber = { listener, windowMs };
    let set = this.subscribers.get(entityId);
    if (!set) {
      set = new Set();
      this.subscribers.set(entityId, set);
    }
    set.add(subscriber);
    if (this.timer == null) this.timer = setInterval(() => this.tick(), HISTORY_TICK_MS);
    // Generated history is there at once, and seeding it has to raise the
    // retention before the next state change (see seedDemo).
    if (this.usesLive(entityId)) this.loadSoon(entityId);
    else void this.load(entityId, windowMs);
    const held = this.series.get(entityId);
    if (held) {
      // A tile is showing this entity again: stop the idle clock.
      held.idleSince = 0;
      held.windowMs = Math.max(held.windowMs, windowMs);
    }

    return () => {
      const current = this.subscribers.get(entityId);
      if (!current?.delete(subscriber)) return;
      if (current.size === 0) this.subscribers.delete(entityId);
      const entry = this.series.get(entityId);
      if (entry) {
        // Retention follows the tiles still mounted, so closing a long-range
        // view lets the extra points age out again.
        entry.windowMs = this.wantedWindow(entityId);
        // That was the last tile: start the idle clock (see record()).
        if (current.size === 0) entry.idleSince = Date.now();
      }
      if (this.subscribers.size === 0 && this.timer != null) {
        clearInterval(this.timer);
        this.timer = null;
      }
    };
  }

  // Live only: load once everything that mounts together has subscribed. A pane and the
  // line under its hero often want different windows of one sensor (a tank: 30
  // days for its trend, 24 hours for its context), and the inner one subscribes
  // first. Loading straight away asked Home Assistant for the day, and then for
  // the month as well.
  private loadSoon(entityId: string): void {
    if (this.queued.has(entityId)) return;
    this.queued.add(entityId);
    void Promise.resolve().then(() => {
      this.queued.delete(entityId);
      if (this.subscribers.has(entityId)) void this.load(entityId, this.wantedWindow(entityId));
    });
  }

  // Largest window any mounted tile wants for this entity (the default when
  // nothing is mounted).
  private wantedWindow(entityId: string): number {
    let wanted = 0;
    this.subscribers.get(entityId)?.forEach((subscriber) => {
      if (subscriber.windowMs > wanted) wanted = subscriber.windowMs;
    });
    return wanted > 0 ? wanted : DEFAULT_HISTORY_WINDOW_MS;
  }

  private notify(entityId: string): void {
    const set = this.subscribers.get(entityId);
    if (!set) return;
    for (const subscriber of [...set]) subscriber.listener();
  }

  // Once a minute: top up live series that are past their TTL and let every
  // mounted tile re-read, so windows keep sliding even when a sensor is idle.
  private tick(): void {
    for (const entityId of [...this.subscribers.keys()]) {
      void this.load(entityId, this.wantedWindow(entityId));
      this.notify(entityId);
    }
  }
}
