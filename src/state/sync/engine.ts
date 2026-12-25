// Keeps this device's dashboard in step with the one in Home Assistant.
// The contract is docs/design/dashboard-storage.md. This file knows no React,
// no DOM, no localStorage and no Home Assistant: all of that is passed in, so
// every race can be played out in a unit test.
//
// How it works, for future me. There is no event-by-event state table. The
// engine keeps a few plain facts (below), every event changes some of them and
// then calls settle(), which does whatever the facts now allow: show a newer
// document, send unsaved edits, or neither. The phase the UI sees is worked out
// from the same facts in phaseOf(). So no order of events can leave it in a
// state that contradicts itself.
//
// The facts that carry rule 1 (never lose a dashboard):
//   known    the last version Home Assistant confirmed, and what edits build on
//   current  what this device shows
//   theirs   a newer version from somewhere else that is not shown yet
// Unsaved means current differs from known. Edits are only ever sent with the
// revision of `known`, and `known` only moves to someone else's version when
// this device has nothing unsaved, or after the losing version was kept.

import type { DashboardState, LayoutSnapshot } from '../model';
import { parseSnapshots } from '../model';
import { uid } from '../../hass/uid';
import {
  contentOf,
  fingerprint,
  readDocument,
  sameContent,
  sizeInBytes,
  wellFormed,
  type DashboardContent,
} from './content';
import type { DeviceCache } from './deviceCache';

export const SAVE_DELAY_MS = 1000;
// A dead link can swallow a request without an error. After this long the
// answer is not coming.
export const ANSWER_LIMIT_MS = 15_000;
// The same for a subscription that opens and then says nothing. Longer, because
// asking again throws away what may still be on its way.
export const SILENCE_LIMIT_MS = 30_000;
// Checked here as well as by the server, and not to be polite: Home Assistant
// drops the connection on a message over 4 MB. The whole frontend would lose its
// link, get it back, and Realm would send the same thing again.
export const MAX_BYTES = 2 * 1024 * 1024;
export const RETRY_MS: readonly number[] = [2000, 5000, 10_000, 30_000, 60_000];

export interface SyncClock {
  now(): number;
  setTimeout(run: () => void, ms: number): unknown;
  clearTimeout(timer: unknown): void;
}

// The way to Home Assistant. Rejections carry a code: { code: 'conflict' }.
export interface SyncLink {
  connected(): boolean;
  // True while Home Assistant is still starting. Realm's part of it may just
  // not be there yet.
  starting(): boolean;
  // True when it is certain, without asking, that Realm is not set up there.
  notInstalled(): boolean;
  watch(on: { up: () => void; down: () => void }): () => void;
  // One subscription. It is over when the link drops; the engine opens the next.
  subscribe(onMessage: (message: unknown) => void): Promise<() => void>;
  save(dashboard: DashboardContent, baseRevision: number, clientId: string): Promise<{ revision: number }>;
  saveSnapshot(snapshot: SharedSnapshot): Promise<unknown>;
  renameSnapshot(id: string, name: string): Promise<unknown>;
  deleteSnapshot(id: string): Promise<unknown>;
}

export type SharedSnapshot = Omit<LayoutSnapshot, 'state'> & { state: DashboardContent };

export type SyncPhase =
  | 'connecting' // no answer from Home Assistant yet
  | 'local' // the dashboard lives in this browser
  | 'saved'
  | 'dirty' // edits waiting for their turn
  | 'saving'
  | 'offline' // Home Assistant, or Realm's part of it, is out of reach
  | 'conflict' // unsaved edits here, and a newer version there
  | 'view-only';

export type SyncProblem =
  | 'offline' // no connection
  | 'missing' // connected, but Realm is not set up there (any more, or yet)
  | 'no-answer' // the last save failed or was never answered, trying again
  | 'not-written' // Home Assistant could not write the file, trying again
  | 'outdated' // a newer Realm wrote the stored dashboard
  | 'too-large'
  | 'invalid';

