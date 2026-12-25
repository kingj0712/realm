// The dashboard store: the saved document (with undo/redo history), named
// snapshots, and editor UI state, plus every action that changes them.
//
// Built with zustand's vanilla createStore so it has no React dependency and
// unit tests can drive it directly. React components read it through the
// selector hooks in ./index.ts.
//
// Rules of the road:
// - Documents are immutable. Every edit builds a new object, so history can
//   keep references and components can compare by identity.
// - Every change to the document goes through edit(), which records one undo
//   step. Switching tabs is the exception: it is navigation, not an edit.
// - The store knows nothing about tile types. Callers pass a NewTileSpec
//   built from the registry (see edit/tileSpec.ts).

import { createStore, type StoreApi } from 'zustand/vanilla';
import type { LayoutItem } from '../edit/types';
import { CANONICAL_COLS, collides, findFreeSlot, repairLayout, type LayoutChange } from '../layout/grid';
import {
  copyOfSection,
  insertSection,
  moveSection,
  placeItem,
  removeSection,
  sectionIndexOf,
  sectionsOf,
  type Place,
} from '../layout/sections';
import { uid } from '../hass/uid';
import {
  activeTabOf,
  migrate,
  parseImport,
  parseSnapshots,
  repairState,
  type DashboardState,
  type LayoutSnapshot,
  type Tab,
} from './model';
import { createHistory, record, redo, replacePresent, undo, type History } from './history';
import type { DashboardStorage } from './storage';

// Smallest tile the keyboard resize will produce (cells).
const MIN_W = 1;
const MIN_H = 2;

export interface NewTileSpec {
  type: string;
  w: number;
  h: number;
  props: Record<string, unknown>;
}

export type TilePatch = Partial<LayoutItem> | ((item: LayoutItem) => LayoutItem);

export interface DashboardActions {
  setEditing(editing: boolean): void;
  selectTile(id: string | null): void;

  addTab(name?: string): void;
  addTabWithLayout(name: string, items: LayoutItem[]): void;
  // Several at once, as one undo step: a dashboard made from the house. Opens the first.
  addTabs(tabs: ReadonlyArray<Pick<Tab, 'name' | 'items'>>): void;
  renameTab(id: string, name: string): void;
  deleteTab(id: string): void;
  switchTab(id: string): void;
  setActiveTabAlarmEntities(entityIds: string[]): void;

  // Tile actions apply to the active tab.
  addTile(spec: NewTileSpec): string;
  // At the cell where it was dropped, or in the section of another pane (layout/sections.ts
  // has the rules). It arrives selected.
  addTileAt(spec: NewTileSpec, place: Place): string;
  removeTile(id: string): void;
  duplicateTile(id: string): void;
  // coalesceKey groups rapid edits into one undo step (defaults to the tile).
  updateTile(id: string, patch: TilePatch, coalesceKey?: string): void;
  // Replace props on several tiles as ONE undo step (entity remap).
  setTileProps(propsById: Record<string, Record<string, unknown>>): void;
  commitLayout(changes: LayoutChange[]): void;
  // Keyboard nudge/resize. No-ops (returns false) when blocked by a neighbor
  // or the grid edge, so a key press never shoves other tiles around.
  moveTileBy(id: string, dx: number, dy: number): boolean;
  resizeTileBy(id: string, dw: number, dh: number): boolean;

  // Sections, by the id of their header, each of these one undo step. The panes of a
  // section keep their places to each other, and what is below moves out of the way.
  //
  // Panes laid out from row 0, with a header on top. After the section of an item, at the
  // top of the page for null, and at the end when nobody says where.
  insertSection(items: readonly LayoutItem[], after?: string | null): void;
  // To this place among the others, or up and down by one. False when it is there already.
  moveSection(id: string, to: number): boolean;
  moveSectionBy(id: string, by: number): boolean;
  // To the end of another tab. The open tab stays open.
  moveSectionToTab(id: string, tabId: string): boolean;
  duplicateSection(id: string): void;
  removeSection(id: string): void;

  importLayout(rawText: string): void;
  // Go back to a saved version, as one undo step. Throws when it is damaged.
  restoreVersion(version: unknown): void;
  resetLayout(): void;
  undo(): void;
  redo(): void;

