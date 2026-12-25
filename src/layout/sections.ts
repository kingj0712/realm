// Sections: what stands between two headers. There is none in the saved document, only
// HeaderTiles, so they are read from the positions and written back as positions. Pure.
//
// Notes to self:
// - A dashboard somebody made by hand has headers in the middle of nowhere, panes that hang
//   down beside the next header and rows left empty on purpose. All of that has to survive
//   a move of something else. So a section moves as a block, the rows left empty above a
//   block stay above it, and only when that would put two panes on top of each other do
//   the blocks go simply one under the other.
// - Nothing here knows a size class. Making a new section is edit/sections/.
import type { LayoutItem } from '../edit/types';
import { bottomOf, collides, findFreeSlot, hasOverlaps, CANONICAL_COLS } from './grid';

export const HEADER_TYPE = 'HeaderTile';
export const isHeader = (item: Pick<LayoutItem, 'type'>): boolean => item.type === HEADER_TYPE;

export interface Section {
  // The id of its header. Null for what stands above the first one.
  id: string | null;
  title: string;
  // The header first, then from top to bottom and left to right.
  items: LayoutItem[];
  top: number;
  // The row under its last pane.
  bottom: number;
}

const topOf = (items: readonly LayoutItem[]): number => Math.min(...items.map((item) => item.y));
const byPlace = (a: LayoutItem, b: LayoutItem): number =>
  a.y - b.y || Number(isHeader(b)) - Number(isHeader(a)) || a.x - b.x;

export function sectionsOf(items: readonly LayoutItem[]): Section[] {
  const out: Section[] = [];
  for (const item of [...items].sort(byPlace)) {
    const last = out.at(-1);
    // Two headers beside each other are one section: there is no line between them.
    const opens = isHeader(item) && !(last?.id != null && last.top === item.y);
    if (opens || !last) {
      const title = opens && typeof item.props.text === 'string' ? item.props.text : '';
      out.push({ id: opens ? item.id : null, title, items: [item], top: item.y, bottom: item.y + item.h });
    } else {
      last.items.push(item);
      last.bottom = Math.max(last.bottom, item.y + item.h);
    }
  }
  return out;
}

// The place of the section an item is in, or -1.
export const sectionIndexOf = (sections: readonly Section[], itemId: string): number =>
  sections.findIndex((section) => section.items.some((item) => item.id === itemId));

interface Block {
  items: readonly LayoutItem[];
  // Rows left empty above it. Negative when it begins beside the end of the one before.
  gap: number;
}

function blocksOf(sections: readonly Section[]): Block[] {
  let bottom = 0;
  return sections.map((section) => {
    const block = { items: section.items, gap: section.top - bottom };
    bottom = Math.max(bottom, section.bottom);
    return block;
  });
}

// Puts blocks one under the other. Items that stay where they are stay the same objects.
function stack(blocks: readonly Block[]): LayoutItem[] {
  const place = (least: number): LayoutItem[][] => {
    let bottom = 0;
    return blocks.flatMap(({ items, gap }) => {
      if (items.length === 0) return [];
      const shift = bottom + Math.max(gap, least) - topOf(items);
      const moved = items.map((item) => (shift === 0 ? item : { ...item, y: item.y + shift }));
      bottom = Math.max(bottom, bottomOf(moved));
      return [moved];
    });
  };
  const kept = place(-Infinity);
  return isTidy(kept) ? kept.flat() : place(0).flat();
}

// Nothing on top of each other, and every pane still under its own header: a block that
// was allowed to begin beside the end of its neighbor may have another one now.
function isTidy(blocks: readonly LayoutItem[][]): boolean {
  let lowest = -1;
  for (const items of blocks) {
    if (topOf(items) <= lowest) return false;
    lowest = Math.max(lowest, ...items.map((item) => item.y));
  }
  return !hasOverlaps(blocks.flat());
}

