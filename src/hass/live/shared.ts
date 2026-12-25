// Live data that is not in the state of an entity: one subscription per question,
// whichever panes ask it. No React in here, useLive.ts is the hook. The contract is
// docs/design/live-data.md.
//
// Notes to self:
// - A pane that goes away is often back in a moment (another tab, StrictMode, a window of
//   the pane), so the last one out does not end the subscription. Half a minute does.
// - What a pane was shown stays until there is something newer. A lost connection, a
//   refusal, a new window of days: none of them empties a pane. Only the end of the
//   entity does.
// - An answer can come after nobody wants it any more, or after a newer question. `run`
//   goes up with every start and stop, and an answer of an older run is not for us.
import type { HassEntity, HassWsMessage } from '../../types';
import { MINUTE_MS } from '../historySeries';
import { NOT_LOADED, UNKNOWN_COMMAND, codeOf, type LiveLink } from './link';

// waiting: nothing is known yet, so show what the entity itself says.
// none: this entity, or this Home Assistant, does not have it. Leave it out.
// error: refused, and there is nothing older to show either.
export type LivePhase = 'waiting' | 'ready' | 'none' | 'error';
export type LiveView<T> =
  | { readonly phase: 'ready'; readonly data: T }
  | { readonly phase: Exclude<LivePhase, 'ready'>; readonly data: null };

// What a parser makes of one message. The data is plain: objects, lists, text and numbers,
// no Map and no Set (see sameView).
// more: this is a part, the rest follows. Not shown until the last part is in.
// failed: an answer that says there is something wrong at the other end. What was shown
//   stays, and a request is made again as after a refusal.
export type Reading<T> = { data: T; more?: boolean } | 'none' | 'failed';

// `soFar` is what the messages of this subscription have come to, for a source that
// sends changes. Undefined at the first message, also at the first after a reconnect:
// that is a full answer again.
export interface SubscriptionSource<T> {
  kind: 'subscription';
  // Made anew for every try, so a start_time in it is right.
  message(now: number): HassWsMessage;
  read(message: unknown, soFar?: T): Reading<T>;
  // For a Home Assistant that does not have this command.
  older?: AskedSource<T>;
}

export interface RequestSource<T> {
  kind: 'request';
  ask(link: Pick<LiveLink, 'callWS' | 'get'>, now: number): Promise<unknown>;
  read(answer: unknown): Reading<T>;
  // When to ask again, in epoch ms: every(15 * MINUTE_MS), or a time of your own.
  next(now: number): number;
  // Ask as well when the entity changes, at most once in CHANGE_GAP_MS.
  withEntity?: boolean;
  older?: AskedSource<T>;
}

// Everything is in the store already: all samples, and an attribute of a real entity.
// Answers at once and follows the changes.
export interface EntitySource<T> {
  kind: 'entity';
  // Default: the entity of the query.
  follows?: readonly string[];
  // In the order of `follows`, null for one that does not exist.
  read(entities: readonly (HassEntity | null)[]): Reading<T>;
}

export type AskedSource<T> = SubscriptionSource<T> | RequestSource<T>;

export interface LiveQuery<T> {
  // Says everything about the question. Two queries with one key share one answer, so
  // whatever is in the message or decides how it is read has to be in here.
  key: string;
  // Whose data it is. It goes when the entity goes. Leave it out for something that is
  // the house's: that is live on a real install, except in the catalog of samples.
  entityId?: string;
  // The same question over another window: 'agenda:calendar.home'. A new key shows what
  // an older one of its family knows until it has an answer of its own.
  family?: string;
  live: AskedSource<T> | EntitySource<T>;
  sample: EntitySource<T>;
}

export const every =
  (ms: number) =>
  (now: number): number =>
    now + ms;

export const KEEP_MS = 30_000;
export const CHANGE_GAP_MS = 10_000;
const LAST_RETRY_MS = 15 * MINUTE_MS;
// 1, 2, 4, 8 and then every 15 minutes.
const retryDelay = (failures: number) => Math.min(MINUTE_MS * 2 ** (failures - 1), LAST_RETRY_MS);

