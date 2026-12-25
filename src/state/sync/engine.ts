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
import { isAutomatic, parseSnapshots } from '../model';
import { uid } from '../../hass/uid';
import {
  contentOf,
  fingerprint,
  readDocument,
  sameContent,
  shapeFingerprint,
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
  // Unsaved edits survive a reload. False when this browser's storage is full
  // or blocked: they are only in memory then, and gone when the page closes.
  keepsEdits: boolean;
  canEdit: boolean;
  // The dashboard is only in this browser and could move to Home Assistant.
  canMove: boolean;
  // It is on its way there, or waits for the connection to go. Until it has
  // arrived it is still the browser's.
  moving: boolean;
  // Someone else's version is waiting, and nothing here stands against it.
  newerWaiting: boolean;
  // Someone moved another dashboard to Home Assistant while this one, which is
  // only in this browser, is being edited.
  sharedWaiting: boolean;
  // This screen had another dashboard before the shared one took its place, and
  // nobody has read the message about it yet: the id of the copy that is kept
  // (see DashboardSync.browserCopies).
  swapped: string | null;
  // Changes when a different version is waiting. Lets the UI tell two
  // conflicts in a row apart.
  theirRevision: number | null;
  // An answer to a conflict is being carried out.
  resolving: boolean;
  problem: SyncProblem | null;
}

// The dashboard this browser had before Home Assistant came into it, among the
// copies it keeps.
export const BROWSER_COPY = 'browser-dashboard';

export type SyncNotice =
  | { type: 'moved' }
  // The move was refused, and the dashboard is still only in this browser.
  | { type: 'not-moved'; code: string }
  // Edits of someone who may not make any (more) became a copy.
  | { type: 'set-aside' }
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
  // The version the edits here build on. Null when that is not known any more.
  base(): DashboardState | null;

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
  // Somebody has read that their dashboard was swapped for the shared one.
  dismissSwapped(): void;
  resolveConflict(use: 'mine' | 'theirs'): Promise<void>;
}

interface Version {
  revision: number;
  // Null: this device knows the revision its edits build on, but no longer
  // what was in it. Everything counts as unsaved then.
  doc: DashboardState | null;
  // The fingerprint of what was in it, for when only that is left.
  print?: string;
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
  // The last answer was that there is no Realm in Home Assistant. Nothing is
  // said about the connection then: it is none of this dashboard's business.
  let withoutRealm = false;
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
  let swapped: string | null = null;
  // The last attempt to write anything down on this device worked.
  let deviceStores = true;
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

  // Two people pressed Create on the same house at the same moment. Every pane is the same
  // and only the ids are not, so there is nothing to choose between.
  //
  // Notes to self: whoever is editing hears nothing about it, and gets the other ids after Done.
  // Until then the version waits like any other, and the next edit makes it a question. I had it
  // count as stored at once, and Undo then took the other person's dashboard out for everybody.
  const isTwin = (doc: DashboardState): boolean =>
    place === 'shared' &&
    current !== null &&
    current.tabs.length === doc.tabs.length &&
    shapeFingerprint(current) === shapeFingerprint(doc);

  // Only this browser has it, and Home Assistant has room for it. Also true
  // when Home Assistant lost a dashboard this device still remembers.
  const canMove = (): boolean =>
    nothingStored && mayEdit && (place === 'browser' || (place === 'shared' && known.revision > 0));

  function phaseOf(unsaved: boolean): SyncPhase {
    if (place === 'unknown') return 'connecting';
    if (!mayEdit || unreadable) return 'view-only';
    if (place === 'browser' || canMove()) return 'local';
    if (theirs && !flight && unsaved) return 'conflict';
    if (feed === 'down' || feed === 'absent') return 'offline';
    if (flight) return 'saving';
    if (feed === 'connecting') return 'connecting';
    return unsaved ? 'dirty' : 'saved';
  }

