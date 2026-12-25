// Where something that is held over the canvas would land. Pure: rectangles in, one
// answer out, so every case can be tried in a test without a mouse.
//
// The order of the answers, notes to self:
// 1. A free place close to where the thing is held. Close, not exact: a row is 28px, and
//    nobody can hold a pane that still. Places that line up with other panes win over
//    ones that do not.
// 2. A header or the gutter between two bands: a new row there. In a dashboard without
//    holes this is the only way to put something in the middle.
// 3. A pane under the pointer: it can take what is dropped (an entity), or the two trade
//    places. Only where both places are full again afterwards: a small pane held over a big
//    one means "up there", and not "and that one to the bottom of the page".
// 4. Then it goes between the two bands that are closest (nearestRow). Something from
//    outside tries a smaller size first (pointer.ts).
// Nothing on the canvas moves for any of this. Only what is given back is drawn.

import { bottomOf, collides, type GridItem, type LayoutChange, type Rect } from '../../layout/grid';
import { STEP_Y, around, type Point } from './geometry';
import { isSectionHeader, sectionsOf, type Piece } from '../../layout/sections';
import { cleanBreaks, closeRows, moveSection, openRows } from './sections';

export type Landing =
  // Every held pane, where it would stand.
  | { kind: 'free'; rects: LayoutChange[] }
  | { kind: 'swap'; rects: LayoutChange[]; with: string }
  // `rows` empty rows open at `y` first.
  | { kind: 'row'; rects: LayoutChange[]; y: number; rows: number }
  // A whole section goes in front of the one with this header, or at the end.
  | { kind: 'section'; before: string | null; y: number }
  // This pane takes what is held.
  | { kind: 'use'; id: string };

export interface Held {
  // The panes that are held, or one that is not on the canvas yet.
  rects: readonly GridItem[];
  // Which of them the pointer has hold of.
  lead: string;
}

interface Question {
  items: readonly Piece[];
  held: Held;
  // Where the top left corner of the lead is held, in cells and not rounded.
  at: Point;
  // The pointer, in cells.
  pointer: Point;
  cols: number;
  // px from one column to the next.
  stepX: number;
  // Panes that can take what is held. Only for something from outside.
  uses?: (id: string) => boolean;
}

// How far from a free place counts as over it: a third of the pane, within reason.
const NEAR = 0.35;
const FURTHEST = { cols: 1.5, rows: 3 };
// What lining up with the other panes is worth, in px of distance.
const LINE_WORTH = 40;
// Half the height of the zone around the gutter between two bands.
const BREAK_PX = 12;

const near = (span: number, most: number) => Math.min(most, Math.max(0.5, NEAR * span));

const shifted = (rects: readonly GridItem[], dx: number, dy: number): LayoutChange[] =>
  rects.map(({ id, x, y, w, h }) => ({ id, x: x + dx, y: y + dy, w, h }));

const isFree = (rects: readonly Rect[], others: readonly Rect[], cols: number): boolean =>
  rects.every((r) => r.x >= 0 && r.y >= 0 && r.x + r.w <= cols && !others.some((o) => collides(r, o)));

const over = (r: Rect, p: Point): boolean => p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h;

function nearestFree(q: Question, others: readonly Piece[], lead: GridItem): LayoutChange[] | null {
  const { cols, stepX, held } = q;
  // Under the last pane there is only more of nothing, and a band of that in the middle of
  // a dashboard is what this happens to leave. So further down is still right under it.
  const lowest = bottomOf(others) + lead.y - Math.min(...held.rects.map((r) => r.y));
  const at = { x: q.at.x, y: Math.min(q.at.y, lowest) };
  const tolX = near(lead.w, FURTHEST.cols);
  const tolY = near(lead.h, FURTHEST.rows);
  const columns = new Set([0, cols, ...others.flatMap((o) => [o.x, o.x + o.w])]);
  const rows = new Set([0, ...others.flatMap((o) => [o.y, o.y + o.h])]);
  let best: LayoutChange[] | null = null;
  let least = Infinity;
  for (let y = Math.max(0, Math.ceil(at.y - tolY)); y <= Math.min(at.y + tolY, lowest); y++) {
    for (let x = Math.max(0, Math.ceil(at.x - tolX)); x <= at.x + tolX; x++) {
      const cost =
        Math.abs(x - at.x) * stepX +
        Math.abs(y - at.y) * STEP_Y -
        (columns.has(x) || columns.has(x + lead.w) ? LINE_WORTH : 0) -
        (rows.has(y) || rows.has(y + lead.h) ? LINE_WORTH : 0);
      if (cost >= least) continue;
      const rects = shifted(held.rects, x - lead.x, y - lead.y);
      if (!isFree(rects, others, cols)) continue;
      [best, least] = [rects, cost];
    }
  }
  return best;
}