  // Of the current dashboard, or of `doc`.
  saveSnapshot(name: string, doc?: DashboardState): LayoutSnapshot;
  restoreSnapshot(id: string): void;
  renameSnapshot(id: string, name: string): void;
  deleteSnapshot(id: string): void;

  // The same dashboard, changed somewhere else. Not edits made here, so they
  // leave no undo step.
  replaceDocument(doc: DashboardState): void;
  replaceSnapshots(snapshots: LayoutSnapshot[]): void;
}

export interface DashboardStore {
  history: History<DashboardState>;
  snapshots: LayoutSnapshot[];
  isEditing: boolean;
  selectedTileId: string | null;
  // Tile the grid should scroll to and flash (set by add/duplicate).
  focusTileId: string | null;
  actions: DashboardActions;
}

export interface DashboardStoreOptions {
  storage: DashboardStorage;
  makeDefault: () => DashboardState;
  now?: () => number;
}

interface InitialLoad {
  state: DashboardState;
  snapshots: LayoutSnapshot[];
  changed: boolean;
}

// Load, migrate and repair the saved document. Anything that had to change
// on the way in is reported so the store can write it back once.
function loadInitial(storage: DashboardStorage, makeDefault: () => DashboardState, now: number): InitialLoad {
  const raw = storage.loadState();
  const loaded = migrate(raw);
  if (raw != null && !loaded) storage.backupUnreadable(raw);
  const base = loaded ?? makeDefault();
  const snapshots = parseSnapshots(storage.loadSnapshots());

  const repaired = repairState(base);
  if (!repaired) return { state: base, snapshots, changed: !loaded };

  // Keep the pre-repair layout as a snapshot so the automatic fix can always
  // be rolled back from SNAPSHOTS.
  const plural = repaired.moved === 1 ? '' : 's';
  const backup: LayoutSnapshot = {
    id: uid(),
    name: `Before overlap repair (${repaired.moved} tile${plural} moved)`,
    createdAt: new Date(now).toISOString(),
    state: structuredClone(base),
  };
  return { state: repaired.state, snapshots: [backup, ...snapshots], changed: true };
}

function replaceTab(doc: DashboardState, tabId: string, fn: (tab: Tab) => Tab): DashboardState {
  let changed = false;
  const tabs = doc.tabs.map((t) => {
    if (t.id !== tabId) return t;
    const next = fn(t);
    if (next !== t) changed = true;
    return next;
  });
  return changed ? { ...doc, tabs } : doc;
}

// The tab someone is looking at stays open when the document around it is
// swapped, as long as the new one still has it.
function keepOpenTab(next: DashboardState, openTabId: string): DashboardState {
  if (next.activeTabId === openTabId || !next.tabs.some((t) => t.id === openTabId)) return next;
  return { ...next, activeTabId: openTabId };
}

function sameRect(a: LayoutItem, b: { x: number; y: number; w: number; h: number }): boolean {
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
}

