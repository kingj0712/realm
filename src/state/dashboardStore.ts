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
import { after } from '../edit/canvas/moves';
import { CANONICAL_COLS, collides, repairLayout, type LayoutChange } from '../layout/grid';
import { keepOrders } from '../layout/phoneOrder';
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
  BEFORE_EDIT,
  activeTabOf,
  migrate,
  parseImport,
  parseSnapshots,
  repairState,
  withoutOldEdits,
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
  selectTiles(ids: readonly string[]): void;
  // Add this one to what is selected, or take it out.
  toggleTile(id: string): void;

  addTab(name?: string): void;
  // One or several with panes in them, as one undo step: a dashboard made from the house, a
  // template. Opens the first. They take the place of the open tab when there is nothing on
  // it: that is where somebody asked for them.
  addTabs(tabs: ReadonlyArray<Pick<Tab, 'name' | 'items'>>): void;
  renameTab(id: string, name: string): void;
  deleteTab(id: string): void;
  switchTab(id: string): void;
  setActiveTabAlarmEntities(entityIds: string[]): void;

  // Tile actions apply to the active tab.
  // A new one goes after the selected pane, or to the end of the tab, and is selected.
  addTile(spec: NewTileSpec): string;
  // At the cell where it was dropped, or in the section of another pane (layout/sections.ts
  // has the rules). It arrives selected.
  addTileAt(spec: NewTileSpec, place: Place): string;
  // coalesceKey groups rapid edits into one undo step (defaults to the tile).
  updateTile(id: string, patch: TilePatch, coalesceKey?: string): void;
  // Replace props on several tiles as ONE undo step (entity remap).
  setTileProps(propsById: Record<string, Record<string, unknown>>): void;
  commitLayout(changes: LayoutChange[]): void;
  // Anything else that is done to the panes of the open tab, as ONE undo step. The canvas
  // works a move out as a pure function (edit/canvas/) and hands it over. Give the same
  // list back for "nothing changed". `key` folds quick repeats together.
  changeItems(change: (items: LayoutItem[]) => LayoutItem[], key?: string): void;
  // Panes to another tab. `change` gets the panes that stay, the ones of the other tab and
  // the ones that go there, and gives back both tabs.
  sendToTab(
    ids: readonly string[],
    tabId: string,
    change: (
      left: LayoutItem[],
      there: LayoutItem[],
      panes: LayoutItem[],
    ) => { left: LayoutItem[]; there: LayoutItem[] },
  ): void;
  // One cell wider or higher. Does nothing (false) when a neighbor or the edge of the
  // grid is in the way, so a key press never shoves other panes around.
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
  // In the order they were selected.
  selectedIds: readonly string[];
  // The one of them when it is the only one: that is the pane whose fields can be shown.
  selectedTileId: string | null;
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

