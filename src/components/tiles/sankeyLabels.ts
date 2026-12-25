// Where the names of the Sankey nodes go, and which nodes are too small to have
// one. Pure, in px.
import type { SankeyReading } from './sankeyInput';

// A label is one line (name and value) or two (name over value).
export const LINE_PX = 20;
export const PAIR_PX = 38;

export const OTHER_LABEL = 'Other';

// Middle of each label. A label sits at the middle of its node unless its neighbor
// needs the room, then the two move apart as little as they can. `centers` go down
// the page; the answer stays between 0 and `height`.
export function spreadLabels(centers: readonly number[], pitch: number, height: number): number[] {
  const out = centers.map((c) => c);
  const half = pitch / 2;
  let floor = half;
  for (let i = 0; i < out.length; i += 1) {
    out[i] = Math.max(out[i], floor);
    floor = out[i] + pitch;
  }
  let ceiling = height - half;
  for (let i = out.length - 1; i >= 0; i -= 1) {
    out[i] = Math.min(out[i], ceiling);
    ceiling = out[i] - pitch;
  }
  return out;
}

// More nodes than there are lines for: the smallest ones become one, so nothing
// is left out of the total. Their order stays.
export function foldSmall(nodes: readonly SankeyReading[], most: number): SankeyReading[] {
  if (nodes.length <= most || most < 1) return [...nodes];
  const kept = new Set([...nodes].sort((a, b) => b.value - a.value).slice(0, Math.max(0, most - 1)));
  const rest = nodes.filter((n) => !kept.has(n));
  return [
    ...nodes.filter((n) => kept.has(n)),
    {
      entityId: '',
      label: OTHER_LABEL,
      value: rest.reduce((sum, n) => sum + n.value, 0),
      unit: rest[0].unit,
    },
  ];
}