export interface SyncState {
  phase: SyncPhase;
  // False while it is not known which dashboard to show. The UI holds an
  // empty frame then, instead of flashing one that is about to be replaced.
  ready: boolean;
  // Home Assistant holds this dashboard, or will after the first edit.
  shared: boolean;
  unsaved: boolean;
  canEdit: boolean;
  // The dashboard is only in this browser and could move to Home Assistant.
  canMove: boolean;
  // Someone else's version is waiting, and nothing here stands against it.
  newerWaiting: boolean;
  // Changes when a different version is waiting. Lets the UI tell two
  // conflicts in a row apart.
  theirRevision: number | null;
  // An answer to a conflict is being carried out.
  resolving: boolean;
  problem: SyncProblem | null;
}

export type SyncNotice =
  | { type: 'moved' }
  // A snapshot could not be stored in Home Assistant and is in this browser.
  | { type: 'snapshot-kept-here'; code: string }
  | { type: 'snapshot-unchanged'; code: string }
  // The losing version could not be kept anywhere, so nothing was done.
  | { type: 'no-copy' };

export interface SyncEngineDeps {
  clock: SyncClock;
  cache: DeviceCache;
  // Marks this page's own saves in what the server announces. One per page,
  // not per device: two windows on one device are two editors.
  clientId: string;
  // The dashboard this browser had before Home Assistant came into it, or the
  // default one.
  browserDashboard(): DashboardState;
  isDefault(doc: DashboardState): boolean;
  // Put a document or a snapshot list on screen.
  show(doc: DashboardState): void;
  showSnapshots(snapshots: LayoutSnapshot[]): void;
  notify(notice: SyncNotice): void;
}

export interface SyncEngine {
  getState(): SyncState;
  subscribe(listener: () => void): () => void;
  // True when the dashboard on screen is Home Assistant's, so that nothing of
  // it may be written to the browser's own copy.
  isShared(): boolean;
  document(): DashboardState | null;
  snapshots(): LayoutSnapshot[];
  waiting(): DashboardState | null;

  // link: null and expected: false means there is no Home Assistant at all.
  connect(link: SyncLink | null, options?: { expected?: boolean; mayEdit?: boolean }): void;
  // Stop listening. A save that is under way still finishes.
  disconnect(): void;

  edit(doc: DashboardState): void;
  editSnapshots(snapshots: LayoutSnapshot[]): void;
  setEditing(editing: boolean): void;
  // Send now instead of after the pause.
  flush(): void;
  // Realm has just been set up in Home Assistant.
  integrationLoaded(): void;

  moveToHomeAssistant(): void;
  showNewer(): void;
  resolveConflict(use: 'mine' | 'theirs'): Promise<void>;
}

interface Version {
  revision: number;
  // Null: this device knows the revision its edits build on, but no longer
  // what was in it. Everything counts as unsaved then.
  doc: DashboardState | null;
}

interface Flight {
  doc: DashboardState;
  base: number;
  print: string;
  // The announcement of this save came before its answer.
  confirmed: boolean;
  limit: unknown;
}

// callWS rejects with { code, message }, a dropped link with
// { error: { code: 3 } }, and anything can throw an Error.
export function errorCode(error: unknown): string {
  const e = error as { code?: unknown; error?: { code?: unknown } } | null | undefined;
  const code = e?.code ?? e?.error?.code;
  return code === undefined || code === null ? 'unknown_error' : String(code);
}

const REFUSALS: Partial<Record<string, SyncProblem>> = {
  outdated: 'outdated',
  too_large: 'too-large',
  invalid_format: 'invalid',
};

