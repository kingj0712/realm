// What the canvas does to sections and rows (layout/sections.ts reads them). Pure.
//
// Notes to self: rows are the currency. A section is the rows from its header to the next,
// and moving one is putting those rows somewhere else. So nothing can ever overlap.

import { bottomOf, type GridItem } from '../../layout/grid';
import {
  isSectionHeader,
  readingOrder,
  sectionOf,
  sectionsOf,
  type Piece,
  type Section,
} from '../../layout/sections';

// ---- rows ----

// Rows nothing crosses: a line can be drawn there from edge to edge. With 0 and the end.
export function cleanBreaks(items: readonly GridItem[]): number[] {
  const end = bottomOf(items);
  const breaks: number[] = [];
  for (let y = 0; y <= end; y++) {
    if (!items.some((it) => it.y < y && it.y + it.h > y)) breaks.push(y);
  }
  return breaks;
}

// Put `rows` empty rows in at `y`. Only at a clean break.
export const openRows = <T extends GridItem>(items: readonly T[], y: number, rows: number): T[] =>
  items.map((it) => (rows !== 0 && it.y >= y ? { ...it, y: it.y + rows } : it));

// Take out the rows that `gone` stood in and nothing stands in any more. Other empty rows
// stay: somebody may want them.
export function closeRows<T extends GridItem>(items: readonly T[], gone: readonly GridItem[]): T[] {
  const rows = new Set(gone.flatMap((it) => Array.from({ length: it.h }, (_, i) => it.y + i)));
  let out = [...items];
  // From the bottom, so that the numbers of the rows that are left still count.
  for (const y of [...rows].sort((a, b) => b - a)) {
    const empty = !out.some((it) => it.y <= y && it.y + it.h > y);
    if (empty) out = out.map((it) => (it.y > y ? { ...it, y: it.y - 1 } : it));
  }
  return out;
}

// ---- whole sections ----

// Sections one under the other in the order they are given.
function stack<T extends Piece>(sections: readonly Section<T>[], from: number): Map<string, number> {
  const rowOf = new Map<string, number>();
  let top = from;
  for (const section of sections) {
    for (const item of section.items) rowOf.set(item.id, top + item.y - section.top);
    top += section.bottom - section.top;
  }
  return rowOf;
}

// Move the section of `headerId` before the one of `before`, or to the end (null).
// Gives the same list back when that is where it stands.
export function moveSection<T extends Piece>(
  items: readonly T[],
  headerId: string,
  before: string | null,
  cols: number,
): T[] {
  const sections = sectionsOf(items, cols);
  const moving = sections.find((s) => s.header?.id === headerId);
  if (!moving || before === headerId) return items as T[];
  const rest = sections.filter((s) => s !== moving);
  const at = before === null ? rest.length : rest.findIndex((s) => s.header?.id === before);
  if (at < 0) return items as T[];
  const order = [...rest.slice(0, at), moving, ...rest.slice(at)];
  if (order.every((s, i) => s === sections[i])) return items as T[];
  const rowOf = stack(order, sections[0].top);
  return items.map((it) => ({ ...it, y: rowOf.get(it.id) ?? it.y }));
}

// The id to give moveSection for one step up or down. Undefined: there is no such step.
export function stepSection<T extends Piece>(
  items: readonly T[],
  headerId: string,
  by: -1 | 1,
  cols: number,
): string | null | undefined {
  const named = sectionsOf(items, cols).filter((s) => s.header);
  const at = named.findIndex((s) => s.header!.id === headerId);
  if (at < 0) return undefined;
  if (by === -1) return at === 0 ? undefined : named[at - 1].header!.id;
  if (at === named.length - 1) return undefined;
  return named[at + 2]?.header!.id ?? null;
}

// What is held when `ids` are: a header alone stands for its whole section.
export function withSection<T extends Piece>(items: readonly T[], ids: readonly string[], cols: number): T[] {
  if (ids.length === 1) {
    const only = items.find((it) => it.id === ids[0]);
    if (only && isSectionHeader(only, cols)) {
      return sectionOf(sectionsOf(items, cols), only.id)?.items ?? [only];
    }
  }
  return readingOrder(items.filter((it) => ids.includes(it.id)));
}
