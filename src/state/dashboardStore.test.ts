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

const without = (id: string) => (list: LayoutItem[]) => list.filter((it) => it.id !== id);

// Store with a controllable clock so coalescing is deterministic.
function setup(
  saved: unknown = doc([tile('a', 0, 0, 4, 4), tile('b', 4, 0, 4, 4)]),
  snapshots: unknown = null,
) {
  const mem = memoryDashboardStorage(saved, snapshots);
  const clock = { t: 1_000_000 };
  const repairs: Array<[moved: number, snapshot: string]> = [];
  const store = createDashboardStore({
    storage: mem.storage,
    makeDefault: defaultDoc,
    now: () => clock.t,
    onRepaired: (...repair) => repairs.push(repair),
  });
  const items = () => activeTabOf(store.getState().history.present).items;
  return { store, mem, clock, items, repairs, actions: store.getState().actions };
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
    const { items, store, mem, repairs } = setup(doc([tile('a', 0, 0, 6, 4), tile('b', 0, 0, 6, 4)]));
    expect(hasOverlaps(items())).toBe(false);
    const snaps = store.getState().snapshots;
    expect(snaps[0].name).toMatch(/Before overlap repair \(1 pane moved\)/);
    expect(repairs).toEqual([[1, snaps[0].name]]);
    expect(snaps[0].state.tabs[0].items[1]).toMatchObject({ x: 0, y: 0 });
    expect(mem.saved.snapshots).toEqual(snaps);
  });
});

