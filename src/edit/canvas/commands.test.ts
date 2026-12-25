import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { subscribeToasts, type ToastRequest } from '../../components/toasts';
import { hasOverlaps } from '../../layout/grid';
import { orderOn } from '../../layout/phoneOrder';
import { activeTabOf, getDashboardStore } from '../../state';
import type { LayoutItem } from '../types';
import { canvasStore } from './canvasStore';
import { changeBetween, doing } from './changes';
import {
  copySelected,
  droppedOrder,
  duplicateSelected,
  edgeAfterSelected,
  moveInOrder,
  moveSelected,
  moveSelectedToTab,
  pastePanes,
  placeNext,
  placePane,
  placeSection,
  redoLast,
  removeSelected,
  removeTiles,
  resizeSelected,
  steppedOrder,
  stepSize,
  undoLast,
} from './commands';
import { edgesFor } from './rowDrag';
import { panes } from './testPanes';

const store = getDashboardStore();
const { actions } = store.getState();
const items = () => activeTabOf(store.getState().history.present).items;
const ids = () => items().map((it) => it.id);
const at = (id: string) => {
  const { x, y, w, h } = items().find((it) => it.id === id)!;
  return [x, y, w, h];
};
const steps = () => store.getState().history.past.length;
const said = () => canvasStore.getState().said?.text;
const asItems = (...lines: string[]) => panes(...lines).map((it) => ({ ...it, props: {} })) as LayoutItem[];

let toasts: ToastRequest[] = [];
let gone: ToastRequest[] = [];
let stop = () => {};
beforeEach(() => {
  // A minute between two tests, or their edits fold into one undo step.
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 60_000 });
  toasts = [];
  gone = [];
  stop = subscribeToasts(
    (toast) => toasts.push(toast),
    (toast) => gone.push(toast),
  );
  actions.changeItems(() => asItems('H', 'abcd', 'H', 'eeff'));
  actions.setEditing(true);
  // The one of the test before went with that.
  gone = [];
});
afterEach(() => {
  stop();
  vi.useRealTimers();
});

describe('every command is one undo step', () => {
  const commands: Array<[string, () => void]> = [
    ['move', () => moveSelected('right')],
    ['duplicate', duplicateSelected],
    ['delete', removeSelected],
    ['size', () => resizeSelected('L')],
    [
      'paste',
      () => {
        copySelected();
        pastePanes();
      },
    ],
  ];
  for (const [name, run] of commands) {
    for (const id of ['b', 'H1']) {
      if (id === 'H1' && (name === 'size' || name === 'move')) continue;
      it(`${name} of ${id === 'b' ? 'a pane' : 'a section'}`, () => {
        actions.selectTile(id);
        const before = items();
        const count = steps();
        run();
        expect(steps()).toBe(count + 1);
        expect(hasOverlaps(items())).toBe(false);
        actions.undo();
        expect(items()).toBe(before);
      });
    }
  }
});

it('a section goes down, and there is nothing under the last one', () => {
  actions.selectTile('H1');
  moveSelected('down');
  expect(at('H1')).toEqual([0, 6, 12, 2]);
  expect(at('a')).toEqual([0, 8, 3, 4]);
  expect(at('H2')).toEqual([0, 0, 12, 2]);
  moveSelected('down');
  expect(said()).toBe('Already the last section');
});

it('deleting a section takes its panes and its rows, the header alone leaves them', () => {
  actions.selectTile('H1');
  removeSelected();
  expect(ids()).toEqual(['H2', 'e', 'f']);
  expect(at('H2')).toEqual([0, 0, 12, 2]);
  expect(toasts.at(-1)?.title).toMatch(/and its 4 panes$/);
  toasts.at(-1)!.action!.run();
  expect(ids()).toHaveLength(8);
  removeTiles(['H2'], { headerOnly: true });
  expect(ids()).toEqual(['H1', 'a', 'b', 'c', 'd', 'e', 'f']);
  expect(at('e')).toEqual([0, 6, 6, 4]);
});

it('the toast does not undo what was done after it', () => {
  actions.selectTile('a');
  removeSelected();
  const { tabs, activeTabId } = store.getState().history.present;
  // Looking at another tab is no change, so the offer stands.
  actions.switchTab(tabs.find((t) => t.id !== activeTabId)!.id);
  actions.switchTab(activeTabId);
  expect(gone).toEqual([]);
  actions.renameTab(activeTabId, 'Other');
  // Its button could do nothing any more, so it is not there any more.
  expect(gone).toEqual([toasts.at(-1)]);
  toasts.at(-1)!.action!.run();
  expect(ids()).not.toContain('a');
  // Nor that.
  expect(activeTabOf(store.getState().history.present).name).toBe('Other');
});

