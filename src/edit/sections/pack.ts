// Laying out a section: panes in bands that are closed from edge to edge. Pure.
//
// The grammar is that of the templates (docs/design/pane-evaluation.md R16 to R22): a band
// is 12 columns wide and 4, 8 or 12 rows high. A pane that is half a page wide stands at
// the left, or two of them share the band. The rest are quarters, and small ones are
// stacked until the column is as high as the band.
//
// To close a band a pane may take another of the sizes its look is good at, and there is a
// price on that. The cheapest page wins. Since every look has a size that is 12 columns
// wide there always is one.
import { SIZE, type SizeClass } from '../types';

export interface ToPack {
  // Best first. The first one is what it should be.
  sizes: readonly SizeClass[];
  // All it has is a word: Closed, On. Higher than one cell it is three quarters empty, and
  // a light beside it could use the height.
  isWord?: boolean;
}

export interface Packed {
  x: number;
  y: number;
  w: number;
  h: number;
  size: SizeClass;
}

export interface Packing {
  // One per pane, in the order they came.
  panes: Packed[];
  h: number;
  // How far it is from what every pane would have liked. For comparing two of them.
  cost: number;
}

const BAND_HEIGHTS = [4, 8, 12] as const;
// More than this never stands in one band: four columns of three small ones.
const MOST = 12;

// A size that is not the best one costs, and more the further down its list it is.
const sizeCost = (at: number): number => (at === 0 ? 0 : 1 + at);
// Only who gets the height, and not whether the band is that high: a car beside the garage
// door needs it all the same.
const EMPTY = 0.25;
const costOf = ({ sizes, isWord }: ToPack, at: number): number =>
  sizeCost(at) + (isWord && at > 0 && SIZE[sizes[at]].h > 4 ? EMPTY : 0);
// Every band is a line across the page, and a high one is a lot of page. Without a pane
// that asks for the height (a camera, a flow) it is only emptiness.
const BAND_COST: Record<number, number> = { 4: 1.25, 8: 1.5, 12: 2 };
const FOR_NOBODY = 6;
// Reading order is worth keeping: a pane that jumps over others to the left edge.
const JUMP = 0.4;
// Half a page of one thing beside another half.
const PAIR = 0.5;

// How many of each have been put in a band so far.
interface Count {
  full: number;
  half: number;
  quarter: Record<number, number>;
}
interface State {
  count: Count;
  cost: number;
  picks: SizeClass[];
}

const keyOf = ({ full, half, quarter }: Count): string =>
  `${full},${half},${quarter[4]},${quarter[8]},${quarter[12]}`;

// The quarter columns a number of panes makes in a band of this height, or null when a
// column would stay open.
function columnsOf(quarter: Count['quarter'], h: number): number | null {
  const [small, medium, tall] = [quarter[4], quarter[8], quarter[12]];
  if (h === 4) return small;
  if (h === 8) return small % 2 === 0 ? medium + small / 2 : null;
  // A medium one needs a small one with it.
  const left = small - medium;
  return left >= 0 && left % 3 === 0 ? tall + medium + left / 3 : null;
}

const isClosed = (count: Count, h: number): boolean => {
  const columns = columnsOf(count.quarter, h);
  return columns !== null && count.full * 4 + count.half * 2 + columns === 4;
};

const isPossible = ({ full, half, quarter }: Count, h: number): boolean =>
  full * 4 + half * 2 + (quarter[4] * 4 + quarter[8] * 8 + quarter[12] * 12) / h <= 4;

function add(state: State, size: SizeClass, cost: number, at: number, h: number): State | null {
  const { w, h: height } = SIZE[size];
  // Only quarters are stacked.
  if (height > h || (w > 3 && height !== h)) return null;
  const { full, half, quarter } = state.count;
  const count: Count = {
    full: full + Number(w === 12),
    half: half + Number(w === 6),
    quarter: w === 3 ? { ...quarter, [height]: quarter[height] + 1 } : quarter,
  };
  if (!isPossible(count, h)) return null;
  const jumps = w === 6 ? JUMP * (at - half) : 0;
  return { count, cost: state.cost + cost + jumps, picks: [...state.picks, size] };
}

interface Band {
  h: number;
  picks: SizeClass[];
  cost: number;
}

