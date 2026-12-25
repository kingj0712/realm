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