export function createDashboardStore({
  storage,
  makeDefault,
  now = Date.now,
}: DashboardStoreOptions): StoreApi<DashboardStore> {
  const initial = loadInitial(storage, makeDefault, now());

  const store = createStore<DashboardStore>()((set, get) => {
    // Apply an edit to the document as one undo step. Returning the same
    // document means "nothing changed" and records nothing.
    const edit = (fn: (doc: DashboardState) => DashboardState, key: string | null = null): void => {
      const { history } = get();
      const next = fn(history.present);
      if (next !== history.present) set({ history: record(history, next, key, now()) });
    };

    const editActiveItems = (fn: (items: LayoutItem[]) => LayoutItem[], key: string | null = null): void =>
      edit((doc) => {
        const tab = activeTabOf(doc);
        return replaceTab(doc, tab.id, (t) => {
          const items = fn(t.items);
          return items === t.items ? t : { ...t, items };
        });
      }, key);

    // Undo, redo and restores can remove the selected tile out from under
    // the Inspector. Drop the selection when that happens.
    const keepSelectionValid = (): void => {
      const { selectedTileId, history } = get();
      if (selectedTileId && !activeTabOf(history.present).items.some((i) => i.id === selectedTileId)) {
        set({ selectedTileId: null });
      }
    };

    const tryReplaceTile = (
      id: string,
      fn: (item: LayoutItem) => LayoutItem | null,
      key: string,
    ): boolean => {
      let applied = false;
      editActiveItems((items) => {
        const item = items.find((i) => i.id === id);
        if (!item) return items;
        const next = fn(item);
        if (!next || sameRect(item, next)) return items;
        if (items.some((o) => o.id !== id && collides(o, next))) return items;
        applied = true;
        return items.map((o) => (o.id === id ? next : o));
      }, key);
      return applied;
    };

    const select = (id: string): void => set({ selectedTileId: id, focusTileId: id });

    // The whole page as it is and as it should be. True when that is something else.
    const editSections = (fn: (items: LayoutItem[]) => readonly LayoutItem[]): boolean => {
      const before = get().history.present;
      editActiveItems((items) => fn(items) as LayoutItem[]);
      return get().history.present !== before;
    };

    const actions: DashboardActions = {
      // Leaving edit mode drops the selection so the Inspector doesn't
      // reappear on a stale tile next time.
      setEditing: (editing) =>
        set(editing ? { isEditing: true } : { isEditing: false, selectedTileId: null }),
      selectTile: (id) => set({ selectedTileId: id }),

      addTab: (name) => {
        edit((doc) => {
          const tab: Tab = {
            id: uid(),
            name: name ?? `Tab ${doc.tabs.length + 1}`,
            items: [],
            alarmEntities: [],
          };
          return { ...doc, tabs: [...doc.tabs, tab], activeTabId: tab.id };
        });
        set({ selectedTileId: null });
      },

      addTabWithLayout: (name, items) => {
        edit((doc) => {
          const tab: Tab = { id: uid(), name, items, alarmEntities: [] };
          return { ...doc, tabs: [...doc.tabs, tab], activeTabId: tab.id };
        });
        set({ selectedTileId: null });
      },

      addTabs: (tabs) => {
        if (tabs.length === 0) return;
        edit((doc) => {
          const added = tabs.map(({ name, items }): Tab => ({ id: uid(), name, items, alarmEntities: [] }));
          return { ...doc, tabs: [...doc.tabs, ...added], activeTabId: added[0].id };
        });
        set({ selectedTileId: null });
      },

      renameTab: (id, name) =>
        edit((doc) => replaceTab(doc, id, (t) => (t.name === name ? t : { ...t, name })), `rename-tab:${id}`),

      deleteTab: (id) => {
        edit((doc) => {
          // Always keep at least one tab.
          if (doc.tabs.length <= 1 || !doc.tabs.some((t) => t.id === id)) return doc;
          const tabs = doc.tabs.filter((t) => t.id !== id);
          const activeTabId = doc.activeTabId === id ? tabs[0].id : doc.activeTabId;
          return { ...doc, tabs, activeTabId };
        });
        keepSelectionValid();
      },

      switchTab: (id) => {
        const { history } = get();
        const doc = history.present;
        if (doc.activeTabId === id || !doc.tabs.some((t) => t.id === id)) return;
        set({ history: replacePresent(history, { ...doc, activeTabId: id }), selectedTileId: null });
      },

      setActiveTabAlarmEntities: (entityIds) =>
        edit((doc) => replaceTab(doc, doc.activeTabId, (t) => ({ ...t, alarmEntities: entityIds }))),

      addTile: (spec) => {
        const id = uid();
        editActiveItems((items) => {
          const w = Math.min(spec.w, CANONICAL_COLS);
          // First gap that fits, top-down, instead of always the page bottom.
          const slot = findFreeSlot(items, w, spec.h, CANONICAL_COLS);
          return [...items, { id, type: spec.type, ...slot, w, h: spec.h, props: spec.props }];
        });
        set({ selectedTileId: id, focusTileId: id });
        return id;
      },

      addTileAt: ({ type, w, h, props }, place) => {
        const id = uid();
        editActiveItems((items) => placeItem(items, { id, type, x: 0, y: 0, w, h, props }, place));
        select(id);
        return id;
      },

      removeTile: (id) => {
        editActiveItems((items) => {
          const next = items.filter((i) => i.id !== id);
          return next.length === items.length ? items : next;
        });
        if (get().selectedTileId === id) set({ selectedTileId: null });
      },

      duplicateTile: (id) => {
        const newId = uid();
        let created = false;
        editActiveItems((items) => {
          const src = items.find((i) => i.id === id);
          if (!src) return items;
          created = true;
          // Per-breakpoint overrides are not copied: they would put the copy
          // exactly on top of the original on those screens.
          const { layouts: _layouts, ...rest } = src;
          // Nearest free slot at or below the source's row (right of it when
          // there's room), never on top of another tile.
          const slot = findFreeSlot(items, src.w, src.h, CANONICAL_COLS, src.y);
          return [...items, { ...rest, id: newId, ...slot, props: structuredClone(src.props) }];
        });
        if (created) set({ selectedTileId: newId, focusTileId: newId });
      },

      updateTile: (id, patch, coalesceKey) =>
        editActiveItems(
          (items) => {
            let geometryChanged = false;
            let changed = false;
            const next = items.map((it) => {
              if (it.id !== id) return it;
              const updated = typeof patch === 'function' ? patch(it) : { ...it, ...patch };
              if (updated !== it) changed = true;
              geometryChanged = !sameRect(it, updated);
              return updated;
            });
            if (!changed) return items;
            // Size presets in the Inspector can grow a tile into its neighbors;
            // keep the edited tile where it is and push the neighbors clear.
            return geometryChanged ? repairLayout(next, CANONICAL_COLS, [id]).items : next;
          },
          coalesceKey ?? `tile:${id}`,
        ),

      setTileProps: (propsById) =>
        editActiveItems((items) => {
          let changed = false;
          const next = items.map((it) => {
            const props = propsById[it.id];
            if (!props || props === it.props) return it;
            changed = true;
            return { ...it, props };
          });
          return changed ? next : items;
        }),

      commitLayout: (changes) => {
        const byId = new Map(changes.map((c) => [c.id, c]));
        editActiveItems((items) => {
          let changed = false;
          const next = items.map((it) => {
            const c = byId.get(it.id);
            if (!c || sameRect(it, c)) return it;
            changed = true;
            return { ...it, x: c.x, y: c.y, w: c.w, h: c.h };
          });
          return changed ? next : items;
        });
      },

      moveTileBy: (id, dx, dy) =>
        tryReplaceTile(
          id,
          (it) => {
            const x = Math.min(Math.max(it.x + dx, 0), CANONICAL_COLS - it.w);
            const y = Math.max(it.y + dy, 0);
            return { ...it, x, y };
          },
          `nudge:${id}`,
        ),

      resizeTileBy: (id, dw, dh) =>
        tryReplaceTile(
          id,
          (it) => {
            const w = Math.min(Math.max(it.w + dw, MIN_W), CANONICAL_COLS - it.x);
            const h = Math.max(it.h + dh, MIN_H);
            return { ...it, w, h };
          },
          `resize:${id}`,
        ),

      insertSection: (block, after) => {
        if (block.length === 0) return;
        editSections((items) => {
          const sections = sectionsOf(items);
          const at = after == null ? -1 : sectionIndexOf(sections, after);
          return insertSection(items, block, after === null ? 0 : at < 0 ? sections.length : at + 1);
        });
        select(block[0].id);
      },

      moveSection: (id, to) => editSections((items) => moveSection(items, id, to)),

      moveSectionBy: (id, by) =>
        editSections((items) => {
          const from = sectionIndexOf(sectionsOf(items), id);
          return from < 0 ? items : moveSection(items, id, from + by);
        }),

      moveSectionToTab: (id, tabId) => {
        const before = get().history.present;
        edit((doc) => {
          const from = activeTabOf(doc);
          const section = sectionsOf(from.items).find((s) => s.id === id);
          if (!section || tabId === from.id || !doc.tabs.some((t) => t.id === tabId)) return doc;
          // The same panes, with their ids: something that points at one still finds it.
          const ids = section.items.map((item) => item.id);
          const block = copyOfSection(section, () => ids.shift()!);
          const without = replaceTab(doc, from.id, (t) => ({ ...t, items: [...removeSection(t.items, id)] }));
          return replaceTab(without, tabId, (t) => ({ ...t, items: insertSection(t.items, block) }));
        });
        keepSelectionValid();
        return get().history.present !== before;
      },

      duplicateSection: (id) => {
        let copy: string | undefined;
        editSections((items) => {
          const sections = sectionsOf(items);
          const at = sections.findIndex((s) => s.id === id);
          if (at < 0) return items;
          const block = copyOfSection(sections[at], uid);
          copy = block[0].id;
          return insertSection(items, block, at + 1);
        });
        if (copy) select(copy);
      },

      removeSection: (id) => {
        editSections((items) => removeSection(items, id));
        keepSelectionValid();
      },

      importLayout: (rawText) => {
        // Throws with a user-facing message; the caller shows it.
        const parsed = parseImport(rawText);
        const next = repairState(parsed)?.state ?? parsed;
        edit(() => next);
        set({ selectedTileId: null });
      },

      restoreVersion: (version) => {
        const read = migrate(structuredClone(version));
        if (!read) throw new Error('This snapshot is damaged and cannot be restored.');
        // The snapshot Realm made before an overlap repair is a likely one to
        // restore. On screen it is repaired again, as after a reload.
        const state = repairState(read)?.state ?? read;
        // Snapshots shared between devices do not say which tab was open.
        const saysTab = typeof (version as Partial<DashboardState>).activeTabId === 'string';
        // A restore is one undo step, so restoring the wrong snapshot is
        // recoverable with Ctrl+Z.
        edit((doc) => (saysTab ? state : keepOpenTab(state, doc.activeTabId)));
        set({ selectedTileId: null });
      },

      resetLayout: () => {
        edit(() => makeDefault());
        set({ selectedTileId: null });
      },

      undo: () => {
        set({ history: undo(get().history) });
        keepSelectionValid();
      },

      redo: () => {
        set({ history: redo(get().history) });
        keepSelectionValid();
      },

      saveSnapshot: (name, doc = get().history.present) => {
        const stamp = new Date(now());
        const snapshot: LayoutSnapshot = {
          id: uid(),
          name: name.trim() || `Snapshot ${stamp.toLocaleString()}`,
          createdAt: stamp.toISOString(),
          state: structuredClone(doc),
        };
        set({ snapshots: [snapshot, ...get().snapshots] });
        return snapshot;
      },

      restoreSnapshot: (id) => {
        const snap = get().snapshots.find((s) => s.id === id);
        if (snap) actions.restoreVersion(snap.state);
      },

      renameSnapshot: (id, name) =>
        set({ snapshots: get().snapshots.map((s) => (s.id === id ? { ...s, name } : s)) }),

      deleteSnapshot: (id) => set({ snapshots: get().snapshots.filter((s) => s.id !== id) }),

      // The undo steps go too. They lead back to documents from before the
      // other device's change, so an undo here would quietly take that change
      // out again.
      replaceDocument: (doc) => {
        const next = keepOpenTab(doc, get().history.present.activeTabId);
        set({ history: createHistory(next) });
        keepSelectionValid();
      },

      replaceSnapshots: (snapshots) => set({ snapshots }),
    };

    return {
      history: createHistory(initial.state),
      snapshots: initial.snapshots,
      isEditing: false,
      selectedTileId: null,
      focusTileId: null,
      actions,
    };
  });

  // Persist whenever the document or the snapshot list changes. Writes are
  // synchronous and small; drags only commit on drop, so this stays cheap.
  store.subscribe((state, prev) => {
    if (state.history.present !== prev.history.present) storage.saveState(state.history.present);
    if (state.snapshots !== prev.snapshots) storage.saveSnapshots(state.snapshots);
  });

  // Write back anything load had to fix (migration, repair, first run).
  if (initial.changed) {
    storage.saveState(initial.state);
    storage.saveSnapshots(initial.snapshots);
  }

  return store;
}