it('what is pasted is a layout before it is on the page, wherever it is from', () => {
  const piece = (id: string, x: number, w: number): LayoutItem => ({
    id,
    type: 'ValueTile',
    x,
    y: 0,
    w,
    h: 4,
    props: {},
  });
  pastePanes([piece('one', 0, 6), piece('two', 3, 6), piece('three', 9, 9)]);
  expect(items()).toHaveLength(11);
  expect(hasOverlaps(items())).toBe(false);
  expect(items().every((it) => it.x + it.w <= 12)).toBe(true);
});

it('a section that goes to another tab leaves no rows behind', () => {
  const { tabs, activeTabId } = store.getState().history.present;
  const other = tabs.find((t) => t.id !== activeTabId)!;
  actions.selectTile('H1');
  moveSelectedToTab(other.id);
  expect(ids()).toEqual(['H2', 'e', 'f']);
  expect(at('H2')).toEqual([0, 0, 12, 2]);
});

describe('undo goes where it happened', () => {
  let shown: ToastRequest[] = [];
  beforeEach(() => {
    stop();
    shown = [];
    stop = subscribeToasts(
      (toast) => shown.push(toast),
      (gone) => (shown = shown.filter((toast) => toast !== gone)),
    );
  });
  const goTo = () => canvasStore.getState().goTo?.id;

  it('selects what came back, and takes the message down', () => {
    actions.selectTile('b');
    removeSelected();
    expect(goTo()).toBe('a');
    expect(shown).toHaveLength(1);
    undoLast();
    expect(shown).toHaveLength(0);
    expect(store.getState().selectedIds).toEqual(['b']);
    expect(goTo()).toBe('b');
    expect(said()).toMatch(/ is back$/);
    redoLast();
    expect(ids()).not.toContain('b');
    expect(said()).toMatch(/^Redone: deleted /);
  });

  it('is a section again, or the place beside something that is gone', () => {
    actions.selectTile('H1');
    removeSelected();
    undoLast();
    expect(store.getState().selectedTileId).toBe('H1');
    expect(said()).toMatch(/and its 4 panes are back$/);
    actions.selectTile('d');
    const id = placeNext({ type: 'ValueTile', w: 3, h: 4, props: {} });
    undoLast();
    expect(ids()).not.toContain(id);
    expect(ids()).toContain(goTo());
    expect(said()).toMatch(/^Undone: added /);
  });

  describe('on the tab it happened on', () => {
    const open = () => store.getState().history.present.activeTabId;
    let [one, two] = ['', ''];
    beforeEach(() => {
      [one, two] = ['one', 'two'];
      actions.replaceDocument({
        version: 5,
        activeTabId: one,
        tabs: [
          { id: one, name: 'Home', items: asItems('H', 'abcd'), alarmEntities: [] },
          { id: two, name: 'Garage', items: asItems('H', 'efgh'), alarmEntities: [] },
        ],
      });
      actions.switchTab(one);
    });

    it('also when somebody has looked at another one in between', () => {
      removeTiles(['b']);
      actions.switchTab(two);
      undoLast();
      expect([open(), store.getState().selectedTileId]).toEqual([one, 'b']);
      redoLast();
      expect(open()).toBe(one);
      expect(ids()).not.toContain('b');
      expect(goTo()).toBe('a');
      undoLast();
      actions.switchTab(two);
      redoLast();
      expect(open()).toBe(one);
      actions.switchTab(two);
      undoLast();
      expect([open(), store.getState().selectedTileId]).toEqual([one, 'b']);
    });

    it('one after the other, there and back', () => {
      removeTiles(['b']);
      actions.switchTab(two);
      removeTiles(['g']);
      const seen: string[] = [];
      for (const step of [undoLast, undoLast, redoLast, redoLast]) {
        step();
        seen.push(open());
      }
      expect(seen).toEqual([two, one, one, two]);
    });

    it('of what went from one to the other it stays where somebody looks', () => {
      actions.selectTile('b');
      moveSelectedToTab(two);
      undoLast();
      expect([open(), store.getState().selectedTileId]).toEqual([one, 'b']);
      actions.switchTab(two);
      redoLast();
      expect([open(), store.getState().selectedTileId]).toEqual([two, 'b']);
    });

    it('and on the tab itself, as long as there is one', () => {
      actions.renameTab(two, 'Barn');
      undoLast();
      expect(open()).toBe(two);
      actions.switchTab(two);
      actions.deleteTab(two);
      expect(open()).toBe(one);
      undoLast();
      expect(open()).toBe(two);
      redoLast();
      expect(open()).toBe(one);
      undoLast();
    });
  });

  it('selects nothing outside edit mode: nobody has anything in the hand there', () => {
    actions.selectTile('H1');
    removeSelected();
    actions.setEditing(false);
    shown.at(-1)!.action!.run();
    expect(ids()).toContain('H1');
    expect(store.getState().selectedIds).toEqual([]);
    actions.setEditing(true);
    expect(store.getState().selectedIds).toEqual([]);
  });

  it('knows which section was moved, also when it is the larger one', () => {
    actions.changeItems(() => asItems('H', 'abc.', 'H', 'e...'));
    actions.selectTile('H1');
    moveSelected('down');
    const { past, present } = store.getState().history;
    expect(doing(changeBetween(past.at(-1)!, present)!)).toMatch(/ and its 3 panes$/);
    undoLast();
    expect(store.getState().selectedTileId).toBe('H1');
    redoLast();
    expect(store.getState().selectedTileId).toBe('H1');
    // The same on a phone, by its order.
    moveInOrder('H1', -1, 'xs');
    undoLast();
    expect(store.getState().selectedTileId).toBe('H1');
  });

  it('goes on with the next row in a list, and not with what is near on a desk', () => {
    // On the phone c comes first.
    moveInOrder('c', -1, 'xs');
    moveInOrder('c', -1, 'xs');
    canvasStore.setState({ list: 'xs' });
    removeTiles(['c']);
    expect(goTo()).toBe('a');
    removeTiles(['f']);
    expect(goTo()).toBe('e');
    canvasStore.setState({ list: null });
  });
});

