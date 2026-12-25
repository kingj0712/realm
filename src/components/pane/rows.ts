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

// The same for a list with headings in it: a heading with nothing under it goes,
// and only real rows count as left out.
export function withoutLastHeading<T>(
  rows: readonly T[],
  shown: number,
  heading: (row: T) => boolean,
): { shown: number; more: number } {
  let last = shown;
  while (last > 0 && last < rows.length && heading(rows[last - 1])) last -= 1;
  return { shown: last, more: rows.slice(last).filter((row) => !heading(row)).length };
}

// Which rows those are: the ones that matter first, in the order they came in.
// Rows never trade places when a door opens (spec V16), but the open one is not
// the one that is left out.
export function pickRows<T>(rows: readonly T[], shown: number, first?: (row: T) => boolean): readonly T[] {
  if (shown >= rows.length || !first) return rows.slice(0, shown);
  const wanted = new Set([...rows.filter(first), ...rows.filter((row) => !first(row))].slice(0, shown));
  return rows.filter((row) => wanted.has(row));
}

// Columns of at least `min` px in a slot `width` px wide, with `gap` between.
export const columnsThatFit = (width: number, min: number, gap: number): number =>
  Math.max(1, Math.floor((width + gap) / (min + gap)));
