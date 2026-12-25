// Which form the hosts of the Homelab pane take. Pure, in px of the pane's body.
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
export const HOST_GAP = 16;
// Two columns are two things: the gap of --col-gap-split.
export const HOST_COLUMN_GAP = 32;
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
