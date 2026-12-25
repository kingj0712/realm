// Pure grid math for Realm's dashboard canvas. No React, no RGL: everything
// here takes plain {x,y,w,h} rectangles in grid cells and returns new arrays,
// so it is trivially unit-testable and reusable by the editor, the starter
// generator, and migrations.
//
// Coordinate system: x/w in columns, y/h in rows. (0,0) is top-left.

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface GridItem extends Rect {
  id: string;
}

// One tile's new position after a drag or resize, as the grid reports it.
export interface LayoutChange extends Rect {
  id: string;
}

export type Breakpoint = 'lg' | 'md' | 'sm' | 'xs';

// Cell metrics in px. A pane that spans n rows is n * ROW_HEIGHT plus the
// gutters between them: 4 rows = 104, 8 = 216, 12 = 328. GRID_MARGIN is
// mirrored by --grid-gutter in src/styles/tokens.css; change both.
export const ROW_HEIGHT = 20;
export const GRID_MARGIN: readonly [number, number] = [8, 8];

// The grid as it is on screen: its width in px and its columns.
export interface GridMetrics {
  width: number;
  cols: number;
}

// The canonical (stored, edited) layout is always the 12-column desktop one.
// Narrower breakpoints are DERIVED from it at render time and never written
// back, which is what keeps a phone visit from rewriting the desktop layout.
export const CANONICAL_COLS = 12;

// Container-width thresholds (px) and column counts per breakpoint.
// Ordered widest first so breakpointForWidth can return the first match.
//
// md starts at 900, not 720, on purpose: a portrait tablet (768 viewport, 736
// container) then gets the 6-column layout, where a quarter-width pane renders
// as a 364px half. At 8 columns the same pane was a 178px quarter, as narrow
// as a phone half, and Calendar, Laundry, Thermostat and NAS were cut off.
// These are container widths: inside HA the sidebar comes off first.
export const BREAKPOINTS: ReadonlyArray<{ bp: Breakpoint; minWidth: number; cols: number }> = [
  { bp: 'lg', minWidth: 1024, cols: 12 },
  { bp: 'md', minWidth: 900, cols: 8 },
  { bp: 'sm', minWidth: 480, cols: 6 },
  { bp: 'xs', minWidth: 0, cols: 4 },
];

// Below this the canvas of edit mode is a list: a 12 column layout in fewer px has panes
// too narrow to recognize, let alone to drag (visual-language.md 9.3).
export const LIST_BELOW = 900;

export const colsOf = (bp: Breakpoint): number => BREAKPOINTS.find((b) => b.bp === bp)!.cols;

export function breakpointForWidth(width: number): { bp: Breakpoint; cols: number } {
  const hit = BREAKPOINTS.find((b) => width >= b.minWidth) ?? BREAKPOINTS[BREAKPOINTS.length - 1];
  return { bp: hit.bp, cols: hit.cols };
}

