import { describe, expect, it } from 'vitest';
import { dice } from '../edit/sections/fixtures';
import type { LayoutItem } from '../edit/types';
import { showcaseLayout } from '../edit/sampleLayouts';
import { bottomOf, hasOverlaps } from './grid';
import {
  copyOfSection,
  insertSection,
  isHeader,
  moveSection,
  placeItem,
  removeSection,
  sectionIndexOf,
  sectionsOf,
} from './sections';

let next = 0;
const pane = (x: number, y: number, w = 3, h = 4, id = `p${next++}`): LayoutItem => ({
  id,
  type: 'ValueTile',
  x,
  y,
  w,
  h,
  props: {},
});
const header = (y: number, id: string): LayoutItem => ({
  ...pane(0, y, 12, 2, id),
  type: 'HeaderTile',
  props: { text: id },
});
// A: 0 to 6, B: 6 to 16, C: 16 to 22.
const page = () => [
  header(0, 'A'),
  pane(0, 2, 12, 4, 'a1'),
  header(6, 'B'),
  pane(0, 8, 6, 8, 'b1'),
  pane(6, 8, 6, 8, 'b2'),
  header(16, 'C'),
  pane(0, 18, 12, 4, 'c1'),
];
const at = (items: readonly LayoutItem[]) => Object.fromEntries(items.map((item) => [item.id, item.y]));
const order = (items: readonly LayoutItem[]) => sectionsOf(items).map((s) => s.id);

describe('reading the sections', () => {
  it('goes from header to header', () => {
    expect(
      sectionsOf(page()).map(({ id, title, top, bottom, items }) => [id, title, top, bottom, items.length]),
    ).toEqual([
      ['A', 'A', 0, 6, 2],
      ['B', 'B', 6, 16, 3],
      ['C', 'C', 16, 22, 2],
    ]);
    expect(sectionsOf([])).toEqual([]);
    expect(sectionsOf(showcaseLayout()).map((s) => s.title)).toHaveLength(7);
  });

  it('has one without a header for what stands above the first', () => {
    const [first] = sectionsOf([pane(0, 0), ...page().map((i) => ({ ...i, y: i.y + 4 }))]);
    expect(first).toMatchObject({ id: null, title: '', top: 0, bottom: 4 });
  });

  it('takes headers beside each other for one', () => {
    // The welcome page of old, which is still in somebody's dashboard: three cards in a row
    // that are headers.
    const cards = ['x', 'y', 'z'].map((id, i) => ({ ...header(2, id), x: 4 * i, w: 4, h: 5 }));
    expect(sectionsOf([header(0, 'A'), ...cards, header(7, 'B')])).toHaveLength(3);
  });

  it('knows which one a pane is in', () => {
    expect(sectionIndexOf(sectionsOf(page()), 'b2')).toBe(1);
    expect(sectionIndexOf(sectionsOf(page()), 'nobody')).toBe(-1);
  });
});