const WAITING: LiveView<never> = Object.freeze({ phase: 'waiting', data: null });
const NONE: LiveView<never> = Object.freeze({ phase: 'none', data: null });
const FAILED: LiveView<never> = Object.freeze({ phase: 'error', data: null });

// What HassStore has to offer.
export interface EntityStore {
  getEntity(entityId: string): HassEntity | null;
  isLiveEntity(entityId: string): boolean;
  isHiddenSample(entityId: string): boolean;
  subscribe(entityId: string, listener: (entity: HassEntity | null) => void): () => void;
}

// One question that is being asked of Home Assistant.
interface Entry {
  readonly query: LiveQuery<unknown>;
  readonly panes: Set<() => void>;
  view: LiveView<unknown>;
  // The one in use: the first, or an `older` one.
  source: AskedSource<unknown>;
  run: number;
  soFar: unknown;
  // Ends the subscription that is running.
  stop: (() => void) | null;
  // Refusals in a row.
  failures: number;
  // The next try or the next request.
  timer: ReturnType<typeof setTimeout> | null;
  // When it was asked last.
  askedAt: number;
  // Requests: one is out, and the entity has changed since.
  asking: boolean;
  changed: boolean;
  // As it was last seen, to know that it has been away.
  entity: HassEntity | null;
  letGo: ReturnType<typeof setTimeout> | null;
  offEntity: (() => void) | null;
}

// A view keeps its identity until what is in it changes, so a forecast that is sent
// again, or a sample whose temperature moved, draws no pane. These are lists of a few
// dozen plain rows, and a message is rare.
function sameView(a: LiveView<unknown>, b: LiveView<unknown>): boolean {
  return a.phase === b.phase && (a.data === b.data || JSON.stringify(a.data) === JSON.stringify(b.data));
}

export class SharedLive {
  private readonly entries = new Map<string, Entry>();
  // Answers of entity sources, and the entities they were made of.
  private readonly local = new Map<string, { of: (HassEntity | null)[]; view: LiveView<unknown> }>();
  private offLink: (() => void) | null = null;

  constructor(
    private readonly link: LiveLink,
    private readonly store: EntityStore,
  ) {}

  // What is known now. Asks for nothing, so a render can call it as often as it likes.
  // `hides` is useHidesSamples(): true where a sample may not pass for a device.
  read<T>(query: LiveQuery<T>, hides: boolean): LiveView<T> {
    const source = this.sourceOf(query, hides);
    if (!source) return NONE;
    if (source.kind === 'entity') return this.readEntities(query, source);
    const view = this.entries.get(query.key)?.view ?? this.fromFamily(query.family) ?? WAITING;
    return view as LiveView<T>;
  }

  // Keeps the answer up to date for as long as somebody watches, and says when read()
  // has something new.
  watch<T>(query: LiveQuery<T>, hides: boolean, listener: () => void): () => void {
    let shown = this.read(query, hides);
    const tell = () => {
      const view = this.read(query, hides);
      if (view === shown) return;
      shown = view;
      listener();
    };
    let source: LiveQuery<T>['live'] | null = null;
    let leave: (() => void) | null = null;
    // A sample turns into a real device when Home Assistant has one by that name, and a
    // device can go and come back. The pane stays.
    const follow = () => {
      const next = this.sourceOf(query, hides);
      if (next === source) return;
      leave?.();
      source = next;
      leave = next && next.kind !== 'entity' ? this.join(query, tell) : null;
    };
    follow();
    const own = query.entityId === undefined ? [] : [query.entityId];
    const ids = new Set([...own, ...idsOf(query, query.sample), ...idsOf(query, query.live)]);
    const offs = [...ids].map((id) =>
      this.store.subscribe(id, () => {
        follow();
        tell();
      }),
    );
    return () => {
      offs.forEach((off) => off());
      leave?.();
    };
  }

  // Null when there is nobody to ask about.
  private sourceOf<T>(query: LiveQuery<T>, hides: boolean): LiveQuery<T>['live'] | null {
    const { entityId } = query;
    if (entityId === undefined) return hides ? query.live : query.sample;
    if (!this.store.getEntity(entityId)) return null;
    if (this.store.isLiveEntity(entityId)) return query.live;
    return hides && this.store.isHiddenSample(entityId) ? null : query.sample;
  }

