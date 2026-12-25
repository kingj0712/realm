// Moving panes without a mouse: one step, to a section, to the next free place. The
// keyboard and the Move menu both use these. Pure.

import {
  CANONICAL_COLS,
  bottomOf,
  collides,
  findFreeSlot,
  type GridItem,
  type LayoutChange,
} from '../../layout/grid';
import { around, type Point } from './geometry';
import { swapRects } from './landing';
import { isSectionHeader, readingOrder, sectionsOf, type Piece } from '../../layout/sections';
import { cleanBreaks, openRows } from './sections';

export type Direction = 'left' | 'right' | 'up' | 'down';
export const STEPS: Record<Direction, Point> = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
};

export type Step =
  | { kind: 'moved'; rects: LayoutChange[] }
  | { kind: 'swapped'; rects: LayoutChange[]; with: string }
  | { kind: 'blocked' };

const isFree = (rects: readonly LayoutChange[], others: readonly GridItem[]) =>
  !rects.some((r) => others.some((o) => collides(r, o)));

// One press of an arrow. A cell further when that is free, else the two trade places,
// else over the neighbor to the next place that fits. So a pane gets anywhere in a
// dashboard without holes, where a step of one cell alone would get it nowhere.
export function stepPanes(
  items: readonly Piece[],
  ids: readonly string[],
  direction: Direction,
  cols = CANONICAL_COLS,
): Step {
  const held = items.filter((it) => ids.includes(it.id));
  if (held.length === 0) return { kind: 'blocked' };
  const others = items.filter((it) => !ids.includes(it.id));
  const { x: dx, y: dy } = STEPS[direction];
  const box = around(held);
  const end = bottomOf(items);
  // How often the step can be made before it leaves the page. Down it never does, but
  // under the last pane there is only more of nothing.
  const room = { left: box.x, right: cols - box.x - box.w, up: box.y, down: end - box.y }[direction];
  const at = (n: number): LayoutChange[] =>
    held.map(({ id, x, y, w, h }) => ({ id, x: x + n * dx, y: y + n * dy, w, h }));
  if (room >= 1 && isFree(at(1), others)) return { kind: 'moved', rects: at(1) };

  if (held.length === 1) {
    const [own] = held;
    const touching = others.filter(
      (o) => !isSectionHeader(o, cols) && collides({ ...own, x: own.x + dx, y: own.y + dy }, o),
    );
    for (const neighbor of touching) {
      const rects = swapRects(items, own, neighbor, cols);
      if (rects) return { kind: 'swapped', rects, with: neighbor.id };
    }
  }
  for (let n = 2; n <= room; n++) {
    if (isFree(at(n), others)) return { kind: 'moved', rects: at(n) };
  }
  return { kind: 'blocked' };
}

// Panes this one can trade places with, in reading order.
export const swapPartners = <T extends Piece>(
  items: readonly T[],
  id: string,
  cols = CANONICAL_COLS,
): T[] => {
  const own = items.find((it) => it.id === id);
  if (!own) return [];
  return readingOrder(items).filter(
    (it) => it.id !== id && !isSectionHeader(it, cols) && swapRects(items, own, it, cols),
  );
};

// Put panes that are not in `items` yet into the rows from `top` to `bottom`, as they
// stand to each other. When there is no room the rows open at `bottom`, and what is below
// moves down.
export function settle<T extends Piece>(
  items: readonly T[],
  fresh: readonly T[],
  top: number,
  bottom: number,
  cols = CANONICAL_COLS,
): T[] {
  const box = around(fresh);
  const w = Math.min(box.w, cols);
  const slot = findFreeSlot(items, w, box.h, cols, top);
  const shift = (x: number, y: number) =>
    fresh.map((it) => ({ ...it, x: it.x - box.x + x, y: it.y - box.y + y }));
  const isLast = bottom >= bottomOf(items);
  if (slot.y + box.h <= bottom || isLast) return [...items, ...shift(slot.x, slot.y)];
  return [...openRows(items, bottom, box.h), ...shift(0, bottom)];
}

// Into the section with this header: its first free place, or a new row at its end.
export function toSection<T extends Piece>(
  items: readonly T[],
  ids: readonly string[],
  header: string,
  cols = CANONICAL_COLS,
): T[] {
  const held = items.filter((it) => ids.includes(it.id) && it.id !== header);
  const rest = items.filter((it) => !held.includes(it));
  const section = sectionsOf(rest, cols).find((s) => s.header?.id === header);
  if (!section || held.length === 0) return items as T[];
  return settle(rest, held, section.top, section.bottom, cols);
}

// At the end of the tab: in the last band when there is room, else under it. A section
// always goes under it.
export function atEnd<T extends Piece>(items: readonly T[], fresh: readonly T[], cols = CANONICAL_COLS): T[] {
  const end = bottomOf(items);
  const top = fresh.some((it) => isSectionHeader(it, cols))
    ? end
    : Math.max(0, ...cleanBreaks(items).filter((y) => y < end));
  return settle(items, fresh, top, end, cols);
}

// After a pane: the next place from its row on, in its section if there is room. Without
// one: at the end.
export function after<T extends Piece>(
  items: readonly T[],
  fresh: readonly T[],
  id: string | null,
  cols = CANONICAL_COLS,
): T[] {
  const own = id === null ? undefined : items.find((it) => it.id === id);
  if (!own) return atEnd(items, fresh, cols);
  const section = sectionsOf(items, cols).find((s) => s.items.includes(own));
  return settle(items, fresh, own.y, section?.bottom ?? bottomOf(items), cols);
}

// Another size for a pane that has its rows to itself: what is below moves down for it, or
// comes up after it, as under a paragraph that gets longer. Null when something stands
// beside it, or when it would go over the edge. Then it takes more than rows.
export function resizeAlone<T extends Piece>(
  items: readonly T[],
  id: string,
  span: { w: number; h: number },
  cols = CANONICAL_COLS,
): T[] | null {
  const own = items.find((it) => it.id === id);
  if (!own || own.x + span.w > cols) return null;
  const others = items.filter((it) => it.id !== id);
  const bottom = own.y + own.h;
  if (others.some((it) => it.y < bottom && it.y + it.h > own.y)) return null;
  const next = Math.min(Infinity, ...others.filter((it) => it.y >= bottom).map((it) => it.y));
  // Rows that were empty under it are used before anything has to move.
  const rows = span.h < own.h ? span.h - own.h : Math.max(0, own.y + span.h - next);
  return items.map((it) =>
    it.id === id ? { ...it, ...span } : it.y >= bottom && rows !== 0 ? { ...it, y: it.y + rows } : it,
  );
}

// The pane that is nearest to where something was that is gone, for the focus.
export function neighborOf(items: readonly GridItem[], gone: GridItem): string | null {
  let best: string | null = null;
  let least = Infinity;
  for (const it of items) {
    const off = Math.abs(it.y - gone.y) * 4 + Math.abs(it.x - gone.x);
    if (off < least) [best, least] = [it.id, off];
  }
  return best;
}
