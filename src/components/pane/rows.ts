// The line under the rows that says how many are left out: --row-h-compact.
const MORE_PX = 20;

// How many rows a slot holds: when they all fit, and when not all of them do, which can
// take the line that counts.
export interface Room {
  all: number;
  some: number;
  counted: boolean;
}

// One column, `px` high.
// Notes to self: the line costs its own 20px and not a whole row. Under rows of 40 that
// was one event less over a hole of 28px. And where a pane has room for two rows, or for
// one and the line, the second row says more: the header counts then (ListSlot).
export function roomDown(px: number, rowPx: number): Room {
  const holds = (h: number) => Math.max(0, Math.floor((h + 0.5) / rowPx));
  const all = holds(px);
  const over = holds(px - MORE_PX);
  const counted = over >= 2 || (over === 1 && all === 1);
  return { all, some: counted ? over : all, counted };
}

// Several columns, filled down and then across. The line stands in the place of the last
// row. With one row of space the row beats a line that only counts.
export function roomAcross(down: number, across: number): Room {
  const all = down * across;
  return { all, some: all > 1 ? all - 1 : all, counted: all > 1 };
}

// How many of `count` rows to show. `room` null = not measured (or nothing to fit into):
// show everything.
export function rowsThatFit(count: number, room: Room | null): number {
  return room == null || count <= room.all ? count : room.some;
}

// How much a row matters: yes or no, or a number where there is more to tell apart.
export type Matters<T> = (row: T) => boolean | number;

// Which rows those are: the ones that matter first, in the order they came in.
// Rows never trade places when a door opens (spec V16), but the open one is not
// the one that is left out.
export function pickRows<T>(rows: readonly T[], shown: number, first?: Matters<T>): readonly T[] {
  if (shown >= rows.length || !first) return rows.slice(0, shown);
  const byWeight = [...rows].sort((a, b) => Number(first(b)) - Number(first(a)));
  const wanted = new Set(byWeight.slice(0, shown));
  return rows.filter((row) => wanted.has(row));
}

// The rows a list with headings ("Yesterday") shows. A heading counts as a line on the
// screen and never as a row left out, and one with nothing under it goes.
export function pickWithHeadings<T>(
  rows: readonly T[],
  room: Room,
  heading: (row: T) => boolean,
  first?: Matters<T>,
): { shown: readonly T[]; more: number } {
  const real = rows.filter((row) => !heading(row));
  for (let n = real.length; n > 0; n -= 1) {
    const kept = new Set(pickRows(real, n, first));
    const lines = rows.filter((row, i) => {
      if (!heading(row)) return kept.has(row);
      for (let next = i + 1; next < rows.length && !heading(rows[next]); next += 1)
        if (kept.has(rows[next])) return true;
      return false;
    });
    const more = real.length - n;
    if (lines.length <= (more > 0 ? room.some : room.all)) return { shown: lines, more };
  }
  return { shown: [], more: real.length };
}

// Columns of at least `min` px in a slot `width` px wide, with `gap` between.
export const columnsThatFit = (width: number, min: number, gap: number): number =>
  Math.max(1, Math.floor((width + gap) / (min + gap)));
