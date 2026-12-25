// Sections: what stands between two headers. There is none in the saved document, only
// HeaderTiles, so they are read back from the rows. Pure.
//
// Notes to self:
// - Only a header across the whole width is one. The old Welcome tab has narrow ones
//   beside each other as cards, and those are panes like any other.
// - So nothing can hang down beside a header, and a section is simply the rows from its
//   header to the next. Moving one is putting those rows somewhere else
//   (edit/canvas/sections.ts), making one is edit/sections/.
import type { LayoutItem } from '../edit/types';
import { bottomOf, CANONICAL_COLS, type GridItem } from './grid';

export const HEADER_TYPE = 'HeaderTile';

export interface Piece extends GridItem {
  type: string;
}

export interface Section<T extends Piece = LayoutItem> {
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

export const isSectionHeader = (item: Piece, cols: number = CANONICAL_COLS): boolean =>
  item.type === HEADER_TYPE && item.w >= cols;

export function sectionsOf<T extends Piece>(
  items: readonly T[],
  cols: number = CANONICAL_COLS,
): Section<T>[] {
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