export function collides(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

// Reading order: top to bottom, then left to right. Used everywhere we need a
// stable "document order" for tiles that only have coordinates.
function byReadingOrder<T extends Rect>(a: T, b: T): number {
  return a.y - b.y || a.x - b.x;
}

export function bottomOf(items: readonly Rect[]): number {
  return items.reduce((max, it) => Math.max(max, it.y + it.h), 0);
}

// First top-left position where a w*h box fits without touching `items`,
// scanning rows from `startY` downward and columns left to right. Always
// succeeds: past the bottom of the layout every row is free.
export function findFreeSlot(
  items: readonly Rect[],
  w: number,
  h: number,
  cols: number,
  startY = 0,
): { x: number; y: number } {
  const width = Math.min(Math.max(1, w), cols);
  const limit = bottomOf(items) + 1;
  for (let y = Math.max(0, startY); y <= limit; y++) {
    for (let x = 0; x + width <= cols; x++) {
      const probe = { x, y, w: width, h };
      if (!items.some((it) => collides(probe, it))) return { x, y };
    }
  }
  return { x: 0, y: Math.max(limit, startY) };
}

// Width of a tile once its 12-col span is squeezed into `toCols`.
// Hand-tuned per breakpoint instead of a straight ratio so small tiles stay
// two-up on phones and nothing becomes an unreadable sliver.
export function scaleWidth(w: number, toCols: number, fromCols = CANONICAL_COLS): number {
  if (toCols >= fromCols) return Math.min(w, toCols);
  if (w >= fromCols) return toCols; // full-width stays full-width
  if (toCols <= 4) return w <= 3 ? 2 : toCols; // phone: half or full
  if (toCols <= 6) return w <= 4 ? 3 : toCols; // large phone / small tablet
  // Tablet: proportional, but never below 2 columns.
  return Math.min(toCols, Math.max(2, Math.round((w * toCols) / fromCols)));
}

// Reading order with stacks kept together: a pane that stands directly under
// another one of the same width, inside one band, comes right after it. Row by row,
// the lower half of a stack came after everything beside its upper half, and on a
// phone the second of two alarms ended up under a camera.
function inStacks<T extends Rect>(items: readonly T[]): T[] {
  const left = [...items].sort(byReadingOrder);
  const out: T[] = [];
  while (left.length > 0) {
    let it: T | undefined = left.shift();
    while (it) {
      out.push(it);
      const foot: number = it.y + it.h;
      const { x, w }: Rect = it;
      // Where nothing crosses this row a band ends, and with it the stack.
      const inBand = items.some((o) => o.y < foot && o.y + o.h > foot);
      const next = inBand ? left.findIndex((o) => o.x === x && o.w === w && o.y === foot) : -1;
      it = next < 0 ? undefined : left.splice(next, 1)[0];
    }
  }
  return out;
}

// A pane with nothing beside it gets the whole width: the last one of a section with an
// odd number of them. Half a page of nothing next to it, in a page that is closed
// everywhere else, looked like a pane that had not loaded.
const fillLoneRows = <T extends Rect>(items: readonly T[], cols: number): T[] =>
  items.map((it) => {
    const beside = items.some((o) => o !== it && o.y < it.y + it.h && it.y < o.y + o.h);
    return beside ? it : { ...it, x: 0, w: cols };
  });

// The order panes come in on a screen of `toCols` columns, when nobody has said
// otherwise. On a tablet's 8 columns the columns of the desktop survive, stacks and all.
// On 6 and 4 they do not, and there the order is all that is left of the layout.
export const reflowOrder = <T extends Rect>(items: readonly T[], toCols: number): T[] =>
  toCols > 6 ? [...items].sort(byReadingOrder) : inStacks(items);

// Panes laid out in the order they are given: heights stay, widths are scaled with
// scaleWidth, and each one goes to the first free slot at or below the row of the one
// before it. So the result never overlaps, and reads in that order.
export function layInOrder<T extends GridItem>(
  order: readonly T[],
  toCols: number,
  fromCols = CANONICAL_COLS,
): T[] {
  const placed: T[] = [];
  let cursorY = 0;
  for (const it of order) {
    const w = scaleWidth(it.w, toCols, fromCols);
    const slot = findFreeSlot(placed, w, it.h, toCols, cursorY);
    placed.push({ ...it, x: slot.x, y: slot.y, w });
    cursorY = slot.y;
  }
  return toCols > 6 ? placed : fillLoneRows(placed, toCols);
}

// Derive a narrower layout from the canonical one, in the reading order of the desktop.
export function reflow<T extends GridItem>(
  items: readonly T[],
  toCols: number,
  fromCols = CANONICAL_COLS,
): T[] {
  if (toCols >= fromCols) return items.map((it) => ({ ...it }));
  return layInOrder(reflowOrder(items, toCols), toCols, fromCols);
}

// Make a layout valid for `cols`: clamp sizes/positions into bounds, then
// move any tile that overlaps an earlier one (in reading order) to the
// nearest free slot below its current row. Tiles that were already fine are
// returned untouched, so repairing a healthy layout is a no-op.
// `pinned` tiles are placed first and never moved: used when the user just
// resized a tile, so its NEIGHBORS make room instead of the tile jumping.
export function repairLayout<T extends GridItem>(
  items: readonly T[],
  cols = CANONICAL_COLS,
  pinned: readonly string[] = [],
): {
  items: T[];
  moved: string[];
} {
  const accepted: T[] = [];
  const moved: string[] = [];
  const order = [...items].sort(
    (a, b) => Number(pinned.includes(b.id)) - Number(pinned.includes(a.id)) || byReadingOrder(a, b),
  );
  for (const original of order) {
    const w = Math.min(Math.max(1, Math.round(original.w)), cols);
    const h = Math.max(1, Math.round(original.h));
    const x = Math.min(Math.max(0, Math.round(original.x)), cols - w);
    const y = Math.max(0, Math.round(original.y));
    let next = { ...original, x, y, w, h };
    if (accepted.some((a) => collides(a, next))) {
      const slot = findFreeSlot(accepted, w, h, cols, y);
      next = { ...next, x: slot.x, y: slot.y };
    }
    if (next.x !== original.x || next.y !== original.y || next.w !== original.w || next.h !== original.h) {
      moved.push(original.id);
    }
    accepted.push(next);
  }
  // Preserve the caller's original array order (some callers render in it).
  const byId = new Map(accepted.map((a) => [a.id, a]));
  return { items: items.map((it) => byId.get(it.id)!), moved };
}

export function hasOverlaps(items: readonly Rect[]): boolean {
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      if (collides(items[i], items[j])) return true;
    }
  }
  return false;
}