export function createSyncEngine(deps: SyncEngineDeps): SyncEngine {
  const { clock, cache, clientId } = deps;

  // ---- facts ----
  // Where the dashboard on screen lives. 'unknown' until something decides it.
  let place: 'unknown' | 'browser' | 'shared' = 'unknown';
  let feed: 'closed' | 'connecting' | 'up' | 'down' | 'absent' = 'closed';
  let link: SyncLink | null = null;
  // Home Assistant's current state is known and nothing we sent is in doubt.
  let trusted = false;
  // Home Assistant holds no dashboard at all.
  let nothingStored = false;
  // Home Assistant holds one this build cannot read.
  let unreadable = false;
  // Home Assistant's word on it, or a guess from hass.user until it has spoken.
  let mayEdit = true;
  let heard = false;
  let editing = false;
  let current: DashboardState | null = null;
  let known: Version = { revision: 0, doc: null };
  let theirs: { revision: number; doc: DashboardState } | null = null;
  let flight: Flight | null = null;
  // Fingerprints of saves whose fate is unknown.
  let sent: string[] = [];
  // Why the document as it is now will not be accepted. Trying again with the
  // same document is pointless.
  let refusal: SyncProblem | null = null;
  // What is said while it keeps trying.
  let trouble: 'no-answer' | 'not-written' | null = null;
  let failures = 0;
  // How many saves in a row went down with the connection, and until when the
  // next one has to wait because of that.
  let hangUps = 0;
  let notBefore = 0;
  let resolving = false;
  let moving = false;
  // What Home Assistant has, and what is on screen (ahead of it for a moment
  // after a click).
  let storedSnapshots: LayoutSnapshot[] = [];
  let shownSnapshots: LayoutSnapshot[] = [];

  // ---- timers and the subscription ----
  let dueAt = 0;
  let sendTimer: unknown = null;
  let reopenTimer: unknown = null;
  let silenceTimer: unknown = null;
  // Goes up whenever the current subscription is over. A message or an answer
  // that belongs to an older one is ignored.
  let feedId = 0;
  let closeSubscription: (() => void) | null = null;
  let stopWatching: (() => void) | null = null;

  const listeners = new Set<() => void>();

  const isUnsaved = (): boolean =>
    place === 'shared' && current !== null && (known.doc === null || !sameContent(current, known.doc));

  // Only this browser has it, and Home Assistant has room for it. Also true
  // when Home Assistant lost a dashboard this device still remembers.
  const canMove = (): boolean =>
    nothingStored && mayEdit && (place === 'browser' || (place === 'shared' && known.revision > 0));

  function phaseOf(): SyncPhase {
    if (place === 'unknown') return 'connecting';
    if (!mayEdit || unreadable) return 'view-only';
    if (place === 'browser' || canMove()) return 'local';
    if (theirs && !flight && isUnsaved()) return 'conflict';
    if (feed === 'down' || feed === 'absent') return 'offline';
    if (flight) return 'saving';
    if (feed === 'connecting') return 'connecting';
    return isUnsaved() ? 'dirty' : 'saved';
  }

  function problemOf(): SyncProblem | null {
    if (unreadable) return 'outdated';
    if (refusal) return refusal;
    if (feed === 'down') return link?.connected() ? 'no-answer' : 'offline';
    if (feed === 'absent' && place === 'shared') return 'missing';
    return trouble;
  }

  const snapshotState = (): SyncState => ({
    phase: phaseOf(),
    ready: place !== 'unknown',
    shared: place === 'shared',
    unsaved: isUnsaved(),
    canEdit: mayEdit && !unreadable,
    canMove: canMove(),
    newerWaiting: theirs !== null && !isUnsaved(),
    theirRevision: theirs?.revision ?? null,
    resolving,
    problem: problemOf(),
  });
  let state = snapshotState();

  function publish(): void {
    const next = snapshotState();
    const changed = (Object.keys(next) as Array<keyof SyncState>).some((key) => next[key] !== state[key]);
    if (!changed) return;
    state = next;
    listeners.forEach((listener) => listener());
  }

  // ---- what the device remembers ----
  function remember(): void {
    if (known.revision > 0 && known.doc) cache.saveKnown({ revision: known.revision, doc: known.doc });
    rememberUnsent();
  }

  function rememberUnsent(): void {
    if (current && isUnsaved()) cache.saveUnsent({ base: known.revision, doc: current, sent });
    else cache.clearUnsent();
  }

  // ---- the one place that acts ----
  function settle(): void {
    if (theirs && !flight) {
      if (place === 'shared' && current && sameContent(theirs.doc, current)) {
        // Both sides ended up with the same dashboard.
        known = theirs;
        theirs = null;
        remember();
      } else if (!editing && !isUnsaved()) {
        adopt(theirs);
      }
    }
    if (!mayEdit && !editing && !flight && isUnsaved()) setAside();
    schedule();
    publish();
  }

  function becomeShared(): void {
    if (place === 'shared') return;
    place = 'shared';
    shownSnapshots = storedSnapshots;
    deps.showSnapshots(shownSnapshots);
  }

  function adopt(version: { revision: number; doc: DashboardState }): void {
    // First, so that what is shown next is not written to the browser's copy.
    becomeShared();
    known = version;
    current = version.doc;
    theirs = null;
    refusal = null;
    trouble = null;
    moving = false;
    remember();
    deps.show(version.doc);
  }

  // Edits from someone who is not allowed to make any (more). They cannot be
  // sent and must not stay on screen as if they were real, so they become a
  // copy an administrator can find in this browser.
  function setAside(): void {
    const next = theirs ?? (known.doc ? { revision: known.revision, doc: known.doc } : null);
    if (!next || !current) return;
    if (cache.keepCopy(copyOf(current, 'Changes that were never saved'))) adopt(next);
  }

  function schedule(): void {
    if (sendTimer !== null) clock.clearTimeout(sendTimer);
    sendTimer = null;
    const canSend =
      link !== null &&
      trusted &&
      mayEdit &&
      !unreadable &&
      !flight &&
      !theirs &&
      !refusal &&
      !canMove() &&
      isUnsaved();
    if (!canSend) return;
    const wait = Math.max(dueAt, notBefore) - clock.now();
    if (wait <= 0) send();
    else
      sendTimer = clock.setTimeout(() => {
        sendTimer = null;
        settle();
      }, wait);
  }

  // ---- saving ----
  function send(): void {
    const doc = current!;
    if (sizeInBytes(contentOf(doc)) > MAX_BYTES) {
      refusal = 'too-large';
      return;
    }
    const mine: Flight = {
      doc,
      base: known.revision,
      print: fingerprint(doc),
      confirmed: false,
      limit: clock.setTimeout(() => {
        if (flight === mine) saveFailed(mine, 'timeout');
      }, ANSWER_LIMIT_MS),
    };
    flight = mine;
    sent = [...sent.filter((print) => print !== mine.print), mine.print];
    // Before it leaves: if the page goes away now, the next one has to be able
    // to recognize this save as its own.
    rememberUnsent();
    link!.save(contentOf(doc), mine.base, clientId).then(
      (answer) => {
        if (flight === mine) saveAnswered(mine, answer);
      },
      (error: unknown) => {
        if (flight === mine) saveFailed(mine, errorCode(error));
      },
    );
  }

  function endFlight(): void {
    if (flight) clock.clearTimeout(flight.limit);
    flight = null;
  }

  // The connection dropped with a save under way. Once is bad luck. Every time
  // means Home Assistant hangs up on this document, and since it is sent as soon
  // as the link is back, that would take the whole frontend down with it, many
  // times a second. So each time takes longer, and then it counts as refused.
  function lostWithTheLink(): void {
    if (!flight || flight.confirmed) return;
    hangUps += 1;
    if (hangUps === 1) return;
    if (hangUps > RETRY_MS.length + 1) {
      refusal = 'invalid';
      return;
    }
    trouble = 'no-answer';
    notBefore = clock.now() + RETRY_MS[hangUps - 2];
  }

  function saveAnswered(mine: Flight, answer: { revision: number }): void {
    endFlight();
    // Not when something newer has been taken over since it was sent.
    if (!mine.confirmed && known.revision === mine.base) {
      known = { revision: answer.revision, doc: mine.doc };
    }
    if (theirs && theirs.revision <= known.revision) theirs = null;
    sent = [];
    trouble = null;
    failures = 0;
    hangUps = 0;
    nothingStored = false;
    if (moving) deps.notify({ type: 'moved' });
    moving = false;
    remember();
    settle();
  }

  function saveFailed(mine: Flight, code: string): void {
    endFlight();
    if (mine.confirmed) {
      // Announced to everyone, so it is stored, whatever happened to the answer.
      settle();
      return;
    }
    const reason = REFUSALS[code];
    if (reason) {
      sent = sent.filter((print) => print !== mine.print);
      refusal = reason;
    } else if (code === 'unauthorized') {
      mayEdit = false;
    } else if (code === 'conflict' && (theirs || known.revision !== mine.base)) {
      // The other version is already here. settle() takes it from there.
    } else {
      // Either it did not get through, or the server knows something we do
      // not. Ask for the current state before trying again: it says which.
      trouble = code === 'conflict' ? null : code === 'write_failed' ? 'not-written' : 'no-answer';
      trusted = false;
      if (code === 'conflict' && failures === 0) {
        failures += 1;
        openFeed();
      } else {
        reopenLater();
      }
    }
    settle();
  }

  // ---- the subscription ----
  function closeFeed(): void {
    feedId += 1;
    closeSubscription?.();
    closeSubscription = null;
    if (reopenTimer !== null) clock.clearTimeout(reopenTimer);
    reopenTimer = null;
    heardFromFeed();
  }

  function heardFromFeed(): void {
    if (silenceTimer !== null) clock.clearTimeout(silenceTimer);
    silenceTimer = null;
  }

  function openFeed(): void {
    closeFeed();
    if (!link) return;
    if (link.notInstalled()) {
      // Saves the round trip, so a dashboard in the browser is painted as fast
      // as it was before Realm knew how to ask.
      onRefused('unknown_command');
      return;
    }
    const id = feedId;
    if (feed !== 'up') feed = 'connecting';
    silenceTimer = clock.setTimeout(() => {
      closeFeed();
      onRefused('timeout');
    }, SILENCE_LIMIT_MS);
    link
      .subscribe((message) => {
        if (id === feedId) onMessage(message);
      })
      .then(
        (close) => {
          // Closed again before it was even open: nobody else will end it.
          if (id === feedId) closeSubscription = close;
          else close();
        },
        (error: unknown) => {
          if (id === feedId) onRefused(errorCode(error));
        },
      );
  }

  function reopenLater(): void {
    if (reopenTimer !== null || !stopWatching) return;
    const wait = RETRY_MS[Math.min(failures, RETRY_MS.length - 1)];
    failures += 1;
    reopenTimer = clock.setTimeout(() => {
      reopenTimer = null;
      openFeed();
      settle();
    }, wait);
  }

  function onRefused(code: string): void {
    heardFromFeed();
    trusted = false;
    if (code === 'unknown_command') {
      feed = 'absent';
      if (place === 'shared') {
        // This device has used the integration before, so it is either still
        // starting or was removed. Its dashboard stays on screen and edits
        // stay here, instead of dropping back to a copy from before the move.
        reopenLater();
      } else {
        place = 'browser';
        mayEdit = true;
        nothingStored = false;
        if (link?.starting()) reopenLater();
      }
    } else {
      feed = 'down';
      reopenLater();
    }
    settle();
  }

  // Forget the subscription without closing it. Ids start over on the next
  // connection, and ending this one there would end somebody else's.
  function forgetConnection(): void {
    closeSubscription = null;
    closeFeed();
    endFlight();
    trusted = false;
  }

  function onLinkUp(): void {
    forgetConnection();
    failures = 0;
    openFeed();
    settle();
  }

  function onLinkDown(): void {
    lostWithTheLink();
    forgetConnection();
    feed = 'down';
    settle();
  }

  // Someone is done, or about to leave: no pause, and no waiting for the next
  // try either.
  function hurry(): void {
    dueAt = clock.now();
    if (reopenTimer !== null) openFeed();
    settle();
  }

  // ---- what the server says ----
  function onMessage(raw: unknown): void {
    const message = raw as Record<string, unknown> | null;
    if (message?.type === 'snapshots') onSnapshots(message.snapshots);
    if (message?.type !== 'dashboard') return;
    heardFromFeed();
    feed = 'up';
    trusted = true;
    if (!isUnsaved()) failures = 0;
    mayEdit = message.can_edit !== false;
    heard = true;
    const revision = typeof message.revision === 'number' ? message.revision : 0;
    if (revision === 0 || message.dashboard == null) {
      unreadable = false;
      onNothingStored();
    } else {
      const doc = readDocument(message.dashboard);
      unreadable = doc === null;
      // The print is of the message as it came. Reading repairs, and a repaired
      // document is no longer the one that was sent: it would count as somebody
      // else's, what is on screen as unsaved, and be sent again, forever.
      if (doc) {
        const print = fingerprint(message.dashboard as DashboardContent);
        onStored({ revision, doc }, print, message.origin === clientId);
      }
    }
    settle();
  }

  function onNothingStored(): void {
    nothingStored = true;
    theirs = null;
    if (place === 'shared') return;
    const doc = current ?? deps.browserDashboard();
    if (!deps.isDefault(doc)) {
      // Someone made this one. It stays in use from the browser until they say.
      place = 'browser';
      return;
    }
    // Nothing anyone would miss. The first edit is simply saved.
    becomeShared();
    current = doc;
    known = { revision: 0, doc };
  }

  function onStored(
    seen: { revision: number; doc: DashboardState },
    print: string,
    announcedAsMine: boolean,
  ): void {
    nothingStored = false;
    if (place !== 'shared') {
      // The browser's own dashboard is safe in its own key, so nothing here
      // stands against showing this one. Not while someone is editing, though.
      theirs = seen;
      return;
    }
    if (announcedAsMine || sent.includes(print)) {
      // Our own save coming back. A late echo of an older one says nothing new.
      if (seen.revision <= known.revision && announcedAsMine) return;
      const landed = flight !== null && flight.print === print;
      // Same content. Our own object keeps later comparisons cheap.
      known = landed ? { revision: seen.revision, doc: flight!.doc } : seen;
      theirs = null;
      if (landed) flight!.confirmed = true;
      sent = flight && !flight.confirmed ? [flight.print] : [];
      trouble = null;
      hangUps = 0;
      remember();
      return;
    }
    // Compared for being different, not for being higher: a restored backup
    // brings an older revision back. The same number with other content means
    // the count started over.
    const isNews =
      seen.revision !== known.revision || (known.doc !== null && !sameContent(seen.doc, known.doc));
    if (isNews) {
      theirs = seen;
      rememberUnsent();
    } else {
      known = seen;
      theirs = null;
      remember();
    }
  }

  // ---- snapshots ----
  function onSnapshots(list: unknown): void {
    storedSnapshots = parseSnapshots(list);
    if (place === 'shared') resetSnapshots();
  }

  function resetSnapshots(): void {
    shownSnapshots = storedSnapshots;
    deps.showSnapshots(shownSnapshots);
  }

  const copyOf = (doc: DashboardState, name: string): LayoutSnapshot => ({
    id: uid(),
    name,
    createdAt: new Date(clock.now()).toISOString(),
    state: doc,
  });

  const forServer = (snapshot: LayoutSnapshot): SharedSnapshot =>
    wellFormed({ ...snapshot, state: contentOf(snapshot.state) });

  function request(run: (link: SyncLink) => Promise<unknown>): Promise<void> {
    return new Promise((resolve, reject) => {
      if (!link || feed !== 'up') {
        reject({ code: 'offline' });
        return;
      }
      const limit = clock.setTimeout(() => reject({ code: 'timeout' }), ANSWER_LIMIT_MS);
      run(link).then(
        () => {
          clock.clearTimeout(limit);
          resolve();
        },
        (error: unknown) => {
          clock.clearTimeout(limit);
          reject(error as Error);
        },
      );
    });
  }

  // Where the copy ended up. Null when it exists nowhere.
  async function keep(snapshot: LayoutSnapshot): Promise<'shared' | 'browser' | null> {
    try {
      const wire = forServer(snapshot);
      if (sizeInBytes(wire.state) > MAX_BYTES) throw { code: 'too_large' };
      await request((to) => to.saveSnapshot(wire));
      return 'shared';
    } catch (error) {
      if (!cache.keepCopy(snapshot)) return null;
      deps.notify({ type: 'snapshot-kept-here', code: errorCode(error) });
      return 'browser';
    }
  }

  // ---- outside ----
  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    isShared: () => place === 'shared',
    document: () => current,
    snapshots: () => shownSnapshots,
    waiting: () => theirs?.doc ?? null,

    connect: (next, { expected = false, mayEdit: allowed } = {}) => {
      stopWatching?.();
      closeFeed();
      link = next;
      trusted = false;
      if (allowed !== undefined && !heard && place !== 'browser') mayEdit = allowed;
      if (place === 'unknown' && (next || expected)) {
        const saved = cache.loadKnown();
        // Someone who may not edit has nothing to send. Edits an administrator
        // left on this device wait for the administrator.
        const unsent = mayEdit ? cache.takeUnsent() : null;
        if (unsent) {
          place = 'shared';
          current = unsent.doc;
          sent = unsent.sent;
          known = saved?.revision === unsent.base ? saved : { revision: unsent.base, doc: null };
        } else if (saved) {
          place = 'shared';
          current = saved.doc;
          known = saved;
        }
      }
      if (!next) {
        stopWatching = null;
        feed = expected ? 'connecting' : 'absent';
        if (!expected && place === 'unknown') place = 'browser';
      } else {
        stopWatching = next.watch({ up: onLinkUp, down: onLinkDown });
        failures = 0;
        if (next.connected()) {
          feed = 'connecting';
          openFeed();
        } else {
          feed = 'down';
        }
      }
      settle();
    },

    disconnect: () => {
      hurry();
      stopWatching?.();
      stopWatching = null;
      closeFeed();
      feed = 'closed';
      publish();
    },

    edit: (edited) => {
      const doc = wellFormed(edited);
      const changed = !current || !sameContent(current, doc);
      current = doc;
      if (!changed || place !== 'shared') return;
      if (refusal !== 'outdated') refusal = null;
      dueAt = clock.now() + SAVE_DELAY_MS;
      rememberUnsent();
      settle();
    },

    editSnapshots: (next) => {
      if (place !== 'shared') return;
      const before = shownSnapshots;
      shownSnapshots = next;
      const failedToChange = (error: unknown): void => {
        resetSnapshots();
        deps.notify({ type: 'snapshot-unchanged', code: errorCode(error) });
      };
      for (const snapshot of next) {
        const old = before.find((s) => s.id === snapshot.id);
        if (!old) {
          void keep(snapshot).then((where) => {
            if (where === null) deps.notify({ type: 'snapshot-unchanged', code: 'no-room' });
            // Not in Home Assistant's list, so not in this one either.
            if (where !== 'shared') resetSnapshots();
          });
        } else if (old.name !== snapshot.name) {
          request((to) => to.renameSnapshot(snapshot.id, wellFormed(snapshot.name))).catch(failedToChange);
        }
      }
      for (const old of before) {
        if (!next.some((s) => s.id === old.id)) {
          request((to) => to.deleteSnapshot(old.id)).catch(failedToChange);
        }
      }
    },

    setEditing: (on) => {
      if (editing === on) return;
      editing = on;
      if (on) settle();
      else hurry();
    },

    flush: hurry,

    integrationLoaded: () => {
      if (feed !== 'absent' || !stopWatching) return;
      failures = 0;
      openFeed();
      settle();
    },

    moveToHomeAssistant: () => {
      if (!canMove()) return;
      current ??= deps.browserDashboard();
      becomeShared();
      known = { revision: 0, doc: null };
      moving = true;
      dueAt = clock.now();
      rememberUnsent();
      settle();
    },

    showNewer: () => {
      if (theirs && !isUnsaved()) adopt(theirs);
      settle();
    },

    resolveConflict: async (use) => {
      if (phaseOf() !== 'conflict' || !theirs || !current || resolving) return;
      const other = theirs;
      const mine = current;
      resolving = true;
      publish();
      // The loser is safe before anything is replaced.
      const kept = await keep(
        use === 'mine'
          ? copyOf(other.doc, 'Other version, replaced by mine')
          : copyOf(mine, 'My version, replaced by the other one'),
      );
      resolving = false;
      if (!kept) {
        deps.notify({ type: 'no-copy' });
      } else if (use === 'mine') {
        // If yet another version came in meanwhile, `theirs` is that one, it
        // has not been kept, and it gets its own question.
        known = other;
        if (theirs === other) theirs = null;
        dueAt = clock.now();
        remember();
      } else if (theirs && sameContent(current, mine)) {
        adopt(theirs);
      }
      settle();
    },
  };
}