// The middle of the gutter above row y, in px.
const gutterAt = (y: number) => y * STEP_Y - (STEP_Y - 20) / 2;

// The row a line would be drawn at under the pointer, if it is on one.
function breakAt(others: readonly Piece[], pointer: Point, cols: number): number | null {
  const header = others.find((o) => isSectionHeader(o, cols) && over(o, pointer));
  if (header) return pointer.y < header.y + header.h / 2 ? header.y : header.y + header.h;
  const end = bottomOf(others);
  // Rows with nothing in them, but not enough of them: the first one of these.
  const taken = (row: number) => others.some((o) => o.y <= row && o.y + o.h > row);
  let row = Math.floor(pointer.y);
  if (row >= 0 && row < end && !taken(row)) {
    while (row > 0 && !taken(row - 1)) row--;
    return row;
  }
  const y = cleanBreaks(others).find(
    (at) => at < end && Math.abs(gutterAt(at) - pointer.y * STEP_Y) <= BREAK_PX,
  );
  return y ?? null;
}

function newRow(q: Question, others: readonly Piece[], lead: GridItem, y: number): Landing {
  const box = around(q.held.rects);
  // On a cell line when one is close: a new row has nothing else to line up with.
  const raw = q.at.x - (lead.x - box.x);
  const line = Math.round(raw / 3) * 3;
  const x = Math.min(q.cols - box.w, Math.max(0, Math.abs(line - raw) <= 1.1 ? line : Math.round(raw)));
  const next = Math.min(...others.filter((o) => o.y >= y).map((o) => o.y), Infinity);
  const rows = Math.max(0, box.h - (next - y));
  return { kind: 'row', rects: shifted(q.held.rects, x - box.x, y - box.y), y, rows };
}

// Two that trade places, or null when that would leave a hole. Of one size they can stand
// anywhere. Of two sizes only side by side or one on the other, where they change their
// order and fill the same rows.
export function swapRects(a: GridItem, b: GridItem): LayoutChange[] | null {
  const at = ({ id, w, h }: GridItem, x: number, y: number) => ({ id, x, y, w, h });
  if (a.w === b.w && a.h === b.h) return [at(a, b.x, b.y), at(b, a.x, a.y)];
  const inRow = a.y === b.y && a.h === b.h && (a.x + a.w === b.x || b.x + b.w === a.x);
  const inColumn = a.x === b.x && a.w === b.w && (a.y + a.h === b.y || b.y + b.h === a.y);
  if (!inRow && !inColumn) return null;
  const [first, last] = a.x < b.x || a.y < b.y ? [a, b] : [b, a];
  const [behind, ahead] = [
    at(first, first.x + (inRow ? last.w : 0), first.y + (inRow ? 0 : last.h)),
    at(last, first.x, first.y),
  ];
  return first === a ? [behind, ahead] : [ahead, behind];
}

// Null: it is over something and has no business with it. See nearestRow.
export function landAt(q: Question): Landing | null {
  const { items, held, pointer, cols } = q;
  const lead = held.rects.find((r) => r.id === held.lead) ?? held.rects[0];
  const others = items.filter((o) => !held.rects.some((r) => r.id === o.id));
  const under = others.find((o) => over(o, pointer));
  if (under && q.uses?.(under.id)) return { kind: 'use', id: under.id };

  const free = nearestFree(q, others, lead);
  if (free) return { kind: 'free', rects: free };

  const row = breakAt(others, pointer, cols);
  if (row !== null) return newRow(q, others, lead, row);

  const own = items.find((o) => o.id === lead.id);
  if (under && own && held.rects.length === 1 && !isSectionHeader(under, cols)) {
    const rects = swapRects(own, under);
    if (rects) return { kind: 'swap', rects, with: under.id };
  }
  return null;
}