// In the order they had, so that a saved document only changes where something moved.
function inOrderOf(before: readonly LayoutItem[], after: readonly LayoutItem[]): LayoutItem[] {
  const place = new Map(before.map((item, i) => [item.id, i]));
  return [...after].sort((a, b) => (place.get(a.id) ?? Infinity) - (place.get(b.id) ?? Infinity));
}

// A new block at the place `at` among the sections: 0 is the top, their number is the end.
// What is below moves down.
export function insertSection(
  items: readonly LayoutItem[],
  block: readonly LayoutItem[],
  at: number = Infinity,
): LayoutItem[] {
  if (block.length === 0) return [...items];
  const blocks = blocksOf(sectionsOf(items));
  blocks.splice(Math.min(Math.max(0, at), blocks.length), 0, { items: block, gap: 0 });
  return inOrderOf(items, stack(blocks));
}

// The section `id` to the place `to` among the others, as if it had been taken out first.
export function moveSection(items: readonly LayoutItem[], id: string, to: number): readonly LayoutItem[] {
  const sections = sectionsOf(items);
  const from = sections.findIndex((section) => section.id === id);
  const target = Math.min(Math.max(0, to), sections.length - 1);
  if (from < 0 || from === target) return items;
  const blocks = blocksOf(sections);
  const [block] = blocks.splice(from, 1);
  blocks.splice(target, 0, { ...block, gap: 0 });
  return inOrderOf(items, stack(blocks));
}

export function removeSection(items: readonly LayoutItem[], id: string): readonly LayoutItem[] {
  const sections = sectionsOf(items);
  const at = sections.findIndex((section) => section.id === id);
  if (at < 0) return items;
  const blocks = blocksOf(sections);
  blocks.splice(at, 1);
  return inOrderOf(items, stack(blocks));
}

// A copy with ids of its own, for right under the original or for another tab. Positions
// made by hand for one kind of screen are not copied: they say where the original stands.
export function copyOfSection(section: Section, makeId: () => string): LayoutItem[] {
  return section.items.map(({ layouts: _layouts, ...item }) => ({
    ...item,
    id: makeId(),
    y: item.y - section.top,
    props: structuredClone(item.props),
  }));
}

export type Place =
  // A cell of the grid, where somebody dropped it.
  | { x: number; y: number }
  // Somewhere in the section of this item: where there is room, else as a row of its own
  // at the end of the section, and what is below moves down.
  | { near: string };

// One more pane. It never lands on another one.
export function placeItem(items: readonly LayoutItem[], item: LayoutItem, place: Place): LayoutItem[] {
  const w = Math.min(item.w, CANONICAL_COLS);
  if ('x' in place) {
    const x = Math.min(Math.max(0, place.x), CANONICAL_COLS - w);
    const wanted = { ...item, w, x, y: Math.max(0, place.y) };
    const hit = items.find((other) => collides(other, wanted));
    return hit ? placeItem(items, item, { near: hit.id }) : [...items, wanted];
  }
  const sections = sectionsOf(items);
  const at = sectionIndexOf(sections, place.near);
  if (at < 0) return [...items, { ...item, w, ...findFreeSlot(items, w, item.h, CANONICAL_COLS) }];
  const { items: own, top, bottom } = sections[at];
  // Not above the header.
  const slot = findFreeSlot(items, w, item.h, CANONICAL_COLS, top + (sections[at].id ? own[0].h : 0));
  if (slot.y + item.h <= bottom) return [...items, { ...item, w, ...slot }];
  const rest = sections[at + 1];
  const added = { ...item, w, x: 0, y: bottom };
  if (!rest) return [...items, { ...item, w, ...findFreeSlot(items, w, item.h, CANONICAL_COLS, bottom) }];
  const blocks = blocksOf(sections);
  const next = blocks
    .slice(at + 1)
    .map((block, i) => (i === 0 ? { ...block, gap: Math.max(0, block.gap) } : block));
  return inOrderOf(
    items,
    stack([...blocks.slice(0, at), { ...blocks[at], items: [...own, added] }, ...next]),
  );
}
