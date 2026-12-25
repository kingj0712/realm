import { describe, expect, it } from 'vitest';
import type { LayoutItem } from '../edit/types';
import { hasOverlaps } from '../layout/grid';
import { createDashboardStore } from './dashboardStore';
import { LAYOUT_VERSION, activeTabOf, type DashboardState } from './model';
import { memoryDashboardStorage } from './storage';

function tile(
  id: string,
  x: number,
  y: number,
  w: number,
  h: number,
  extra: Partial<LayoutItem> = {},
): LayoutItem {
  return { id, type: 'value', x, y, w, h, props: { label: id }, ...extra };
}

function doc(items: LayoutItem[], extraTabs: DashboardState['tabs'] = []): DashboardState {
  return {
    version: LAYOUT_VERSION,
    tabs: [{ id: 't1', name: 'Home', items, alarmEntities: [] }, ...extraTabs],
    activeTabId: 't1',
  };
}

const defaultDoc = (): DashboardState => doc([tile('welcome', 0, 0, 12, 4)]);

// Store with a controllable clock so coalescing is deterministic.
function setup(
  saved: unknown = doc([tile('a', 0, 0, 4, 4), tile('b', 4, 0, 4, 4)]),
  snapshots: unknown = null,
) {
  const mem = memoryDashboardStorage(saved, snapshots);
  const clock = { t: 1_000_000 };
  const store = createDashboardStore({ storage: mem.storage, makeDefault: defaultDoc, now: () => clock.t });
  const items = () => activeTabOf(store.getState().history.present).items;
  return { store, mem, clock, items, actions: store.getState().actions };
}

describe('loading', () => {
  it('starts from the default document and saves it when storage is empty', () => {
    const { items, mem } = setup(null);
    expect(items().map((i) => i.id)).toEqual(['welcome']);
    expect((mem.saved.state as DashboardState).tabs[0].items[0].id).toBe('welcome');
  });

  it('wraps a v3 single layout into one tab', () => {
    const { store } = setup({ version: 3, items: [tile('old', 0, 0, 6, 4)] });
    const present = store.getState().history.present;
    expect(present.version).toBe(LAYOUT_VERSION);
    expect(present.tabs).toHaveLength(1);
    expect(present.tabs[0].items[0].id).toBe('old');
  });

  it('backs up a document it cannot read before falling back to the default', () => {
    const future = { version: LAYOUT_VERSION + 1, pages: [] };
    const { items, mem } = setup(future);
    expect(mem.saved.backups).toEqual([future]);
    expect(items()[0].id).toBe('welcome');
  });

  it('drops a malformed tile instead of the whole dashboard', () => {
    const saved = doc([tile('a', 0, 0, 4, 4)]);
    (saved.tabs[0].items as unknown[]).push({ id: 'broken' });
    const { items, mem } = setup(saved);
    expect(items().map((i) => i.id)).toEqual(['a']);
    expect(mem.saved.backups).toEqual([]);
  });

  it('repairs stacked tiles on load and keeps the original as a snapshot', () => {
    const { items, store, mem } = setup(doc([tile('a', 0, 0, 6, 4), tile('b', 0, 0, 6, 4)]));
    expect(hasOverlaps(items())).toBe(false);
    const snaps = store.getState().snapshots;
    expect(snaps[0].name).toMatch(/Before overlap repair \(1 tile moved\)/);
    expect(snaps[0].state.tabs[0].items[1]).toMatchObject({ x: 0, y: 0 });
    expect(mem.saved.snapshots).toEqual(snaps);
  });
});