describe('tile edits', () => {
  it('adds a tile in the first free slot, selects it, and undo/redo it', () => {
    const { actions, items, store } = setup();
    const id = actions.addTile({ type: 'gauge', w: 4, h: 4, props: {} });
    expect(items().find((i) => i.id === id)).toMatchObject({ x: 8, y: 0 });
    expect(store.getState()).toMatchObject({ selectedTileId: id });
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
    actions.changeItems(without('a'));
    expect(items().map((i) => i.id)).toEqual(['b']);
    expect(store.getState().selectedTileId).toBeNull();
    actions.undo();
    expect(items().map((i) => i.id)).toEqual(['a', 'b']);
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

  it('is no step when a letter was typed and deleted again', () => {
    const { actions, store, clock } = setup();
    for (const label of ['ab', 'a']) {
      clock.t += 200;
      actions.updateTile('a', (it) => ({ ...it, props: { ...it.props, label } }), 'a:label');
    }
    expect(store.getState().history.past).toEqual([]);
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
  it('resizes within limits and not into neighbors', () => {
    const { actions, items } = setup();
    expect(actions.resizeTileBy('a', 1, 0)).toBe(false); // would cover b
    expect(actions.resizeTileBy('a', 0, 2)).toBe(true);
    expect(items()[0]).toMatchObject({ h: 6 });
    actions.resizeTileBy('a', -10, -10);
    expect(items()[0]).toMatchObject({ w: 1, h: 2 });
  });

  it('treats a run of key presses as one undo step', () => {
    const { actions, items, clock } = setup();
    for (let i = 0; i < 3; i++) {
      clock.t += 100;
      actions.resizeTileBy('a', 0, 1);
    }
    expect(items()[0]).toMatchObject({ h: 7 });
    actions.undo();
    expect(items()[0]).toMatchObject({ h: 4 });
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
    actions.changeItems(without('a'));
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
    actions.changeItems(without('a'));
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
    actions.changeItems(without('b'));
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

  it('opens the tab of the same name when the other one was built somewhere else', () => {
    const second = (id: string) => ({ id, name: 'Two', items: [], alarmEntities: [] });
    const third = { id: 't3', name: 'Three', items: [], alarmEntities: [] };
    const { actions, store } = setup(doc([], [second('t2')]));
    actions.switchTab('t2');
    actions.replaceDocument(doc([], [second('other')]));
    expect(store.getState().history.present.activeTabId).toBe('other');
    actions.replaceDocument(doc([], [third, second('further')]));
    expect(store.getState().history.present.activeTabId).toBe('further');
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

describe('several panes selected', () => {
  it('names the one pane only when there is one', () => {
    const { store, actions } = setup();
    actions.selectTile('a');
    expect(store.getState()).toMatchObject({ selectedIds: ['a'], selectedTileId: 'a' });
    actions.toggleTile('b');
    expect(store.getState()).toMatchObject({ selectedIds: ['a', 'b'], selectedTileId: null });
    actions.changeItems(without('a'));
    expect(store.getState()).toMatchObject({ selectedIds: ['b'], selectedTileId: 'b' });
    actions.toggleTile('b');
    expect(store.getState()).toMatchObject({ selectedIds: [], selectedTileId: null });
  });
});

describe('the canvas', () => {
  it('changes any number of panes as one undo step', () => {
    const { store, actions, items } = setup();
    actions.changeItems((list) => list.map((it) => ({ ...it, x: it.x === 0 ? 4 : 0 })));
    expect(items().map((i) => i.x)).toEqual([4, 0]);
    actions.changeItems((list) => list);
    expect(store.getState().history.past).toHaveLength(1);
    actions.undo();
    expect(items().map((i) => i.x)).toEqual([0, 4]);
  });

  it('makes no step of something that changes nothing, and leaves Redo alone', () => {
    const { store, actions, items } = setup();
    actions.changeItems(without('a'));
    actions.undo();
    const { history } = store.getState();
    actions.changeItems((list) => list.map((it) => ({ ...it, props: { ...it.props } })));
    actions.updateTile('a', { w: 4 });
    actions.importLayout(JSON.stringify(history.present));
    expect(store.getState().history).toBe(history);
    actions.redo();
    expect(items().map((i) => i.id)).toEqual(['b']);
  });

  it('sends panes to another tab as one undo step, without their places on a phone', () => {
    const slot = { xs: { x: 0, y: 0, w: 4, h: 4 } };
    const { store, actions, items } = setup(
      doc(
        [
          tile('a', 0, 0, 4, 4, { layouts: slot }),
          tile('b', 4, 0, 4, 4, { layouts: { xs: { ...slot.xs, y: 4 } } }),
        ],
        [{ id: 't2', name: 'Garage', items: [tile('c', 0, 0, 4, 4)], alarmEntities: [] }],
      ),
    );
    actions.selectTiles(['a']);
    actions.sendToTab(['a'], 't2', (left, there, panes) => ({
      left,
      there: [...there, ...panes.map((p) => ({ ...p, y: 4 }))],
    }));
    const { history, selectedIds } = store.getState();
    expect(history.present.activeTabId).toBe('t1');
    expect(items().map((i) => [i.id, i.layouts?.xs?.y])).toEqual([['b', 0]]);
    expect(history.present.tabs[1].items.map((i) => [i.id, i.y, i.layouts])).toEqual([
      ['c', 0, undefined],
      ['a', 4, undefined],
    ]);
    expect(selectedIds).toEqual([]);
    actions.undo();
    expect(items().map((i) => i.id)).toEqual(['a', 'b']);
    expect(hasOverlaps(items())).toBe(false);
  });
});

describe('the snapshot before an edit', () => {
  const names = (mem: ReturnType<typeof setup>['mem']) =>
    ((mem.saved.snapshots as Array<{ name: string }> | null) ?? []).map((s) => s.name);

  it('is the dashboard as it was, made with the first change and only then', async () => {
    const { mem, actions, items } = setup();
    actions.setEditing(true);
    await Promise.resolve();
    expect(names(mem)).toEqual([]);
    actions.changeItems(without('a'));
    actions.changeItems(without('b'));
    await Promise.resolve();
    expect(names(mem)).toEqual(['Before edit']);
    const [kept] = mem.saved.snapshots as Array<{ state: DashboardState }>;
    expect(kept.state.tabs[0].items.map((i) => i.id)).toEqual(['a', 'b']);
    expect(items()).toEqual([]);
  });

  it('keeps the newest five, and one that got a name of its own', async () => {
    const { store, mem, actions } = setup();
    for (let i = 0; i < 7; i++) {
      actions.setEditing(true);
      actions.renameTab('t1', `Home ${i}`);
      await Promise.resolve();
      actions.setEditing(false);
      if (i === 0) actions.renameSnapshot(store.getState().snapshots[0].id, 'The old one');
    }
    expect(names(mem)).toEqual([...Array(5).fill('Before edit'), 'The old one']);
  });

  it('leaves one alone that somebody gave the same name', async () => {
    const { store, mem, actions } = setup();
    const own = actions.saveSnapshot('Before edit');
    for (let i = 0; i < 6; i++) {
      actions.setEditing(true);
      actions.renameTab('t1', `Home ${i}`);
      await Promise.resolve();
      actions.setEditing(false);
    }
    expect(names(mem)).toHaveLength(6);
    expect(store.getState().snapshots.at(-1)).toEqual(own);
  });

  it('is not made twice when Reset or Import keep the same dashboard', async () => {
    const { store, mem, actions } = setup();
    actions.setEditing(true);
    const before = store.getState().history.present;
    actions.resetLayout();
    actions.saveSnapshot('Before reset', before);
    await Promise.resolve();
    expect(names(mem)).toEqual(['Before reset']);
  });

  it('is not made for a change outside edit mode', async () => {
    const { mem, actions } = setup();
    actions.renameTab('t1', 'Other');
    await Promise.resolve();
    expect(names(mem)).toEqual([]);
  });
});

describe('tabs that were made', () => {
  const page = () => [tile('p', 0, 0, 12, 4)];
  const other = { id: 't2', name: 'Other', items: [], alarmEntities: [] };

  it('adds a whole dashboard of tabs as one step', () => {
    const { actions, store } = setup(doc(page(), [other]));
    actions.addTabs([
      { name: 'Home', items: [tile('x', 0, 0, 12, 4)] },
      { name: 'Upstairs', items: [] },
    ]);
    const { tabs, activeTabId } = store.getState().history.present;
    expect(tabs.map((t) => t.name)).toEqual(['Home', 'Other', 'Home 2', 'Upstairs']);
    expect(activeTabId).toBe(tabs[2].id);
    actions.undo();
    expect(store.getState().history.present.tabs).toHaveLength(2);
    actions.addTabs([]);
    expect(store.getState().history.present.tabs).toHaveLength(2);
  });

  it('puts them in the place of the open tab when that is empty', () => {
    const { actions, store } = setup(doc([], [{ id: 't2', name: 'Showcase', items: page() }]));
    const names = () => store.getState().history.present.tabs.map((t) => t.name);
    const made = [
      { name: 'Home', items: [tile('x', 0, 0, 12, 4)] },
      { name: 'Upstairs', items: [tile('y', 0, 0, 12, 4)] },
    ];
    actions.addTabs(made);
    expect(names()).toEqual(['Home', 'Upstairs', 'Showcase']);
    expect(activeTabOf(store.getState().history.present).name).toBe('Home');
    actions.undo();
    expect(names()).toEqual(['Home', 'Showcase']);
    // One that watches something has a use, also without a pane.
    actions.setActiveTabAlarmEntities(['binary_sensor.leak']);
    actions.addTabs(made);
    expect(names()).toEqual(['Home', 'Showcase', 'Home 2', 'Upstairs']);
  });

  it('takes a tab out that is in the way, in the same step', () => {
    const rest = [
      { id: 't2', name: 'Showcase', items: page() },
      { id: 't3', name: 'Mine', items: page() },
    ];
    const { actions, store } = setup(doc([], rest));
    const names = () => store.getState().history.present.tabs.map((t) => t.name);
    const made = [{ name: 'Showcase', items: [tile('x', 0, 0, 12, 4)] }];
    actions.addTabs(made, (tab) => tab.id === 't2');
    // And its name is free again.
    expect(names()).toEqual(['Showcase', 'Mine']);
    expect(activeTabOf(store.getState().history.present).items.map((i) => i.id)).toEqual(['x']);
    actions.undo();
    expect(names()).toEqual(['Home', 'Showcase', 'Mine']);
  });
});
