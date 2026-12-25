// The order somebody gave the panes on a phone or a small tablet.
//
// The document has room for a second layout per breakpoint (`layouts` on an item), and
// edit mode on a narrow screen writes the order of the panes in it, as the places that
// order gives. It never touches the 12 column layout. Pure.
//
// Notes to self:
// - It is an order and not a layout: widths and heights follow the pane. So when a pane
//   is added, resized or deleted on the desktop the places are worked out again, with
//   keepOrders in the store. Without that, one new pane would throw the order away,
//   because a layout that lacks a pane cannot be used as it is.
// - A height somebody wrote into the file by hand is not the one the pane has on the
//   desktop, and it stays.
// - No React and nothing of the editor: the grid needs it to show a dashboard.

import {
  breakpointForWidth,
  colsOf,
  hasOverlaps,
  layInOrder,
  reflowOrder,
  type Breakpoint,
  type GridItem,
  type Rect,
} from './grid';

export interface Ordered extends GridItem {
  layouts?: Partial<Record<Breakpoint, Rect>>;
}

// The breakpoints an order can be given for: the ones where edit mode is a list.
export type NarrowBreakpoint = 'sm' | 'xs';
export const NARROW: readonly NarrowBreakpoint[] = ['sm', 'xs'];

export const narrowBreakpoint = (width: number): NarrowBreakpoint =>
  breakpointForWidth(width).bp === 'xs' ? 'xs' : 'sm';

export const hasOrder = (items: readonly Ordered[], bp: Breakpoint): boolean =>
  items.some((it) => it.layouts?.[bp]);

// The panes in the order this breakpoint shows them. One without a place of its own comes
// after the pane it follows on the desktop.
export function orderOn<T extends Ordered>(items: readonly T[], bp: Breakpoint): T[] {
  const natural = reflowOrder(items, colsOf(bp));
  if (!hasOrder(items, bp)) return natural;
  const placed = natural
    .filter((it) => it.layouts?.[bp])
    .sort((a, b) => a.layouts![bp]!.y - b.layouts![bp]!.y || a.layouts![bp]!.x - b.layouts![bp]!.x);
  natural.forEach((it, i) => {
    if (it.layouts?.[bp]) return;
    const before = i === 0 ? -1 : placed.indexOf(natural[i - 1]);
    placed.splice(before + 1, 0, it);
  });
  return placed;
}

// The layout to show. Null: nobody has said anything about this breakpoint.
export function layoutOn<T extends Ordered>(items: readonly T[], bp: Breakpoint): T[] | null {
  if (!hasOrder(items, bp)) return null;
  const own = items.map((it) => ({ ...it, ...it.layouts?.[bp] }));
  if (items.every((it) => it.layouts?.[bp]) && !hasOverlaps(own)) return own;
  return layInOrder(orderOn(items, bp), colsOf(bp));
}

const rectOf = ({ x, y, w, h }: Rect): Rect => ({ x, y, w, h });
const sameRect = (a: Rect | undefined, b: Rect) =>
  a !== undefined && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;

// Write an order down. Items whose place does not change stay the same objects.
export function withOrder<T extends Ordered>(
  items: readonly T[],
  bp: Breakpoint,
  ids: readonly string[],
): T[] {
  const byId = new Map(items.map((it) => [it.id, it]));
  const order = ids.flatMap((id) => byId.get(id) ?? []);
  const laid = new Map(layInOrder(order, colsOf(bp)).map((it) => [it.id, rectOf(it)]));
  return items.map((it) => {
    const rect = laid.get(it.id);
    return !rect || sameRect(it.layouts?.[bp], rect) ? it : { ...it, layouts: { ...it.layouts, [bp]: rect } };
  });
}

// After an edit on the desktop: the same order, with what was added in it, without what is
// gone, and with the sizes the panes have now.
export function keepOrders<T extends Ordered>(before: readonly T[], next: readonly T[]): T[] {
  let items = next as T[];
  for (const bp of ['md', ...NARROW] as Breakpoint[]) {
    if (!hasOrder(next, bp)) continue;
    const was = new Map(before.map((it) => [it.id, it]));
    const same =
      before.length === next.length &&
      next.every((it) => {
        const old = was.get(it.id);
        return old && old.w === it.w && old.h === it.h && it.layouts?.[bp];
      });
    if (same) continue;
    const cols = colsOf(bp);
    const order = orderOn(items, bp).map((it) => {
      const slot = it.layouts?.[bp];
      const old = was.get(it.id);
      // By hand: it is not what the old size of the pane gives.
      const byHand = slot && old && slot.h !== old.h ? slot.h : null;
      return byHand === null ? it : { ...it, h: byHand };
    });
    const laid = new Map(layInOrder(order, cols).map((it) => [it.id, rectOf(it)]));
    items = items.map((it) => {
      const rect = laid.get(it.id)!;
      return sameRect(it.layouts?.[bp], rect) ? it : { ...it, layouts: { ...it.layouts, [bp]: rect } };
    });
  }
  return items;
}