describe('tile edits', () => {
  it('adds a tile in the first free slot, selects it, and undo/redo it', () => {
    const { actions, items, store } = setup();
    const id = actions.addTile({ type: 'gauge', w: 4, h: 4, props: {} });
    expect(items().find((i) => i.id === id)).toMatchObject({ x: 8, y: 0 });
    expect(store.getState()).toMatchObject({ selectedTileId: id, focusTileId: id });
    actions.undo();
    expect(items().some((i) => i.id === id)).toBe(false);
    // The selection pointed at the tile that no longer exists.
    expect(store.getState().selectedTileId).toBeNull();
    actions.redo();
    expect(items().some((i) => i.id === id)).toBe(true);
  });

  it('removes a tile, clears its selection, and undo brings it back', () => {
    const { actions, items, store } = setup();
    actions.selectTile('a');
    actions.removeTile('a');
    expect(items().map((i) => i.id)).toEqual(['b']);
    expect(store.getState().selectedTileId).toBeNull();
    actions.undo();
    expect(items().map((i) => i.id)).toEqual(['a', 'b']);
  });

  it('duplicates without overlap and without copying per-breakpoint slots', () => {
    const src = tile('a', 0, 0, 4, 4, { layouts: { xs: { x: 0, y: 0, w: 4, h: 4 } } });
    const { actions, items } = setup(doc([src, tile('b', 4, 0, 4, 4)]));
    actions.duplicateTile('a');
    const copy = items()[2];
    expect(copy.id).not.toBe('a');
    expect(copy.layouts).toBeUndefined();
    expect(copy.props).toEqual(src.props);
    expect(copy.props).not.toBe(src.props);
    expect(hasOverlaps(items())).toBe(false);
  });

  it('folds rapid edits to one field into a single undo step', () => {
    const { actions, items, clock } = setup();
    for (const label of ['K', 'Ki', 'Kit']) {
      clock.t += 200;
      actions.updateTile('a', (it) => ({ ...it, props: { ...it.props, label } }), 'a:label');
    }
    expect(items()[0].props.label).toBe('Kit');
    actions.undo();
    expect(items()[0].props.label).toBe('a');
  });

  it('pushes neighbors clear when a size change grows a tile into them', () => {
    const { actions, items } = setup();
    actions.updateTile('a', { w: 8 });
    expect(items()[0]).toMatchObject({ x: 0, w: 8 });
    expect(hasOverlaps(items())).toBe(false);
  });

  it('applies a remap across tiles as one undo step', () => {
    const { actions, items } = setup();
    actions.setTileProps({ a: { label: 'A2' }, b: { label: 'B2' } });
    expect(items().map((i) => i.props.label)).toEqual(['A2', 'B2']);
    actions.undo();
    expect(items().map((i) => i.props.label)).toEqual(['a', 'b']);
  });

  it('commits a drag in one step and ignores no-op commits', () => {
    const { actions, items, store } = setup();
    const before = store.getState().history;
    actions.commitLayout([{ id: 'a', x: 0, y: 0, w: 4, h: 4 }]);
    expect(store.getState().history).toBe(before);
    actions.commitLayout([{ id: 'a', x: 0, y: 6, w: 4, h: 4 }]);
    expect(items()[0]).toMatchObject({ y: 6 });
    expect(store.getState().history.past).toHaveLength(1);
  });
});

describe('keyboard nudge and resize', () => {
  it('moves into free space and refuses to move onto a neighbor', () => {
    const { actions, items, store } = setup();
    expect(actions.moveTileBy('a', 1, 0)).toBe(false); // b is in the way
    expect(store.getState().history.past).toHaveLength(0);
    expect(actions.moveTileBy('a', 0, 1)).toBe(true);
    expect(items()[0]).toMatchObject({ x: 0, y: 1 });
  });

  it('clamps at the grid edges', () => {
    const { actions, items } = setup(doc([tile('a', 0, 0, 4, 4)]));
    expect(actions.moveTileBy('a', -1, 0)).toBe(false);
    expect(actions.moveTileBy('a', 0, -1)).toBe(false);
    actions.moveTileBy('a', 20, 0);
    expect(items()[0]).toMatchObject({ x: 8 });
  });

  it('resizes within limits and not into neighbors', () => {
    const { actions, items } = setup();
    expect(actions.resizeTileBy('a', 1, 0)).toBe(false); // would cover b
    expect(actions.resizeTileBy('a', 0, 2)).toBe(true);
    expect(items()[0]).toMatchObject({ h: 6 });
    actions.resizeTileBy('a', -10, -10);
    expect(items()[0]).toMatchObject({ w: 1, h: 2 });
  });

  it('treats a run of nudges as one undo step', () => {
    const { actions, items, clock } = setup();
    for (let i = 0; i < 3; i++) {
      clock.t += 100;
      actions.moveTileBy('a', 0, 1);
    }
    expect(items()[0]).toMatchObject({ y: 3 });
    actions.undo();
    expect(items()[0]).toMatchObject({ y: 0 });
  });
});

describe('tabs', () => {
  const twoTabs = () =>
    doc(
      [tile('a', 0, 0, 4, 4)],
      [{ id: 't2', name: 'Lab', items: [tile('z', 0, 0, 4, 4)], alarmEntities: [] }],
    );

  it('switching tabs is navigation, not an undo step', () => {
    const { actions, store } = setup(twoTabs());
    actions.switchTab('t2');
    expect(store.getState().history.past).toHaveLength(0);
    expect(store.getState().history.present.activeTabId).toBe('t2');
  });

  it('undo returns to the tab where the edit happened', () => {
    const { actions, store } = setup(twoTabs());
    actions.removeTile('a');
    actions.switchTab('t2');
    actions.undo();
    const present = store.getState().history.present;
    expect(present.activeTabId).toBe('t1');
    expect(present.tabs[0].items.map((i) => i.id)).toEqual(['a']);
  });

  it('never deletes the last tab', () => {
    const { actions, store } = setup();
    actions.deleteTab('t1');
    expect(store.getState().history.present.tabs).toHaveLength(1);
  });
});