it('a copy goes behind the pane it was made of, and is what is selected', () => {
  actions.selectTile('e');
  duplicateSelected();
  const { selectedTileId } = store.getState();
  expect(at(selectedTileId!)).toEqual([0, 12, 6, 4]);
});

it('panes go to another tab and back with an undo', () => {
  const home = store.getState().history.present.activeTabId;
  const other = store.getState().history.present.tabs.find((t) => t.id !== home)!;
  actions.selectTiles(['a', 'b']);
  moveSelectedToTab(other.id);
  expect(ids()).toEqual(['H1', 'c', 'd', 'H2', 'e', 'f']);
  // Their places stay free: only the panes that were sent are gone.
  expect(at('c')).toEqual([6, 2, 3, 4]);
  const there = store.getState().history.present.tabs.find((t) => t.id === other.id)!.items;
  expect(there.map((it) => it.id)).toEqual(expect.arrayContaining(['a', 'b']));
  expect(hasOverlaps(there)).toBe(false);
  toasts.at(-1)!.action!.run();
  expect(ids()).toHaveLength(8);
});

it('sizes step to the next one that fits, and with Alt by a cell', () => {
  actions.changeItems(() => asItems('H', 'a...', '....'));
  actions.selectTile('a');
  stepSize('right', false);
  expect(at('a')).toEqual([0, 2, 6, 4]);
  stepSize('down', false);
  expect(at('a')).toEqual([0, 2, 6, 8]);
  stepSize('left', false);
  stepSize('left', false);
  expect(at('a')).toEqual([0, 2, 3, 8]);
  expect(said()).toBe('It does not get smaller');
  stepSize('right', true);
  expect(at('a')).toEqual([0, 2, 4, 8]);
});

it('a size by the keyboard that cannot be says why, and one that can says which', () => {
  const refused = () => canvasStore.getState().refused?.text;
  actions.selectTiles(['a', 'b']);
  stepSize('down', false);
  expect([refused(), said()]).toEqual(['One pane at a time', 'One pane at a time']);
  actions.selectTile('H1');
  stepSize('down', false);
  expect(refused()).toBe('A section has no size');
  actions.changeItems(() => asItems('H', 'a...', '....'));
  actions.selectTile('a');
  stepSize('down', true);
  expect(said()).toBe('Own size, 3 by 5');
});

