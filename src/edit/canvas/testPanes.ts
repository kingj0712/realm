// Panes for the tests in this folder: a drawing in, rectangles out.
//
// Each letter is a pane, a column is a cell of 3 and a line is a row of 4. A line of H
// is a section header (12 by 2). A dot is nothing.
import type { Piece } from '../../layout/sections';

export function panes(...lines: string[]): Piece[] {
  const items = new Map<string, Piece>();
  let y = 0;
  let headers = 0;
  for (const line of lines) {
    if (line.startsWith('H')) {
      const id = `H${++headers}`;
      items.set(id, { id, type: 'HeaderTile', x: 0, y, w: 12, h: 2 });
      y += 2;
      continue;
    }
    [...line].forEach((id, i) => {
      if (id === '.') return;
      const known = items.get(id);
      if (!known) items.set(id, { id, type: 'ValueTile', x: i * 3, y, w: 3, h: 4 });
      else {
        known.w = i * 3 + 3 - known.x;
        known.h = y + 4 - known.y;
      }
    });
    y += 4;
  }
  return [...items.values()];
}

// Back to a drawing, for what expect() prints.
export function drawing(items: readonly Piece[]): string {
  return [...items]
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .map((it) => `${it.id} ${it.x},${it.y} ${it.w}x${it.h}`)
    .join('\n');
}

export const rectOf = (items: readonly Piece[], id: string) => {
  const { x, y, w, h } = items.find((it) => it.id === id)!;
  return [x, y, w, h];
};
