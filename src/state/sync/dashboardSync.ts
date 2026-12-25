// Ties the dashboard store, the sync engine and Home Assistant together.
//
// The store saves through the DashboardStorage interface and does not know
// what is behind it. That is the whole trick: `storage` below sends each write
// either to the browser's own keys, as before Home Assistant came into it, or
// to the engine.
//
// One of these lives as long as the page does, like the store. The
// <realm-panel> element comes and goes when someone opens and closes the
// panel, and an edit made just before closing still has to get out.

import type { StoreApi } from 'zustand/vanilla';
import type { HassConnection, HassLike } from '../../types';
import type { DashboardStore } from '../dashboardStore';
import { parseSnapshots, type DashboardState, type LayoutSnapshot } from '../model';
import type { DashboardStorage } from '../storage';
import { readDocument, sameContent } from './content';
import type { DeviceCache } from './deviceCache';
import { BROWSER_COPY, createSyncEngine, type SyncClock, type SyncEngine, type SyncNotice } from './engine';
import { connectionOf, createHassLink } from './hassLink';

// A version that exists in this browser and not in Home Assistant.
export interface BrowserCopy {
  id: string;
  name: string;
  // Null when nobody wrote down when it was made.
  createdAt: string | null;
  state: DashboardState;
}

export interface DashboardSync {
  engine: SyncEngine;
  storage: DashboardStorage;
  attachStore(store: StoreApi<DashboardStore>): void;
  // expected: this page is Home Assistant's, so a hass object is on its way
  // even if it is not there yet.
  mount(element: object, expected: boolean): void;
  unmount(element: object): void;
  setHass(hass: HassLike | null): void;
  // Everything this browser holds that is not in `shared`, Home Assistant's list.
  browserCopies(shared: LayoutSnapshot[]): BrowserCopy[];
}

export interface DashboardSyncOptions {
  // The browser's own keys, realm:layout:*.
  local: DashboardStorage;
  cache: DeviceCache;
  clock: SyncClock;
  clientId: string;
  makeDefault: () => DashboardState;
  isDefault: (doc: DashboardState) => boolean;
  notify: (notice: SyncNotice) => void;
}

export function createDashboardSync(options: DashboardSyncOptions): DashboardSync {
  const { local, cache } = options;
  let store: StoreApi<DashboardStore> | null = null;

  const engine = createSyncEngine({
    clock: options.clock,
    cache,
    clientId: options.clientId,
    browserDashboard: () => readDocument(local.loadState()) ?? options.makeDefault(),
    isDefault: options.isDefault,
    // Before the store exists there is nothing on screen. It asks for the
    // document through storage.loadState when it is made.
    show: (doc) => store?.getState().actions.replaceDocument(doc),
    showSnapshots: (list) => store?.getState().actions.replaceSnapshots(list),
    notify: options.notify,
  });

  const storage: DashboardStorage = {
    loadState: () => {
      const doc = engine.isShared() ? engine.document() : null;
      return doc ? { ...doc, activeTabId: cache.loadOpenTab() ?? doc.activeTabId } : local.loadState();
    },
    saveState: (doc) => {
      if (engine.isShared()) cache.saveOpenTab(doc.activeTabId);
      else local.saveState(doc);
      engine.edit(doc);
    },
    loadSnapshots: () => (engine.isShared() ? engine.snapshots() : local.loadSnapshots()),
    saveSnapshots: (list) => {
      if (engine.isShared()) engine.editSnapshots(list);
      else local.saveSnapshots(list);
    },
    backupUnreadable: (raw) => local.backupUnreadable(raw),
  };

  // ---- the element and its hass ----
  const mounted = new Set<object>();
  let hass: HassLike | null = null;
  let expected = false;
  // The list object of hass.config.components that was last looked at.
  let components: string[] | undefined;
  // What the engine is connected with. Undefined: not connected.
  let connection: HassConnection | null | undefined;

  function connect(): void {
    connection = connectionOf(hass);
    engine.connect(connection ? createHassLink(connection, () => hass) : null, {
      expected: hass === null && expected,
      mayEdit: hass?.user?.is_admin,
    });
  }

  // The browser's own "leave this page?", for edits that are nowhere but in this
  // page. As long as the page lives and not the element, and only while there is
  // something to lose: a page that listens to beforeunload all the time cannot
  // be kept in the browser's back and forward cache.
  let warning = false;
  const warn = (event: Event): void => event.preventDefault();
  engine.subscribe(() => {
    const { unsaved, keepsEdits } = engine.getState();
    const needed = unsaved && !keepsEdits;
    if (needed === warning) return;
    warning = needed;
    if (needed) window.addEventListener('beforeunload', warn);
    else window.removeEventListener('beforeunload', warn);
  });

  // A phone may never give the page another moment after it is hidden.
  const onVisibility = (): void => {
    if (document.visibilityState === 'hidden') engine.flush();
  };

  return {
    engine,
    storage,

    attachStore: (next) => {
      store = next;
      engine.setEditing(next.getState().isEditing);
      next.subscribe((now, before) => {
        if (now.isEditing !== before.isEditing) engine.setEditing(now.isEditing);
      });
    },

    mount: (element, isExpected) => {
      mounted.add(element);
      if (mounted.size > 1) return;
      expected = isExpected;
      document.addEventListener('visibilitychange', onVisibility);
      window.addEventListener('pagehide', engine.flush);
      connect();
    },

    unmount: (element) => {
      if (!mounted.delete(element) || mounted.size > 0) return;
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', engine.flush);
      connection = undefined;
      engine.disconnect();
    },

    // Called on every state change in the house, so it has to be cheap.
    setHass: (next) => {
      const first = hass === null && next !== null;
      hass = next;
      if (mounted.size === 0) return;
      if (connectionOf(next) !== connection || (first && expected)) connect();
      // Someone set Realm up while this page was open, or Home Assistant got to
      // it after a restart. No need to wait for the next try or a reload.
      if (next?.config?.components !== components) {
        const had = components?.includes('realm');
        components = next?.config?.components;
        if (!had && components?.includes('realm')) engine.integrationLoaded();
      }
    },

    browserCopies: (shared) => {
      if (!engine.isShared()) return [];
      const current = engine.document();
      const isCurrent = (doc: DashboardState) => current !== null && sameContent(doc, current);
      const copies: BrowserCopy[] = [];
      const dashboard = readDocument(local.loadState());
      if (dashboard && !options.isDefault(dashboard) && !isCurrent(dashboard)) {
        copies.push({
          id: BROWSER_COPY,
          name: 'Dashboard from this browser',
          createdAt: null,
          state: dashboard,
        });
      }
      const saved = [
        // Edits another window left behind often got there in the end.
        ...cache.loadCopies().filter((copy) => !isCurrent(copy.state)),
        ...parseSnapshots(local.loadSnapshots()),
      ];
      return [...copies, ...saved.filter((copy) => !shared.some((s) => s.id === copy.id))];
    },
  };
}