describe('changing them', () => {
  const block = [header(0, 'N'), pane(0, 2, 12, 8, 'n1')];

  it('inserts one after another and moves down what is below', () => {
    const after = insertSection(page(), block, 1);
    expect(at(after)).toEqual({ A: 0, a1: 2, N: 6, n1: 8, B: 16, b1: 18, b2: 18, C: 26, c1: 28 });
    expect(order(insertSection(page(), block, 0))).toEqual(['N', 'A', 'B', 'C']);
    expect(order(insertSection(page(), block))).toEqual(['A', 'B', 'C', 'N']);
    expect(at(insertSection([], block))).toEqual({ N: 0, n1: 2 });
  });

  it('moves a whole one up and down', () => {
    expect(at(moveSection(page(), 'C', 0))).toEqual({ C: 0, c1: 2, A: 6, a1: 8, B: 12, b1: 14, b2: 14 });
    expect(order(moveSection(page(), 'A', 1))).toEqual(['B', 'A', 'C']);
    expect(order(moveSection(page(), 'A', 99))).toEqual(['B', 'C', 'A']);
    const items = page();
    expect(moveSection(items, 'A', 0)).toBe(items);
    expect(moveSection(items, 'nobody', 2)).toBe(items);
  });

  it('takes one out and closes the gap', () => {
    expect(at(removeSection(page(), 'B'))).toEqual({ A: 0, a1: 2, C: 6, c1: 8 });
  });

  it('copies one with ids of its own', () => {
    const items = page();
    items[3].layouts = { xs: { x: 0, y: 0, w: 4, h: 4 } };
    let n = 0;
    const copy = copyOfSection(sectionsOf(items)[1], () => `copy${n++}`);
    expect(copy.map(({ id, y, layouts }) => [id, y, layouts])).toEqual([
      ['copy0', 0, undefined],
      ['copy1', 2, undefined],
      ['copy2', 2, undefined],
    ]);
    expect(copy[0].props).not.toBe(items[2].props);
  });

  it('keeps the rows somebody left empty, and what did not move', () => {
    const items = [...page(), header(30, 'D')];
    const after = insertSection(items, block, 1);
    // Eight empty rows above D before, eight after.
    expect(at(after).D - at(after).c1 - 4).toBe(8);
    expect(after[0]).toBe(items[0]);
    expect(after[1]).toBe(items[1]);
  });

  it('never puts a pane on another one, whatever the page looks like', () => {
    for (let seed = 0; seed < 3000; seed++) {
      const items = untidyPage(seed);
      const { below, one } = dice(seed + 1e6);
      const heads = sectionsOf(items).flatMap((s) => s.id ?? []);
      const id = one(heads);
      const results = [
        insertSection(items, block, below(heads.length + 2)),
        moveSection(items, id, below(heads.length + 1)),
        removeSection(items, id),
        placeItem(items, pane(0, 0, one([3, 6, 12]), one([4, 8]), 'new'), { near: one(items).id }),
        placeItem(items, pane(0, 0, 3, 4, 'new'), { x: below(14), y: below(bottomOf(items) + 3) }),
      ];
      results.forEach((result, i) => {
        const why = `seed ${seed}, action ${i}`;
        expect(hasOverlaps(result), why).toBe(false);
        expect(
          result.every((item) => item.y >= 0 && item.x + item.w <= 12),
          why,
        ).toBe(true);
      });
      const [inserted, moved, removed, near] = results;
      expect(inserted).toHaveLength(items.length + block.length);
      // Nothing is lost, and the other sections keep their order and what is in them.
      expect(new Set(moved.map((i) => i.id))).toEqual(new Set(items.map((i) => i.id)));
      expect(order(moved).filter((s) => s !== id)).toEqual(order(items).filter((s) => s !== id));
      expect(shapes(moved)).toEqual(shapes(items));
      expect(order(removed)).toEqual(order(items).filter((s) => s !== id));
      expect(near).toHaveLength(items.length + 1);
    }
  });
});

// How the panes of each section stand to each other.
const shapes = (items: readonly LayoutItem[]) =>
  Object.fromEntries(
    sectionsOf(items).map((s) => [s.id, s.items.map((i) => [i.id, i.x, i.y - s.top, i.w, i.h].join())]),
  );

// Panes anywhere, some of them hanging down beside the next header.
function untidyPage(seed: number): LayoutItem[] {
  const { below, one } = dice(seed);
  const items: LayoutItem[] = [];
  const free = (item: LayoutItem) => !hasOverlaps([...items, item]);
  let y = below(3);
  for (let s = 0; s < 2 + below(5); s++) {
    const w = seed % 4 === 0 ? one([6, 12]) : 12;
    const head = { ...header(y, `s${s}`), w };
    while (!free(head)) head.y += 1;
    items.push(head);
    y = head.y;
    for (let i = 0; i < below(6); i++) {
      const item = pane(below(12), y + below(9), 1 + below(6), 1 + below(12));
      item.w = Math.min(item.w, 12 - item.x);
      if (free(item)) items.push(item);
    }
    y += 2 + below(8);
  }
  return items;
}

describe('one more pane', () => {
  it('stands where it was dropped when there is room', () => {
    const items = [header(0, 'A'), pane(0, 2)];
    expect(placeItem(items, pane(0, 0, 3, 4, 'n'), { x: 6, y: 2 }).at(-1)).toMatchObject({ x: 6, y: 2 });
    expect(placeItem(items, pane(0, 0, 6, 4, 'n'), { x: 10, y: 2 }).at(-1)).toMatchObject({ x: 6, y: 2 });
  });

  it('takes the first gap of its section', () => {
    const items = [header(0, 'A'), pane(0, 2, 9, 4), header(6, 'B'), pane(0, 8, 12, 4)];
    expect(placeItem(items, pane(0, 0, 3, 4, 'n'), { near: 'A' }).at(-1)).toMatchObject({ x: 9, y: 2 });
  });

  it('gets a row of its own at the end of a full section, above the next header', () => {
    const after = placeItem(page(), pane(0, 0, 3, 4, 'n'), { near: 'a1' });
    expect(at(after)).toMatchObject({ n: 6, B: 10, b1: 12, C: 20 });
    expect(sectionsOf(after)[0].items.map((i) => i.id)).toEqual(['A', 'a1', 'n']);
    // Dropped on a pane it does the same.
    expect(at(placeItem(page(), pane(0, 0, 3, 4, 'n'), { x: 3, y: 3 }))).toMatchObject({ n: 6, B: 10 });
  });

  it('goes to the end when nobody knows the place', () => {
    expect(placeItem(page(), pane(0, 0, 3, 4, 'n'), { near: 'nobody' }).at(-1)).toMatchObject({
      x: 0,
      y: 22,
    });
    expect(isHeader(page()[0])).toBe(true);
  });
});
