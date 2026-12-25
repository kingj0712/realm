// How many of `count` rows to show in a slot with room for `room` rows, and
// how many the "+N more" line stands for. The line takes a row itself.
// `room` null = not measured (or nothing to fit into): show everything.
export function rowsThatFit(count: number, room: number | null): { shown: number; more: number } {
  if (room == null || count <= room) return { shown: count, more: 0 };
  // One row of space and more than one row of data: the first row beats a
  // line that only counts.
  if (room <= 1) return { shown: Math.min(count, Math.max(0, room)), more: 0 };
  return { shown: room - 1, more: count - (room - 1) };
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
  room: number,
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
    // A single row in a slot of one says more than a line that counts.
    if (lines.length + (more > 0 && room > 1 ? 1 : 0) <= room) return { shown: lines, more };
  }
  return { shown: [], more: real.length };
}

// Columns of at least `min` px in a slot `width` px wide, with `gap` between.
export const columnsThatFit = (width: number, min: number, gap: number): number =>
  Math.max(1, Math.floor((width + gap) / (min + gap)));
