// Which form the hosts of the Homelab pane take. Pure, in px of the pane's body.
import { lineWidth } from '../pane/fit';
import { columnsThatFit } from '../pane/rows';

//
// Notes to self: the richest form in which every host fits. Three hosts in a
// regular pane get a block each, eight get a line each, and only when even lines
// run out of room is somebody left out (ListSlot then says how many).

export type HostForm =
  | 'card' // its name over its meters, and its day under them where there is room
  | 'block' // its name beside its meters: a table whose bars line up
  | 'duo' // for 151px: its name, then the two meters side by side
  | 'line'; // everything in one line

export interface HostPlan {
  form: HostForm;
  columns: number;
  // With the disk, or processor and memory alone.
  metrics: 2 | 3;
  // Height of the day of each card. 0 = none.
  trendPx: number;
  // The day stands to the right of the meters: a bar 600px long is a ruler.
  beside: boolean;
  // Lines only.
  rowPx: number;
}

export interface HostRoom {
  // The body of the pane.
  width: number;
  height: number;
  count: number;
  // At least one host has a disk sensor.
  disks: boolean;
}

const LINE = 20;
const HOST_GAP = 16;
// Two columns are two things: the gap of --col-gap-split.
const HOST_COLUMN_GAP = 32;
// Label, a bar worth looking at, value.
const CARD_MIN = 132;
const BLOCK_MIN = 200;
// A trend in its well with its foot, and the most it may take: past that a
// narrow column is a tower.
const DAY_MIN = 54;
const DAY_MAX = 144;
const DAY_GAP = 12;
// A column this wide holds a cell of meters and a day next to it.
const BESIDE_MIN = 420;
// Under this the split of name, processor and memory leaves no bars.
export const WIDE_LINE = 290;

export function planHosts({ width, height, count, disks }: HostRoom): HostPlan {
  const most = Math.max(1, Math.floor((width + HOST_COLUMN_GAP) / (CARD_MIN + HOST_COLUMN_GAP)));
  const wide = width >= 440;
  const fits = (rows: number, px: number) => rows * (px + HOST_GAP) - HOST_GAP <= height;

  const card = (columns: number, metrics: 2 | 3): HostPlan | null => {
    const rows = Math.ceil(count / columns);
    const px = LINE + metrics * LINE;
    if (columns > most || !fits(rows, px)) return null;
    const share = (height - (rows - 1) * HOST_GAP) / rows;
    const spare = share - px - DAY_GAP;
    const beside = (width + HOST_COLUMN_GAP) / columns - HOST_COLUMN_GAP >= BESIDE_MIN;
    const trendPx = beside ? Math.floor(share) : spare >= DAY_MIN ? Math.min(DAY_MAX, Math.floor(spare)) : 0;
    return { form: 'card', columns, metrics, trendPx, beside, rowPx: 0 };
  };
  const sets: Array<2 | 3> = disks ? [3, 2] : [2];

  if (wide) {
    // A column each, then two rows of them.
    for (const rows of [1, 2, 3]) {
      const columns = Math.ceil(count / rows);
      for (const metrics of sets) {
        const plan = card(columns, metrics);
        if (plan) return plan;
      }
    }
  } else {
    for (const metrics of sets) {
      const plan = card(1, metrics);
      if (plan) return plan;
      if (width >= BLOCK_MIN && fits(count, metrics * LINE)) {
        return { form: 'block', columns: 1, metrics, trendPx: 0, beside: false, rowPx: 0 };
      }
    }
    // 20 for the name, 26 for the two meters under it, and 10 of air.
    if (width < BLOCK_MIN && count * 56 <= height + 10) {
      return { form: 'duo', columns: 1, metrics: 2, trendPx: 0, beside: false, rowPx: 0 };
    }
    // Four of them stand two by two.
    if (count === 4) {
      const plan = card(2, 2);
      if (plan) return plan;
    }
  }
  const rowPx = count * 24 <= height ? 24 : LINE;
  return { form: 'line', columns: 1, metrics: 2, trendPx: 0, beside: false, rowPx };
}

// ---- names ------------------------------------------------------------------------

// A name is 14px in the label face, and lineWidth counts at 12.
const namePx = (name: string): number => Math.ceil((lineWidth(name) * 14) / 12) + 2;
// A meter in a line: its label, 16px of bar, its value. The bar gives way before the name
// does: the number beside it says the same, and nothing else says who is down.
const METER_MIN = 80;
const SLIM_METER = 72;
const NAME_MIN = 56;
export const LINE_COLUMN = 220;

// Px of the name column of the lines: what the longest name needs, up to what the meters
// leave and to half of the row.
export function lineNames(names: readonly string[], { width, count }: HostRoom, meters: number): number {
  const across = Math.min(columnsThatFit(width, LINE_COLUMN, HOST_COLUMN_GAP), count);
  const row = (width - (across - 1) * HOST_COLUMN_GAP) / across;
  // In half a phone a meter is its label and its value, and there is no bar to give way.
  const room =
    width < BLOCK_MIN ? row - SLIM_METER : Math.min(row / 2, row - meters * (METER_MIN + HOST_GAP));
  return Math.floor(Math.max(NAME_MIN, Math.min(room, Math.max(0, ...names.map(namePx)))));
}

// The same beside a block of meters, where a name has two lines.
export function blockNames(names: readonly string[], width: number): number {
  const need = names.map((name) =>
    Math.max(namePx(name) * 0.6, ...name.split(' ').map((word) => namePx(word))),
  );
  return Math.floor(Math.max(NAME_MIN, Math.min(width * 0.45, Math.max(0, ...need))));
}

const cutTo = (name: string, px: number): string => {
  let n = name.length;
  while (n > 1 && namePx(`${name.slice(0, n)}\u2026`) > px) n -= 1;
  return name.slice(0, n).trimEnd();
};

// The end of a name, where the number is: "node 4".
function tailOf(name: string): string {
  const words = name.split(' ');
  let tail = words.pop() ?? '';
  while (tail.length < 4 && words.length > 0) tail = `${words.pop()} ${tail}`;
  return tail.length > 7 ? tail.slice(-5) : tail;
}

// The names as they are printed in `px`. Two that would end up as the same letters
// (Home Assistant, Home Assistant node 4): the longer one is cut in the middle instead
// of at the end.
export function printNames(names: readonly string[], px: number): string[] {
  const cut = names.map((name) => (namePx(name) <= px ? name : cutTo(name, px)));
  return names.map((name, i) => {
    if (cut[i] === name) return name;
    const twin = names.some(
      (other, j) =>
        j !== i && other.startsWith(cut[i]) && (other.length < name.length || (other !== name && j < i)),
    );
    if (!twin) return `${cut[i]}\u2026`;
    const tail = tailOf(name);
    return `${cutTo(name, px - namePx(tail))}\u2026${tail}`;
  });
}