describe('import, reset, snapshots', () => {
  it('rejects a bad import with a message and changes nothing', () => {
    const { actions, store } = setup();
    const before = store.getState().history.present;
    expect(() => actions.importLayout('{not json')).toThrow(/not valid JSON/);
    expect(() => actions.importLayout(JSON.stringify({ version: 99, tabs: [] }))).toThrow(/newer Realm/);
    expect(() => actions.importLayout(JSON.stringify({ version: 5, tabs: [{ id: 'x' }] }))).toThrow(/Tab 1/);
    expect(store.getState().history.present).toBe(before);
  });

  it('imports, repairs overlaps, and can be undone', () => {
    const { actions, items } = setup();
    actions.importLayout(JSON.stringify(doc([tile('n1', 0, 0, 6, 4), tile('n2', 0, 0, 6, 4)])));
    expect(items().map((i) => i.id)).toEqual(['n1', 'n2']);
    expect(hasOverlaps(items())).toBe(false);
    actions.undo();
    expect(items().map((i) => i.id)).toEqual(['a', 'b']);
  });

  it('reset is undoable', () => {
    const { actions, items } = setup();
    actions.resetLayout();
    expect(items().map((i) => i.id)).toEqual(['welcome']);
    actions.undo();
    expect(items().map((i) => i.id)).toEqual(['a', 'b']);
  });

  it('saves, restores (undoably), renames and deletes snapshots', () => {
    const { actions, items, store, mem } = setup();
    const snap = actions.saveSnapshot('  before  ');
    expect(snap.name).toBe('before');
    actions.removeTile('a');
    actions.restoreSnapshot(snap.id);
    expect(items().map((i) => i.id)).toEqual(['a', 'b']);
    actions.undo();
    expect(items().map((i) => i.id)).toEqual(['b']);
    actions.renameSnapshot(snap.id, 'renamed');
    expect(store.getState().snapshots[0].name).toBe('renamed');
    actions.deleteSnapshot(snap.id);
    expect(mem.saved.snapshots).toEqual([]);
  });
});

describe('persistence', () => {
  it('writes the document after every edit and on tab switches', () => {
    const { actions, mem, store } = setup();
    actions.removeTile('b');
    expect(mem.saved.state).toBe(store.getState().history.present);
    actions.undo();
    expect(mem.saved.state).toBe(store.getState().history.present);
  });

  it('does not write on UI-only changes', () => {
    const { actions, mem } = setup();
    const saved = mem.saved.state;
    actions.setEditing(true);
    actions.selectTile('a');
    expect(mem.saved.state).toBe(saved);
  });
});

describe('a document from outside', () => {
  it('is shown without an undo step, and takes the old undo steps with it', () => {
    const { actions, items, store } = setup();
    actions.updateTile('a', { w: 3 });
    expect(store.getState().history.past).toHaveLength(1);
    actions.replaceDocument(doc([tile('z', 0, 0, 4, 4)]));
    expect(items().map((i) => i.id)).toEqual(['z']);
    actions.undo();
    expect(items().map((i) => i.id)).toEqual(['z']);
  });

  it('keeps the open tab while there is one, and the selection while its tile is there', () => {
    const second = { id: 't2', name: 'Two', items: [tile('c', 0, 0, 4, 4)], alarmEntities: [] };
    const { actions, store } = setup(doc([tile('a', 0, 0, 4, 4)], [second]));
    actions.switchTab('t2');
    actions.selectTile('c');
    // The other device had its first tab open.
    actions.replaceDocument(doc([tile('b', 0, 0, 4, 4)], [second]));
    expect(store.getState().history.present.activeTabId).toBe('t2');
    expect(store.getState().selectedTileId).toBe('c');
    actions.replaceDocument(doc([], [{ ...second, items: [] }]));
    expect(store.getState().selectedTileId).toBeNull();
    actions.replaceDocument(doc([]));
    expect(store.getState().history.present.activeTabId).toBe('t1');
  });

  it('restores a version that does not say which tab was open, on the tab that is', () => {
    const second = { id: 't2', name: 'Two', items: [], alarmEntities: [] };
    const { actions, store } = setup(doc([tile('a', 0, 0, 4, 4)], [second]));
    actions.switchTab('t2');
    const { activeTabId: _open, ...shared } = doc([tile('old', 0, 0, 4, 4)], [second]);
    actions.restoreVersion(shared);
    expect(store.getState().history.present.activeTabId).toBe('t2');
    expect(store.getState().history.present.tabs[0].items[0].id).toBe('old');
    actions.undo();
    expect(store.getState().history.present.tabs[0].items[0].id).toBe('a');
    expect(() => actions.restoreVersion({ version: 5 })).toThrow(/damaged/);
  });
});