  private readEntities<T>(query: LiveQuery<T>, source: EntitySource<T>): LiveView<T> {
    const of = idsOf(query, source).map((id) => this.store.getEntity(id));
    const key = `${source === query.live ? 'live' : 'sample'} ${query.key}`;
    const known = this.local.get(key);
    if (known && known.of.length === of.length && known.of.every((entity, i) => entity === of[i])) {
      return known.view as LiveView<T>;
    }
    const reading = parsed(query.key, () => source.read(of));
    let view: LiveView<unknown> = NONE;
    if (reading === 'failed') view = FAILED;
    else if (reading !== 'none') view = Object.freeze({ phase: 'ready', data: reading.data });
    if (known && sameView(known.view, view)) view = known.view;
    this.local.set(key, { of, view });
    return view as LiveView<T>;
  }

  private fromFamily(family: string | undefined): LiveView<unknown> | undefined {
    if (family === undefined) return undefined;
    // The newest first.
    const entries = [...this.entries.values()].reverse();
    return entries.find((entry) => entry.query.family === family && entry.view.phase === 'ready')?.view;
  }

  // ---- who is watching -----------------------------------------------------

  private join(query: LiveQuery<unknown>, tell: () => void): () => void {
    const entry = this.entries.get(query.key) ?? this.open(query);
    if (entry.letGo != null) clearTimeout(entry.letGo);
    entry.letGo = null;
    entry.panes.add(tell);
    return () => {
      if (!entry.panes.delete(tell) || entry.panes.size > 0) return;
      // Dropped already, with its entity.
      if (this.entries.get(query.key) !== entry) return;
      entry.letGo = setTimeout(() => this.drop(entry), KEEP_MS);
    };
  }

  private open(query: LiveQuery<unknown>): Entry {
    const entry: Entry = {
      query,
      panes: new Set(),
      view: this.fromFamily(query.family) ?? WAITING,
      source: query.live as AskedSource<unknown>,
      run: 0,
      soFar: undefined,
      stop: null,
      failures: 0,
      timer: null,
      askedAt: 0,
      asking: false,
      changed: false,
      entity: query.entityId === undefined ? null : this.store.getEntity(query.entityId),
      letGo: null,
      offEntity: null,
    };
    this.entries.set(query.key, entry);
    this.offLink ??= this.link.watch((up) => (up ? this.connected() : this.disconnected()));
    if (query.entityId !== undefined) {
      entry.offEntity = this.store.subscribe(query.entityId, (entity) => this.moved(entry, entity));
    }
    this.start(entry);
    return entry;
  }

  private drop(entry: Entry): void {
    this.halt(entry);
    if (entry.letGo != null) clearTimeout(entry.letGo);
    entry.offEntity?.();
    this.entries.delete(entry.query.key);
    if (this.entries.size > 0) return;
    this.offLink?.();
    this.offLink = null;
  }

  private moved(entry: Entry, entity: HassEntity | null): void {
    if (!entity) {
      this.drop(entry);
      return;
    }
    const before = entry.entity;
    entry.entity = entity;
    // An integration that is reloaded makes new entities and tells nobody who had
    // subscribed to the old ones. That a device was unavailable and is back is the only
    // sign of it there is.
    if (before?.state === 'unavailable' && entity.state !== 'unavailable') this.start(entry);
    // It can be over in a few milliseconds. Then all we see is the state it had, from a
    // later moment on. Some sensors stamp every reading like that, hence not at once.
    else if (before?.state === entity.state && before.last_changed !== entity.last_changed) {
      this.askSoon(entry);
    } else if (entry.source.kind === 'request' && entry.source.withEntity) this.askSoon(entry);
  }

  private disconnected(): void {
    for (const entry of this.entries.values()) {
      // It ended with the connection. Older versions of the connection would end
      // whatever has the same number on the next one.
      entry.stop = null;
      this.halt(entry);
    }
  }

  private connected(): void {
    for (const entry of [...this.entries.values()]) {
      entry.failures = 0;
      this.start(entry);
    }
  }

  // ---- asking --------------------------------------------------------------

  private halt(entry: Entry): void {
    entry.run += 1;
    if (entry.timer != null) clearTimeout(entry.timer);
    entry.timer = null;
    entry.asking = false;
    entry.changed = false;
    entry.stop?.();
    entry.stop = null;
  }

