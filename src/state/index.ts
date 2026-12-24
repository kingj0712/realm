// React bindings for the dashboard store.
//
// Components subscribe with narrow selectors (useDashboard(s => ...)) so a
// change to one thing (say, the selected tile) only re-renders the
// components that read it. Event handlers that just need the current value
// should read getDashboardStore().getState() instead of subscribing.

import { useStore } from 'zustand';
import type { StoreApi } from 'zustand/vanilla';
import { createDashboardStore, type DashboardActions, type DashboardStore } from './dashboardStore';
import { freshDefault } from './defaults';
import { activeTabOf, type DashboardState, type Tab } from './model';
import { localDashboardStorage } from './storage';

let instance: StoreApi<DashboardStore> | null = null;

// Created on first use rather than at import time: loading reads storage and
// builds sample layouts, which needs every module (tile registry included)
// to have finished evaluating.
export function getDashboardStore(): StoreApi<DashboardStore> {
  instance ??= createDashboardStore({ storage: localDashboardStorage, makeDefault: freshDefault });
  return instance;
}

export function useDashboard<T>(selector: (state: DashboardStore) => T): T {
  return useStore(getDashboardStore(), selector);
}

// Actions never change identity, so this never causes a re-render.
export const useDashboardActions = (): DashboardActions => useDashboard((s) => s.actions);
export const useDashboardDoc = (): DashboardState => useDashboard((s) => s.history.present);
export const useTabs = (): Tab[] => useDashboard((s) => s.history.present.tabs);
export const useActiveTab = (): Tab => useDashboard((s) => activeTabOf(s.history.present));
export const useIsEditing = (): boolean => useDashboard((s) => s.isEditing);
export const useSelectedTileId = (): string | null => useDashboard((s) => s.selectedTileId);
export const useCanUndo = (): boolean => useDashboard((s) => s.history.past.length > 0);
export const useCanRedo = (): boolean => useDashboard((s) => s.history.future.length > 0);

export { activeTabOf, serialize, LAYOUT_VERSION } from './model';
export type { DashboardState, LayoutSnapshot, Tab } from './model';
export type { DashboardActions, DashboardStore, NewTileSpec, TilePatch } from './dashboardStore';
