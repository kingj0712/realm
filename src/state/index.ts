// React bindings for the dashboard store.
//
// Components subscribe with narrow selectors (useDashboard(s => ...)) so a
// change to one thing (say, the selected tile) only re-renders the
// components that read it. Event handlers that just need the current value
// should read getDashboardStore().getState() instead of subscribing.

import { useSyncExternalStore } from 'react';
import { useStore } from 'zustand';
import type { StoreApi } from 'zustand/vanilla';
import { pushToast } from '../components/toasts';
import { noticeToast, repairedToast } from '../edit/storageCopy';
import { uid } from '../hass/uid';
import { createDashboardStore, type DashboardActions, type DashboardStore } from './dashboardStore';
import { freshDefault, isShippedDefault, withoutOldDefaults } from './defaults';
import { activeTabOf, type Tab } from './model';
import { localDashboardStorage } from './storage';
import { createDashboardSync } from './sync/dashboardSync';
import { createDeviceCache } from './sync/deviceCache';
import type { SyncState } from './sync/engine';

let instance: StoreApi<DashboardStore> | null = null;

// Keeps the store in step with Home Assistant. main.tsx tells it when the
// panel is opened and closed and hands it `hass`. Without either of those the
// dashboard lives in this browser.
const pageId = uid();
export const dashboardSync = createDashboardSync({
  local: withoutOldDefaults(localDashboardStorage),
  cache: createDeviceCache(() => window.localStorage, pageId),
  clock: {
    now: () => Date.now(),
    setTimeout: (run, ms) => window.setTimeout(run, ms),
    clearTimeout: (timer) => window.clearTimeout(timer as number),
  },
  clientId: pageId,
  makeDefault: freshDefault,
  isDefault: isShippedDefault,
  notify: (notice) => pushToast(noticeToast(notice)),
});

// Created on first use rather than at import time: loading reads storage and
// builds sample layouts, which needs every module (tile registry included)
// to have finished evaluating.
export function getDashboardStore(): StoreApi<DashboardStore> {
  if (!instance) {
    instance = createDashboardStore({
      storage: dashboardSync.storage,
      makeDefault: freshDefault,
      onRepaired: (moved, snapshot) => pushToast(repairedToast(moved, snapshot)),
    });
    dashboardSync.attachStore(instance);
  }
  return instance;
}

export function useDashboard<T>(selector: (state: DashboardStore) => T): T {
  return useStore(getDashboardStore(), selector);
}

// Actions never change identity, so this never causes a re-render.
export const useDashboardActions = (): DashboardActions => useDashboard((s) => s.actions);
export const useTabs = (): Tab[] => useDashboard((s) => s.history.present.tabs);
export const useActiveTab = (): Tab => useDashboard((s) => activeTabOf(s.history.present));
// Edit mode is on, and this person may change the dashboard. Someone can lose
// that right with the toolbar open; only the toolbar itself looks at the bare
// flag then, to say so.
export const useIsEditing = (): boolean => {
  const editing = useDashboard((s) => s.isEditing);
  return useSyncState((s) => s.canEdit) && editing;
};

// Where the dashboard is stored and how that is going. Select one field, so a
// save does not re-render things that only ask who may edit.
export function useSyncState<T>(selector: (state: SyncState) => T): T {
  return useSyncExternalStore(dashboardSync.engine.subscribe, () =>
    selector(dashboardSync.engine.getState()),
  );
}
export const useCanEdit = (): boolean => useSyncState((s) => s.canEdit);

export { isUntouchedShowcase } from './defaults';
export { activeTabOf, serialize, LAYOUT_VERSION } from './model';
export type { DashboardState, LayoutSnapshot, Tab } from './model';
export type { DashboardActions, DashboardStore, NewTileSpec, TilePatch } from './dashboardStore';
export type { BrowserCopy } from './sync/dashboardSync';
export type { SyncState } from './sync/engine';
