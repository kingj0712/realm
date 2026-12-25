// Sections: what stands between two headers. The document knows only the headers, so
// everything here reads them back from the rows. Pure.
//
// Notes to self:
// - Only a header across the whole width is one. The old Welcome tab has narrow ones
//   beside each other as cards, and those are panes like any other.
// - Rows are the currency. A section is the rows from its header to the next, and
//   moving one is putting those rows somewhere else. So nothing can ever overlap.
// - Editor contract, section 5. The builder of sections has a sectionsOf too; when both
//   are on one branch this is the one to keep or to replace, not to have twice.

import { bottomOf, type GridItem } from '../../layout/grid';

export const HEADER_TYPE = 'HeaderTile';

export interface Piece extends GridItem {
  type: string;
}

export interface Section<T extends Piece> {
  // Null: the panes above the first header.
  header: T | null;
  // With the header, in reading order.
  items: T[];
  // Its rows: from top up to and not with bottom.
  top: number;
  bottom: number;
}

const byRow = (a: GridItem, b: GridItem) => a.y - b.y || a.x - b.x;
export const readingOrder = <T extends GridItem>(items: readonly T[]): T[] => [...items].sort(byRow);

export const isSectionHeader = (item: Piece, cols: number): boolean =>
  item.type === HEADER_TYPE && item.w >= cols;

export function sectionsOf<T extends Piece>(items: readonly T[], cols: number): Section<T>[] {
  const sorted = readingOrder(items);
  const headers = sorted.filter((item) => isSectionHeader(item, cols));
  const end = bottomOf(items);
  const tops = headers.map((h) => h.y);
  const sections: Section<T>[] = headers.map((header, i) => ({
    header,
    items: [],
    top: header.y,
    bottom: tops[i + 1] ?? end,
  }));
  const first = tops[0] ?? end;
  if (sorted.some((item) => item.y < first)) {
    sections.unshift({ header: null, items: [], top: 0, bottom: first });
  }
  for (const item of sorted) {
    sections.find((s) => item.y >= s.top && item.y < s.bottom)?.items.push(item);
  }
  return sections;
}

export const sectionOf = <T extends Piece>(sections: readonly Section<T>[], id: string): Section<T> | null =>
  sections.find((s) => s.items.some((item) => item.id === id)) ?? null;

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