// The best band for every number of panes from `from` on.
function bandsFrom(panes: readonly ToPack[], from: number): Map<number, Band> {
  const best = new Map<number, Band>();
  for (const h of BAND_HEIGHTS) {
    let states: State[] = [
      { count: { full: 0, half: 0, quarter: { 4: 0, 8: 0, 12: 0 } }, cost: 0, picks: [] },
    ];
    for (let n = 0; n < MOST && from + n < panes.length && states.length > 0; n++) {
      const pane = panes[from + n];
      const next = new Map<string, State>();
      for (const state of states) {
        pane.sizes.forEach((size, i) => {
          const grown = add(state, size, costOf(pane, i), n, h);
          if (!grown) return;
          const key = keyOf(grown.count);
          const known = next.get(key);
          if (!known || grown.cost < known.cost) next.set(key, grown);
        });
      }
      states = [...next.values()];
      for (const { count, cost, picks } of states) {
        if (!isClosed(count, h)) continue;
        const asked =
          h < 12 || panes.slice(from, from + n + 1).some(({ sizes: [first] }) => SIZE[first].h === 12);
        const total = cost + BAND_COST[h] + (asked ? 0 : FOR_NOBODY) + (count.half === 2 ? PAIR : 0);
        if (total < (best.get(n + 1)?.cost ?? Infinity)) best.set(n + 1, { h, picks, cost: total });
      }
    }
  }
  return best;
}

// Where the panes of a band stand: the wide ones first, then the columns, each filled
// from the top in the order the panes came.
function place({ h, picks }: Band, y: number): Packed[] {
  const out: Packed[] = new Array<Packed>(picks.length);
  let x = 0;
  const put = (i: number, top: number) => {
    const { w, h: height } = SIZE[picks[i]];
    out[i] = { x, y: y + top, w, h: height, size: picks[i] };
  };
  const left = picks.map((_, i) => i);
  for (const i of picks.keys()) {
    if (SIZE[picks[i]].w === 3) continue;
    put(i, 0);
    x += SIZE[picks[i]].w;
    left.splice(left.indexOf(i), 1);
  }
  while (left.length > 0) {
    let top = 0;
    const first = left.shift()!;
    put(first, 0);
    top += SIZE[picks[first]].h;
    while (top < h) {
      // What closes the column: in a high band a small one next to a medium one, else
      // whatever is next and fits. A small one waits for the medium one that needs it.
      const room = h - top;
      const mediums = left.filter((i) => SIZE[picks[i]].h === 8).length;
      const wants = h === 12 && room === 8 && mediums > 0 ? 8 : Math.min(room, 4);
      const next = left.findIndex((i) => SIZE[picks[i]].h === wants);
      const [i] = left.splice(next, 1);
      put(i, top);
      top += SIZE[picks[i]].h;
    }
    x += 3;
  }
  return out;
}

// A pane of a type from before the looks says nothing about its sizes. Every pane can be
// drawn across the page.
const withWay = (pane: ToPack): ToPack =>
  pane.sizes.some((size) => SIZE[size].w === 12 && size !== 'HEADER')
    ? pane
    : { ...pane, sizes: [...pane.sizes, 'BAND'] };

// Small panes in between the others make bands that do not close, and then a high one with
// everything in steps. So the page is also tried with the small ones at its end, all but
// the first few: what stands first is there for a reason (alarms).
const MOVED = 1.5;
function ordersOf(panes: readonly ToPack[]): number[][] {
  const order = panes.map((_, i) => i);
  const isSmall = (i: number) => SIZE[panes[i].sizes[0]].h === 4;
  const small = order.filter(isSmall);
  if (small.length < 3 || small.length === panes.length) return [order];
  return [
    order,
    ...[2, 4].map((stay) => {
      const moved = small.slice(stay);
      return [...order.filter((i) => !moved.includes(i)), ...moved];
    }),
  ];
}

export function packSection(panes: readonly ToPack[]): Packing {
  const [asTheyCome, ...others] = ordersOf(panes).map((order) => {
    const packing = packInOrder(order.map((i) => panes[i]));
    const back = new Array<Packed>(panes.length);
    order.forEach((i, at) => (back[i] = packing.panes[at]));
    return { ...packing, panes: back };
  });
  return others.reduce(
    (best, other) => (other.cost + MOVED < best.cost ? { ...other, cost: other.cost + MOVED } : best),
    asTheyCome,
  );
}

function packInOrder(panes: readonly ToPack[]): Packing {
  const all = panes.map(withWay);
  // The cheapest way from pane i to the end.
  const best: Array<{ cost: number; count: number; band: Band | null }> = new Array(all.length + 1);
  best[all.length] = { cost: 0, count: 0, band: null };
  for (let from = all.length - 1; from >= 0; from--) {
    best[from] = { cost: Infinity, count: 0, band: null };
    for (const [count, band] of bandsFrom(all, from)) {
      const cost = band.cost + best[from + count].cost;
      if (cost < best[from].cost) best[from] = { cost, count, band };
    }
  }
  const out: Packed[] = [];
  let y = 0;
  for (let from = 0; from < all.length; from += best[from].count) {
    const { band } = best[from];
    out.push(...place(band!, y));
    y += band!.h;
  }
  return { panes: out, h: y, cost: best[0].cost };
}