  function problemOf(): SyncProblem | null {
    if (unreadable) return 'outdated';
    if (refusal) return refusal;
    if (place === 'browser' && withoutRealm && !moving) return null;
    if (feed === 'down') return link?.connected() ? 'no-answer' : 'offline';
    if (feed === 'absent' && (place === 'shared' || moving)) return 'missing';
    return trouble;
  }

  // What is said about it. A twin that waits is this dashboard, and it is stored.
  const saysUnsaved = (): boolean => isUnsaved() && !(theirs && isTwin(theirs.doc));

  const snapshotState = (unsaved = saysUnsaved()): SyncState => ({
    phase: phaseOf(unsaved),
    ready: place !== 'unknown',
    shared: place === 'shared',
    unsaved,
    keepsEdits: deviceStores,
    canEdit: mayEdit && !unreadable,
    canMove: canMove() && !moving,
    moving,
    newerWaiting: theirs !== null && place === 'shared' && !isUnsaved(),
    sharedWaiting: theirs !== null && place === 'browser',
    swapped,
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
    if (known.revision > 0 && known.doc) {
      deviceStores = cache.saveKnown({ revision: known.revision, doc: known.doc });
    }
    rememberUnsent();
  }

  function rememberUnsent(): void {
    if (current && isUnsaved()) {
      // Once for each version, and not for every letter somebody types.
      if (known.doc) known.print ??= fingerprint(known.doc);
      const basePrint = known.print;
      deviceStores = cache.saveUnsent({ base: known.revision, basePrint, doc: current, sent });
    } else cache.clearUnsent();
  }

  // ---- the one place that acts ----
  function settle(): void {
    if (theirs && !flight) {
      if (place === 'shared' && current && sameContent(theirs.doc, current)) {
        // Both sides ended up with the same dashboard.
        known = theirs;
        theirs = null;
        remember();
      } else if (!editing && (!isUnsaved() || isTwin(theirs.doc))) {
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
    if (place !== 'shared') {
      const own = current ?? deps.browserDashboard();
      if (!deps.isDefault(own) && !sameContent(own, version.doc)) tellSwapped(BROWSER_COPY);
    }
    // First, so that what is shown next is not written to the browser's copy.
    becomeShared();
    known = version;
    current = version.doc;
    theirs = null;
    refusal = null;
    trouble = null;
    remember();
    deps.show(version.doc);
  }

  // Once for each copy. It stays until somebody has read it, also through a
  // reload: the screen it is on may be a tablet nobody is looking at.
  function tellSwapped(copy: string): void {
    if (cache.loadSwapped()?.copy === copy) return;
    swapped = copy;
    cache.saveSwapped({ copy, seen: false });
  }

  // Home Assistant comes with a dashboard that does not build on the one this
  // device knows. It lost that one and somebody has started over, or an older
  // backup was put back. Either way this may be the last copy.
  function keepLost(wasOffered: boolean): void {
    if (!known.doc || deps.isDefault(known.doc)) return;
    const copy = copyOf(known.doc, 'Replaced in Home Assistant');
    if (!cache.keepCopy(copy)) {
      // Nowhere to put it. As something unsaved it becomes a question, and the
      // answer keeps whatever loses.
      known = { revision: 0, doc: null };
    } else if (wasOffered) {
      // This screen was offering to put it back, and that is gone now. After a
      // backup nobody has to be told, somebody did that on purpose.
      tellSwapped(copy.id);
    }
  }

  // Edits from someone who is not allowed to make any (more). They cannot be
  // sent and must not stay on screen as if they were real, so they become a
  // copy an administrator can find in this browser.
  function setAside(): void {
    const next = theirs ?? (known.doc ? { revision: known.revision, doc: known.doc } : null);
    if (!next || !current) return;
    if (!cache.keepCopy(copyOf(current, 'Changes that were never saved'))) return;
    adopt(next);
    deps.notify({ type: 'set-aside' });
  }

  // ---- moving the dashboard to Home Assistant ----
  // Written down as well: "when the connection is back" has to be true after a
  // reload too, and the page that comes then has to know its own save.
  function setMoving(on: boolean): void {
    moving = on;
    if (on) cache.saveMove(sent);
    else cache.clearMove();
  }

  // For an answer that will not change by itself. The offer comes back.
  function stopMoving(code: string): void {
    setMoving(false);
    sent = [];
    trouble = null;
    deps.notify({ type: 'not-moved', code });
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
      (moving ? nothingStored : !canMove() && isUnsaved());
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
      if (moving) stopMoving('too_large');
      else refusal = 'too-large';
      return;
    }
    const mine: Flight = {
      doc,
      base: moving ? 0 : known.revision,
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
    if (moving) cache.saveMove(sent);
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
      if (moving) stopMoving('invalid_format');
      else refusal = 'invalid';
      return;
    }
    trouble = 'no-answer';
    notBefore = clock.now() + RETRY_MS[hangUps - 2];
  }

  function saveAnswered(mine: Flight, answer: { revision: number }): void {
    endFlight();
    if (moving) arrive(true);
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
    remember();
    settle();
  }

  // The move is over, because Home Assistant has a dashboard now. Ours, or that
  // of someone who was faster, and then there are two that somebody wants.
  // Nothing on this device builds on what is stored there yet.
  function arrive(isOurs: boolean): void {
    setMoving(false);
    becomeShared();
    known = { revision: 0, doc: null };
    if (isOurs) deps.notify({ type: 'moved' });
  }

  function saveFailed(mine: Flight, code: string): void {
    endFlight();
    if (mine.confirmed) {
      // Announced to everyone, so it is stored, whatever happened to the answer.
      settle();
      return;
    }
    const reason = REFUSALS[code];
    if (code === 'unauthorized') mayEdit = false;
    if (moving && (reason || code === 'unauthorized' || code === 'write_failed')) {
      // Somebody pressed a button and is waiting to hear how it went.
      stopMoving(code);
    } else if (reason) {
      sent = sent.filter((print) => print !== mine.print);
      refusal = reason;
    } else if (code === 'unauthorized') {
      // settle() sets the edits aside.
    } else if (code === 'conflict' && (theirs || (!moving && known.revision !== mine.base))) {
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
    // While trying again `feed` stays what it was. The reason somebody reads on
    // screen would make way for "connecting" at every try, and come back.
    const id = feedId;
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
      if (place === 'shared' || (moving && !link?.notInstalled())) {
        // This device has used the integration before, so it is either still
        // starting or was removed. Its dashboard stays on screen and edits
        // stay here, instead of dropping back to a copy from before the move.
        reopenLater();
      } else {
        if (moving) stopMoving('missing');
        place = 'browser';
        mayEdit = true;
        nothingStored = false;
        withoutRealm = true;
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
    feed = 'connecting';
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
    withoutRealm = false;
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
    if (place === 'shared' || moving) return;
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
    const wasLost = nothingStored;
    nothingStored = false;
    const isOurs = announcedAsMine || sent.includes(print);
    if (moving) arrive(isOurs);
    if (place !== 'shared') {
      // The browser's own dashboard is safe in its own key, so nothing here
      // stands against showing this one. Not while someone is editing, though.
      theirs = seen;
      return;
    }
    if (isOurs) {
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
    // Another number with the same content is news as well, and stays a question when there is
    // something unsaved here. It looks as if nobody had done anything. But a save of this page
    // whose answer was lost may have been stored in between, and somebody took it out again.
    const isOther = known.doc
      ? !sameContent(seen.doc, known.doc)
      : known.print !== undefined && fingerprint(seen.doc) !== known.print;
    const isNews = seen.revision !== known.revision || isOther;
    if (isNews) {
      const isNext = !wasLost && seen.revision >= known.revision;
      if (!isNext && !isUnsaved() && !sameContent(seen.doc, current!)) keepLost(wasLost);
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
      // Nobody asked for the one that is made before an edit, so nobody is told where it
      // went. That the edit itself is not saved is said already.
      if (!isAutomatic(snapshot)) {
        deps.notify({ type: 'snapshot-kept-here', code: errorCode(error) });
      }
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
    base: () => known.doc,

    connect: (next, { expected = false, mayEdit: allowed } = {}) => {
      stopWatching?.();
      closeFeed();
      link = next;
      trusted = false;
      if (allowed !== undefined && !heard && place !== 'browser') mayEdit = allowed;
      if (place === 'unknown' && (next || expected)) {
        const told = cache.loadSwapped();
        swapped = told && !told.seen ? told.copy : null;
        const saved = cache.loadKnown();
        // Someone who may not edit has nothing to send. Edits an administrator
        // left on this device wait for the administrator.
        const unsent = mayEdit ? cache.takeUnsent() : null;
        const move = mayEdit ? cache.loadMove() : null;
        if (unsent) {
          place = 'shared';
          current = unsent.doc;
          sent = unsent.sent;
          // Another window can have written a dashboard with the same number and other content.
          const print = unsent.basePrint;
          const isBase =
            saved?.revision === unsent.base && (print === undefined || fingerprint(saved.doc) === print);
          known = isBase ? saved : { revision: unsent.base, doc: null, print };
        } else if (saved) {
          place = 'shared';
          current = saved.doc;
          known = saved;
        } else if (move) {
          place = 'browser';
          current = deps.browserDashboard();
        }
        if (move) {
          // As far as this device knew. The first message says whether it still
          // is so, and nothing is sent before that.
          nothingStored = true;
          moving = true;
          sent = [...sent, ...move];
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
      const add = async (snapshot: LayoutSnapshot): Promise<void> => {
        const where = await keep(snapshot);
        if (where === null && !isAutomatic(snapshot)) {
          deps.notify({ type: 'snapshot-unchanged', code: 'no-room' });
        }
        // Not in Home Assistant's list, so not in this one either.
        if (where !== 'shared') resetSnapshots();
      };
      const gone = before.filter((old) => !next.some((s) => s.id === old.id));
      const fresh = next.filter((snapshot) => !before.some((s) => s.id === snapshot.id));
      // An automatic one goes because a newer one comes. Nobody asked for either, so nobody
      // hears about it when that fails: another device may have taken it out first. And it
      // goes first, or with 50 in the list the new one is refused and the old one is lost.
      const making = gone
        .filter((old) => isAutomatic(old) && fresh.some(isAutomatic))
        .map((old) => request((to) => to.deleteSnapshot(old.id)).catch(() => {}));
      for (const snapshot of fresh) {
        if (making.length === 0) void add(snapshot);
        else void Promise.all(making).then(() => add(snapshot));
      }
      for (const snapshot of next) {
        const old = before.find((s) => s.id === snapshot.id);
        if (old && old.name !== snapshot.name) {
          request((to) => to.renameSnapshot(snapshot.id, wellFormed(snapshot.name))).catch(failedToChange);
        }
      }
      for (const old of gone) {
        if (isAutomatic(old) && fresh.some(isAutomatic)) continue;
        request((to) => to.deleteSnapshot(old.id)).catch(failedToChange);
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
      if (!canMove() || moving) return;
      current ??= deps.browserDashboard();
      setMoving(true);
      dueAt = clock.now();
      settle();
    },

    showNewer: () => {
      if (theirs && !isUnsaved()) adopt(theirs);
      settle();
    },

    dismissSwapped: () => {
      if (!swapped) return;
      cache.saveSwapped({ copy: swapped, seen: true });
      swapped = null;
      publish();
    },

    resolveConflict: async (use) => {
      if (phaseOf(saysUnsaved()) !== 'conflict' || !theirs || !current || resolving) return;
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
