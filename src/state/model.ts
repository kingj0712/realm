// Saved dashboard document: shape, version handling, validation, repair.
// Pure functions only (no React, no storage, no tile registry) so this file
// is cheap to unit test and safe to import from anywhere.

import type { LayoutItem } from '../edit/types';
import { CANONICAL_COLS, repairLayout } from '../layout/grid';
import { uid } from '../hass/uid';

// v5: tabs with items. v4 has the same shape; v3 was a single items array.
export const LAYOUT_VERSION = 5;

export interface Tab {
  id: string;
  name: string;
  items: LayoutItem[];
  alarmEntities?: string[];
}

export interface DashboardState {
  version: number;
  tabs: Tab[];
  activeTabId: string;
}

export interface LayoutSnapshot {
  id: string;
  name: string;
  createdAt: string;
  state: DashboardState;
}

// The snapshot Realm makes by itself when somebody starts to change things. The newest
// few are kept, wherever snapshots are: they come without being asked for, so they have
// to go without being asked for. One that got a name of its own stays.
//
// Notes to self: it is known by its id and not by its name. "Before edit" is what somebody
// would call one of their own, and that one went with the fifth edit after it. The id and
// not a field: Home Assistant keeps a snapshot as it is, and an older Realm shows it.
export const BEFORE_EDIT = 'Before edit';
const AUTOMATIC = 'before-edit-';
const BEFORE_EDIT_KEPT = 5;
export const automaticId = (): string => AUTOMATIC + uid();
export const isAutomatic = ({ id, name }: Pick<LayoutSnapshot, 'id' | 'name'>): boolean =>
  id.startsWith(AUTOMATIC) && name === BEFORE_EDIT;
export function withoutOldEdits(snapshots: readonly LayoutSnapshot[]): LayoutSnapshot[] {
  let left = BEFORE_EDIT_KEPT;
  return snapshots.filter((s) => !isAutomatic(s) || left-- > 0);
}

export function activeTabOf(state: DashboardState): Tab {
  return state.tabs.find((t) => t.id === state.activeTabId) ?? state.tabs[0];
}

export function isLayoutItem(value: unknown): value is LayoutItem {
  const item = value as LayoutItem;
  return (
    !!item &&
    typeof item.id === 'string' &&
    typeof item.type === 'string' &&
    typeof item.x === 'number' &&
    typeof item.y === 'number' &&
    typeof item.w === 'number' &&
    typeof item.h === 'number' &&
    typeof item.props === 'object' &&
    item.props !== null
  );
}

// strict: throw on anything malformed (imports, so the user sees why).
// lenient: drop malformed tabs/tiles and keep the rest (startup load, so one
// bad tile can't cost someone their whole dashboard).
function normalizeTabs(rawTabs: unknown[], strict: boolean): Tab[] {
  const tabs: Tab[] = [];
  rawTabs.forEach((value, index) => {
    const tab = value as Partial<Tab> | null;
    if (!tab || typeof tab.id !== 'string' || typeof tab.name !== 'string' || !Array.isArray(tab.items)) {
      if (strict) throw new Error(`Tab ${index + 1} is not valid.`);
      return;
    }
    if (strict && !tab.items.every(isLayoutItem)) {
      throw new Error(`Tab ${tab.name} contains an invalid pane.`);
    }
    tabs.push({
      id: tab.id,
      name: tab.name,
      items: tab.items.filter(isLayoutItem),
      alarmEntities: Array.isArray(tab.alarmEntities)
        ? tab.alarmEntities.filter((id): id is string => typeof id === 'string')
        : [],
    });
  });
  return tabs;
}

// Bring any saved document we understand up to the current version.
// Returns null for "nothing usable here" so the caller can fall back to the
// default dashboard. In strict mode a damaged document throws instead, with
// a message the import UI can show.
export function migrate(raw: unknown, { strict = false }: { strict?: boolean } = {}): DashboardState | null {
  if (!raw || typeof raw !== 'object') return null;
  const doc = raw as { version?: unknown; tabs?: unknown; activeTabId?: unknown; items?: unknown };

  // v3: one layout, no tabs. Wrap it into a single tab.
  if (doc.version === 3 && Array.isArray(doc.items)) {
    const tab: Tab = {
      id: uid(),
      name: 'Overview',
      items: doc.items.filter(isLayoutItem),
      alarmEntities: [],
    };
    return { version: LAYOUT_VERSION, tabs: [tab], activeTabId: tab.id };
  }

  // v4 and v5 share a shape. Files exported without a version (hand-edited)
  // are accepted too as long as the tabs check out.
  if (doc.version === undefined || doc.version === 4 || doc.version === 5) {
    if (!Array.isArray(doc.tabs) || doc.tabs.length === 0) return null;
    const tabs = normalizeTabs(doc.tabs, strict);
    if (tabs.length === 0) return null;
    const activeTabId =
      typeof doc.activeTabId === 'string' && tabs.some((t) => t.id === doc.activeTabId)
        ? doc.activeTabId
        : tabs[0].id;
    return { version: LAYOUT_VERSION, tabs, activeTabId };
  }

  // A newer version than this build knows about. Refuse rather than guess,
  // so an old bundle can't silently mangle a newer dashboard.
  return null;
}

// Import from a file the user picked. Stricter than load: anything we can't
// turn into a dashboard is an error the UI can show.
export function parseImport(rawText: string): DashboardState {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('That file is not valid JSON.');
  }
  const doc = parsed as { version?: unknown };
  if (typeof doc?.version === 'number' && doc.version > LAYOUT_VERSION) {
    throw new Error(`That file is from a newer Realm (layout v${doc.version}). Update Realm first.`);
  }
  const state = migrate(parsed, { strict: true });
  if (!state) throw new Error('Snapshot must include at least one tab.');
  return state;
}

export function parseSnapshots(raw: unknown): LayoutSnapshot[] {
  if (!Array.isArray(raw)) return [];
  // Light validation only. A damaged snapshot fails when restored, which is
  // the moment the user can actually do something about it.
  return raw.filter(
    (s): s is LayoutSnapshot =>
      !!s &&
      typeof s.id === 'string' &&
      typeof s.name === 'string' &&
      typeof s.createdAt === 'string' &&
      !!s.state,
  );
}

// One-time cleanup for layouts damaged by the old breakpoint bug (viewing on
// a narrow screen used to save squeezed positions, stacking tiles on top of
// each other). Returns null when nothing needed fixing.
export function repairState(state: DashboardState): { state: DashboardState; moved: number } | null {
  let moved = 0;
  const tabs = state.tabs.map((tab) => {
    const result = repairLayout(tab.items, CANONICAL_COLS);
    moved += result.moved.length;
    return result.moved.length ? { ...tab, items: result.items } : tab;
  });
  return moved ? { state: { ...state, tabs }, moved } : null;
}

export function serialize(state: DashboardState): string {
  return JSON.stringify({ ...state, version: LAYOUT_VERSION }, null, 2);
}