// "Home 2" when there is a Home already. Two tabs of one name cannot be told apart.
function freeName(name: string, taken: readonly string[]): string {
  let own = name;
  for (let n = 2; taken.includes(own); n++) own = `${name} ${n}`;
  return own;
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

const pick = (ids: readonly string[]) => ({
  selectedIds: ids,
  selectedTileId: ids.length === 1 ? ids[0] : null,
});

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
      if (next === history.present) return;
      if (fresh) keepBeforeEdit(history.present);
      set({ history: record(history, next, key, now()) });
    };

    // ---- the snapshot "Before edit" ----
    // Notes to self: it is the dashboard as it was when edit mode started, and it is made
    // with the first change. Made at the start, five looks at edit mode without touching
    // anything would push out the only one that is worth something.
    // A moment later and not at once, because Reset and Import keep the same dashboard
    // under a name of their own, and one of the two is enough.
    let fresh = false;
    let toKeep: DashboardState | null = null;
    const keepBeforeEdit = (doc: DashboardState): void => {
      fresh = false;
      toKeep = doc;
      queueMicrotask(() => {
        if (toKeep) actions.saveSnapshot(BEFORE_EDIT, toKeep);
      });
    };

    const editActiveItems = (fn: (items: LayoutItem[]) => LayoutItem[], key: string | null = null): void =>
      edit((doc) => {
        const tab = activeTabOf(doc);
        return replaceTab(doc, tab.id, (t) => {
          const items = fn(t.items);
          return items === t.items ? t : { ...t, items: keepOrders(t.items, items) };
        });
      }, key);

    // Undo, redo and restores can remove the selected tile out from under
    // the Inspector. Drop the selection when that happens.
    const keepSelectionValid = (): void => {
      const { selectedIds, history } = get();
      const { items } = activeTabOf(history.present);
      const still = selectedIds.filter((id) => items.some((i) => i.id === id));
      if (still.length < selectedIds.length) set(pick(still));
    };

    const select = (id: string): void => set(pick([id]));

    // The whole page as it is and as it should be. True when that is something else.
    const editSections = (fn: (items: LayoutItem[]) => readonly LayoutItem[]): boolean => {
      const before = get().history.present;
      editActiveItems((items) => fn(items) as LayoutItem[]);
      return get().history.present !== before;
    };

    const actions: DashboardActions = {
      // Leaving edit mode drops the selection so the Inspector doesn't
      // reappear on a stale tile next time.
      setEditing: (editing) => {
        if (editing && !get().isEditing) fresh = true;
        if (!editing) fresh = false;
        set(editing ? { isEditing: true } : { isEditing: false, ...pick([]) });
      },
      selectTile: (id) => set(pick(id === null ? [] : [id])),
      selectTiles: (ids) => set(pick([...ids])),
      toggleTile: (id) => {
        const { selectedIds } = get();
        set(pick(selectedIds.includes(id) ? selectedIds.filter((s) => s !== id) : [...selectedIds, id]));
      },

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
        set(pick([]));
      },

      addTabs: (tabs) => {
        if (tabs.length === 0) return;
        edit((doc) => {
          const open = activeTabOf(doc);
          const isBlank = open.items.length === 0 && !open.alarmEntities?.length;
          const before = doc.tabs.filter((tab) => !isBlank || tab !== open);
          const names = before.map((tab) => tab.name);
          const added = tabs.map(({ name, items }): Tab => {
            const own = freeName(name, names);
            names.push(own);
            return { id: uid(), name: own, items, alarmEntities: [] };
          });
          const at = isBlank ? doc.tabs.indexOf(open) : doc.tabs.length;
          return {
            ...doc,
            tabs: [...before.slice(0, at), ...added, ...before.slice(at)],
            activeTabId: added[0].id,
          };
        });
        set(pick([]));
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
        set({ history: replacePresent(history, { ...doc, activeTabId: id }), ...pick([]) });
      },

      setActiveTabAlarmEntities: (entityIds) =>
        edit((doc) => replaceTab(doc, doc.activeTabId, (t) => ({ ...t, alarmEntities: entityIds }))),

      addTile: (spec) => {
        const id = uid();
        const { type, h, props } = spec;
        const pane: LayoutItem = { id, type, x: 0, y: 0, w: Math.min(spec.w, CANONICAL_COLS), h, props };
        editActiveItems((items) => after(items, [pane], get().selectedIds.at(-1) ?? null));
        set(pick([id]));
        return id;
      },

      addTileAt: ({ type, w, h, props }, place) => {
        const id = uid();
        editActiveItems((items) => placeItem(items, { id, type, x: 0, y: 0, w, h, props }, place));
        select(id);
        return id;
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

      changeItems: (change, key) => {
        editActiveItems(change, key ?? null);
        keepSelectionValid();
      },

      sendToTab: (ids, tabId, change) => {
        edit((doc) => {
          const from = activeTabOf(doc);
          const to = doc.tabs.find((t) => t.id === tabId);
          const panes = from.items.filter((i) => ids.includes(i.id));
          if (!to || to === from || panes.length === 0) return doc;
          // Their places on a phone belong to the tab they leave.
          const moving = panes.map(({ layouts: _layouts, ...rest }) => rest);
          const { left, there } = change(
            from.items.filter((i) => !ids.includes(i.id)),
            to.items,
            moving,
          );
          const without = replaceTab(doc, from.id, (t) => ({ ...t, items: keepOrders(t.items, left) }));
          return replaceTab(without, to.id, (t) => ({ ...t, items: keepOrders(t.items, there) }));
        });
        keepSelectionValid();
      },

      resizeTileBy: (id, dw, dh) => {
        const { items } = activeTabOf(get().history.present);
        const item = items.find((i) => i.id === id);
        if (!item) return false;
        const w = Math.min(Math.max(item.w + dw, MIN_W), CANONICAL_COLS - item.x);
        const next = { ...item, w, h: Math.max(item.h + dh, MIN_H) };
        if (sameRect(item, next) || items.some((o) => o.id !== id && collides(o, next))) return false;
        editActiveItems((list) => list.map((o) => (o.id === id ? next : o)), `resize:${id}`);
        return true;
      },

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
        set(pick([]));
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
        set(pick([]));
      },

      resetLayout: () => {
        edit(() => makeDefault());
        set(pick([]));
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
        if (doc === toKeep) toKeep = null;
        set({ snapshots: withoutOldEdits([snapshot, ...get().snapshots]) });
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
      ...pick([]),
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
