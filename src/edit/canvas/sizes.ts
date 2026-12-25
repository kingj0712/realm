// The sizes a pane is good at, and their names. Pure.
//
// Notes to self: which ones, and which of them to recommend, is what its look says
// (looks/table.ts). A list may offer others with ten rows than with two, so it is asked
// about the pane and not about its type.

import { collides, type GridItem, type Rect } from '../../layout/grid';
import { lookOfType, sizesOf } from '../looks';
import { SIZE, type SizeClass } from '../types';

// As much of a pane as its sizes hang on.
export interface Sized {
  type: string;
  props?: Record<string, unknown>;
}

// A type nobody knows (one that was removed) can still be any of the usual ones.
const ANY: readonly SizeClass[] = ['S', 'M', 'T', 'W', 'L', 'XL'];

// The one to recommend first.
export function sizesFor({ type, props = {} }: Sized): readonly SizeClass[] {
  const look = lookOfType(type);
  return look ? sizesOf(look, props) : ANY;
}

const NAMES: Record<SizeClass, string> = {
  S: 'Small',
  M: 'Medium',
  T: 'Tall',
  W: 'Wide',
  L: 'Large',
  XL: 'Extra large',
  BAND: 'Full width',
  BANNER: 'Full width, tall',
  HEADER: 'Header',
};
export const sizeName = (size: SizeClass): string => NAMES[size];

export interface Span {
  w: number;
  h: number;
}
const sameSpan = (a: Span, b: Span) => a.w === b.w && a.h === b.h;

export const classOf = (span: Span): SizeClass | null =>
  (Object.keys(SIZE) as SizeClass[]).find((cls) => sameSpan(SIZE[cls], span)) ?? null;
export const spanName = (span: Span): string => {
  const cls = classOf(span);
  return cls ? NAMES[cls] : 'Own size';
};

// The sizes it is good at that take less room than `span`, the largest first: for a gap that
// is too small for what a new pane would like to have.
export function smallerSpans(pane: Sized, span: Span): Span[] {
  const area = ({ w, h }: Span) => w * h;
  return sizesFor(pane)
    .map((cls) => SIZE[cls])
    .filter((size) => area(size) < area(span))
    .sort((a, b) => area(b) - area(a));
}

// The narrowest and the lowest it is good at.
export function leastSpan(pane: Sized): Span {
  const spans = sizesFor(pane).map((cls) => SIZE[cls]);
  return { w: Math.min(...spans.map((s) => s.w)), h: Math.min(...spans.map((s) => s.h)) };
}

const fits = (rect: Rect, others: readonly Rect[], cols: number): boolean =>
  rect.x >= 0 && rect.x + rect.w <= cols && rect.y >= 0 && !others.some((o) => collides(rect, o));

export type Edge = 'e' | 's' | 'se';

// What the edge that is dragged can go to: the sizes of the type, and the size the pane has
// now. Dragging the right edge leaves the height alone and the other way round, so a pane
// of a height that is no class still gets the widths.
export function offeredSpans(item: GridItem & Sized, edge: Edge): Span[] {
  const now = { w: item.w, h: item.h };
  const spans = [now];
  const sizes = sizesFor(item);
  for (const cls of sizes) {
    const size = SIZE[cls];
    const span =
      edge === 'e' ? { w: size.w, h: item.h } : edge === 's' ? { w: item.w, h: size.h } : { ...size };
    const known = classOf(span);
    // A width and a height that are both fine need not be fine together.
    if (edge !== 'se' && classOf(now) && (!known || !sizes.includes(known))) continue;
    if (!spans.some((s) => sameSpan(s, span))) spans.push(span);
  }
  return spans;
}

// The ones that touch no neighbor and stay on the page, from where the pane stands.
export function reachableSpans(
  item: GridItem & Sized,
  items: readonly GridItem[],
  edge: Edge,
  cols: number,
): Span[] {
  const others = items.filter((o) => o.id !== item.id);
  return offeredSpans(item, edge).filter((span) => fits({ x: item.x, y: item.y, ...span }, others, cols));
}

// The nearest of them to what the pointer asks for, in px.
export function nearestSpan(
  spans: readonly Span[],
  want: { width: number; height: number },
  px: (span: Span) => { width: number; height: number },
): Span {
  let best = spans[0];
  let least = Infinity;
  for (const span of spans) {
    const { width, height } = px(span);
    const off = Math.hypot(width - want.width, height - want.height);
    if (off < least) [best, least] = [span, off];
  }
  return best;
}

// Any size (Alt): as asked for, but not under what the type can show and not into a
// neighbor. `held` says why it is not what was asked for.
export function freeSpan(
  item: GridItem & Sized,
  items: readonly GridItem[],
  want: Span,
  cols: number,
): { span: Span; held: 'small' | 'room' | null } {
  const others = items.filter((o) => o.id !== item.id);
  const least = leastSpan(item);
  const w = Math.min(cols - item.x, Math.max(least.w, Math.round(want.w)));
  const h = Math.max(least.h, Math.round(want.h));
  const isFree = (span: Span) => fits({ x: item.x, y: item.y, ...span }, others, cols);
  const isSmall = Math.round(want.w) < least.w || Math.round(want.h) < least.h;
  if (isFree({ w, h })) return { span: { w, h }, held: isSmall ? 'small' : null };
  // As much of it as there is, the largest first. Something always fits: the size it has.
  let span = { w: item.w, h: item.h };
  for (let tryW = w; tryW >= Math.min(w, item.w); tryW--) {
    for (let tryH = h; tryH >= Math.min(h, item.h); tryH--) {
      if (tryW * tryH > span.w * span.h && isFree({ w: tryW, h: tryH })) span = { w: tryW, h: tryH };
    }
  }
  return { span, held: 'room' };
}