  private start(entry: Entry, source = entry.query.live as AskedSource<unknown>): void {
    this.halt(entry);
    // connected() starts it.
    if (!this.link.isUp()) return;
    entry.source = source;
    entry.soFar = undefined;
    entry.askedAt = Date.now();
    const { run } = entry;
    const isMine = () => entry.run === run;
    const refused = (error: unknown) => {
      if (isMine()) this.refused(entry, error);
    };
    const now = entry.askedAt;
    if (source.kind === 'subscription') {
      // Async, so a message() that throws is a refusal like any other. The first message
      // can be here before the promise is.
      const subscribe = async () =>
        this.link.subscribe(source.message(now), (message) => {
          if (isMine()) this.take(entry, () => source.read(message, entry.soFar));
        });
      subscribe().then((stop) => {
        if (!isMine()) {
          stop();
          return;
        }
        entry.stop = stop;
        entry.failures = 0;
      }, refused);
      return;
    }
    entry.asking = true;
    const ask = async () => source.ask(this.link, now);
    ask().then((answer) => {
      if (!isMine()) return;
      entry.asking = false;
      if (!this.take(entry, () => source.read(answer))) {
        this.retryLater(entry);
        return;
      }
      entry.failures = 0;
      if (entry.changed) this.askSoon(entry);
      else this.startIn(entry, Math.max(CHANGE_GAP_MS, source.next(Date.now()) - Date.now()));
    }, refused);
  }

  private startIn(entry: Entry, ms: number): void {
    if (entry.timer != null) clearTimeout(entry.timer);
    entry.timer = setTimeout(() => this.start(entry), ms);
  }

  // The answer may be another one by now. Some entities change every second.
  private askSoon(entry: Entry): void {
    entry.changed = entry.asking;
    // After a refusal the next try is planned, and this is no reason to hurry it.
    if (entry.asking || entry.failures > 0) return;
    this.startIn(entry, Math.max(0, entry.askedAt + CHANGE_GAP_MS - Date.now()));
  }

  // False when the answer is no answer.
  private take(entry: Entry, read: () => Reading<unknown>): boolean {
    const reading = parsed(entry.query.key, read);
    if (reading === 'failed') {
      if (entry.view.phase !== 'ready') this.show(entry, FAILED);
      return false;
    }
    if (reading === 'none') {
      entry.soFar = undefined;
      this.show(entry, NONE);
      return true;
    }
    entry.soFar = reading.data;
    if (!reading.more) this.show(entry, { phase: 'ready', data: reading.data });
    return true;
  }

  private refused(entry: Entry, error: unknown): void {
    entry.asking = false;
    const code = codeOf(error);
    if (code === UNKNOWN_COMMAND) {
      // The link remembers it for as long as the page is open, so this is the last word.
      if (entry.source.older) this.start(entry, entry.source.older);
      else this.show(entry, NONE);
      return;
    }
    if (entry.view.phase !== 'ready') this.show(entry, code === NOT_LOADED ? NONE : FAILED);
    // One line per run of refusals, and none for a Home Assistant that is starting.
    if (entry.failures === 0 && code !== NOT_LOADED) {
      console.warn('[realm] live data refused, will keep trying:', entry.query.key, error);
    }
    this.retryLater(entry);
  }

  private retryLater(entry: Entry): void {
    entry.failures += 1;
    this.startIn(entry, retryDelay(entry.failures));
  }

  private show(entry: Entry, view: LiveView<unknown>): void {
    if (sameView(entry.view, view)) return;
    entry.view = Object.freeze(view);
    for (const tell of [...entry.panes]) tell();
  }
}

function idsOf<T>({ entityId }: LiveQuery<T>, source: LiveQuery<T>['live']): readonly string[] {
  if (source.kind !== 'entity') return [];
  return source.follows ?? (entityId === undefined ? [] : [entityId]);
}

// A parser that trips over a message must not take the pane, or the connection, with it.
function parsed<T>(key: string, read: () => Reading<T>): Reading<T> {
  try {
    return read();
  } catch (error) {
    console.warn('[realm] live data could not be read:', key, error);
    return 'failed';
  }
}