// Between the two bands that are closest to the pointer.
export function nearestRow(q: Question): Landing {
  const { items, held, pointer } = q;
  const lead = held.rects.find((r) => r.id === held.lead) ?? held.rects[0];
  const others = items.filter((o) => !held.rects.some((r) => r.id === o.id));
  const far = (y: number) => Math.abs(gutterAt(y) - pointer.y * STEP_Y);
  const row = cleanBreaks(others).reduce((best, y) => (far(y) < far(best) ? y : best));
  return newRow(q, others, lead, row);
}

// For a whole section: the nearest edge between two sections. `moving` is the header of
// the one that is held, if it is on this tab.
export function landSection(
  items: readonly Piece[],
  pointerY: number,
  cols: number,
  moving?: string,
): Landing {
  const sections = sectionsOf(items, cols);
  const edges = sections
    .filter((s) => s.header)
    .map((s) => ({ before: s.header!.id as string | null, y: s.top }));
  edges.push({ before: null, y: bottomOf(items) });
  const nearest = edges.reduce((best, edge) =>
    Math.abs(edge.y - pointerY) < Math.abs(best.y - pointerY) ? edge : best,
  );
  // Before the one after it is where it stands.
  const at = edges.findIndex((edge) => edge.before === moving);
  const isHome = moving !== undefined && nearest === edges[at + 1];
  return { kind: 'section', ...(isHome ? edges[at] : nearest) };
}

// ---- what a landing does to the tab ----

const place = <T extends Piece>(items: readonly T[], rects: readonly LayoutChange[]): T[] => {
  const byId = new Map(rects.map((r) => [r.id, r]));
  let changed = false;
  const next = items.map((it) => {
    const r = byId.get(it.id);
    if (!r || (r.x === it.x && r.y === it.y && r.w === it.w && r.h === it.h)) return it;
    changed = true;
    return { ...it, x: r.x, y: r.y, w: r.w, h: r.h };
  });
  return changed ? next : (items as T[]);
};

// The tab after the panes of `landing` were dropped there. The same list when nothing
// changes, so no undo step is made of it.
export function dropHeld<T extends Piece>(
  items: readonly T[],
  landing: Landing,
  cols: number,
  header?: string,
): T[] {
  switch (landing.kind) {
    case 'free':
    case 'swap':
      return place(items, landing.rects);
    case 'section':
      return header ? moveSection(items, header, landing.before, cols) : (items as T[]);
    case 'row': {
      const ids = new Set(landing.rects.map((r) => r.id));
      const from = items.filter((it) => ids.has(it.id));
      const opened = openRows(
        items.filter((it) => !ids.has(it.id)),
        landing.y,
        landing.rows,
      );
      const byId = new Map(opened.map((it) => [it.id, it]));
      const next = place(
        items.map((it) => byId.get(it.id) ?? it),
        landing.rects,
      );
      // A band the panes had to themselves goes with them. Left open it would be a hole
      // across the whole page, and everything below has just moved anyway.
      return closeRows(next, openRows(from, landing.y, landing.rows));
    }
    case 'use':
      return items as T[];
  }
}

// The tab with new panes in it. `fresh` have the ids the landing talks about.
export function insertHeld<T extends Piece>(items: readonly T[], fresh: readonly T[], landing: Landing): T[] {
  if (landing.kind !== 'free' && landing.kind !== 'row') return items as T[];
  const opened = landing.kind === 'row' ? openRows(items, landing.y, landing.rows) : items;
  return [...opened, ...place(fresh, landing.rects)];
}

// Is it the same answer as before? Drawing starts again only when it is not.
export const sameLanding = (a: Landing | null, b: Landing | null): boolean =>
  a === b || JSON.stringify(a) === JSON.stringify(b);