describe('something new', () => {
  const spec = { type: 'ValueTile', w: 3, h: 4, props: { label: 'New' } };

  it('lands where it was dropped', () => {
    const landing = { kind: 'row', y: 6, rows: 4, rects: [{ id: 'n', x: 3, y: 6, w: 3, h: 4 }] } as const;
    expect(placePane(spec, { ...landing, rects: [...landing.rects] })).toBe('n');
    expect(at('n')).toEqual([3, 6, 3, 4]);
    expect(at('H2')).toEqual([0, 10, 12, 2]);
    expect(store.getState().selectedTileId).toBe('n');
    expect(placePane(spec, { kind: 'use', id: 'a' })).toBeNull();
  });

  it('or after the selected pane, for the keyboard', () => {
    actions.selectTile('e');
    const id = placeNext(spec);
    expect(at(id)).toEqual([0, 12, 3, 4]);
    expect(canvasStore.getState().goTo).toEqual({ id, stay: false });
    // Out of a list the keyboard stays in the list.
    const next = placeNext(spec, true);
    expect(canvasStore.getState().goTo).toEqual({ id: next, stay: true });
  });

  it('a section goes after the one the selected pane is in, for the keyboard', () => {
    actions.selectTile('b');
    expect(edgeAfterSelected()).toBe('H2');
    actions.selectTile('e');
    expect(edgeAfterSelected()).toBeNull();
    actions.selectTile(null);
    expect(edgeAfterSelected()).toBeNull();
  });

  it('a section goes in front of another, or to the end', () => {
    placeSection(
      asItems('H', 'xy..').map((it) => ({ ...it, id: `new-${it.id}` })),
      'H2',
    );
    expect(at('new-H1')).toEqual([0, 6, 12, 2]);
    expect(at('new-x')).toEqual([0, 8, 3, 4]);
    expect(at('H2')).toEqual([0, 12, 12, 2]);
    placeSection(
      asItems('H', 'z...').map((it) => ({ ...it, id: `last-${it.id}` })),
      null,
    );
    expect(at('last-H1')).toEqual([0, 18, 12, 2]);
    expect(hasOverlaps(items())).toBe(false);
  });
});

describe('the order on a phone', () => {
  it('a pane goes one place, a header with its section', () => {
    const order = asItems('H', 'ab..', 'H', 'c...');
    expect(steppedOrder(order, 'b', -1)).toEqual(['H1', 'b', 'a', 'H2', 'c']);
    expect(steppedOrder(order, 'H2', -1)).toEqual(['H2', 'c', 'H1', 'a', 'b']);
    expect(steppedOrder(order, 'H1', 1)).toEqual(['H2', 'c', 'H1', 'a', 'b']);
    expect(steppedOrder(order, 'c', 1)).toBeNull();
    expect(steppedOrder(order, 'H1', -1)).toBeNull();
  });

  it('is written down for this screen only', () => {
    const before = items().map(({ x, y, w, h }) => [x, y, w, h]);
    moveInOrder('b', -1, 'xs');
    expect(orderOn(items(), 'xs').map((it) => it.id)).toEqual(['H1', 'b', 'a', 'c', 'd', 'H2', 'e', 'f']);
    expect(orderOn(items(), 'sm').map((it) => it.id)).toEqual(['H1', 'a', 'b', 'c', 'd', 'H2', 'e', 'f']);
    expect(items().map(({ x, y, w, h }) => [x, y, w, h])).toEqual(before);
    expect(said()).toMatch(/place 2 of 8$/);
  });
});

it('a row goes before any other, a header with its section and only between two', () => {
  const order = asItems('H', 'ab..', 'H', 'c...');
  expect(droppedOrder(order, 'c', 0)).toEqual(['c', 'H1', 'a', 'b', 'H2']);
  expect(droppedOrder(order, 'a', 5)).toEqual(['H1', 'b', 'H2', 'c', 'a']);
  expect(droppedOrder(order, 'H2', 0)).toEqual(['H2', 'c', 'H1', 'a', 'b']);
  expect(droppedOrder(order, 'H1', 5)).toEqual(['H2', 'c', 'H1', 'a', 'b']);
  // On either side of itself it stays.
  expect([1, 2].map((at) => droppedOrder(order, 'a', at))).toEqual([null, null]);
  expect([0, 1, 3].map((at) => droppedOrder(order, 'H1', at))).toEqual([null, null, null]);
  expect(edgesFor(order, 'a')).toEqual([0, 1, 2, 3, 4, 5]);
  expect(edgesFor(order, 'H1')).toEqual([0, 3, 5]);
});
