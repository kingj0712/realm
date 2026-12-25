// Where the machines of the Laundry pane go. Pure, in px of the pane's body.

export interface MachinePlan {
  // 'side'  the drum, and what it does to its right
  // 'stack' the drum, and what it does under it
  // 'line'  no drum: a meter per machine
  form: 'side' | 'stack' | 'line';
  columns: number;
  drumPx: number;
  // The time left at hero size, or as a figure.
  big: boolean;
  // Lines under the time left: when it is done, and the program. 0 = there is no
  // height for one.
  lines: 0 | 1 | 2;
  // Then the end stands behind the time, if the row is wide enough.
  tail: boolean;
  // One line is wide enough for both.
  joined: boolean;
  // Rows of extra sensors there is room for beside or under the text.
  extras: number;
  // Days of history with each machine. 0 = none.
  days: number;
  // They stand to the right of the text and not under the machine: a house with
  // one machine, in a wide pane.
  daysBeside: boolean;
}

export const MACHINE_GAP = 32;
export const ROW_GAP = 16;
const NAME = 16;
const LINE = 16;
const ROW = 20;
const FIGURE = 24;
const HERO = 32;
const DRUM_MAX = 168;
// "Done 10:41 PM" beside the drum.
const TEXT_MIN = 76;
const DRUM_TEXT_GAP = 12;
// "48 min", and "Done 10:41 PM" behind it.
const TAIL_MIN = 160;
// "Heavy duty, done 10:41 PM".
const JOINED_MIN = 180;
// Rows of a week, and the hours under them.
export const DAY_ROW = 16;

const PLAIN: MachinePlan = {
  form: 'side',
  columns: 1,
  drumPx: 0,
  big: false,
  lines: 1,
  tail: false,
  joined: false,
  extras: 0,
  days: 0,
  daysBeside: false,
};

// As many days as `px` holds, and none rather than one or two.
const daysIn = (px: number) => (px >= 4 * DAY_ROW ? Math.min(7, Math.floor(px / DAY_ROW) - 1) : 0);

export function planMachines(width: number, height: number, count: number): MachinePlan {
  const n = Math.max(1, count);
  const column = (columns: number) => (width - (columns - 1) * MACHINE_GAP) / columns;
  const even = (px: number) => Math.floor(px / 2) * 2;

  const single = n === 1 && width >= 440 ? { days: daysIn(height), daysBeside: true } : {};

  // Short: side by side, as long as there is a drum worth drawing.
  if (height < 100) {
    const wide = column(n);
    const drumPx = even(Math.min(height - 2, wide - DRUM_TEXT_GAP - TEXT_MIN));
    if (drumPx < 44) {
      return { ...PLAIN, form: 'line', columns: 1, drumPx: 0 };
    }
    const joined = wide - drumPx - DRUM_TEXT_GAP >= JOINED_MIN;
    return { ...PLAIN, columns: n, drumPx, big: wide >= 200, joined, ...single };
  }

  // Wide: a half each. Under the machines of a tall one, their last days.
  if (width >= 440) {
    const drumPx = even(Math.min(DRUM_MAX, height, column(n) - DRUM_TEXT_GAP - 120));
    const days = daysIn(height - drumPx - ROW_GAP);
    const extras = Math.max(0, Math.floor((drumPx - NAME - HERO - 2 * LINE - 8) / ROW));
    return { ...PLAIN, columns: n, drumPx, big: true, lines: 2, extras, days, ...single };
  }

  // Under each other, the drum as big as its row, or next to each other with the
  // text underneath, when that makes the drums a good deal bigger.
  const row = (height - (n - 1) * ROW_GAP) / n;
  const side = even(Math.min(DRUM_MAX, row, width - DRUM_TEXT_GAP - TEXT_MIN));
  const stack = even(Math.min(DRUM_MAX, height - NAME - FIGURE - LINE - 8, column(n)));
  if (n > 1 && stack > side * 1.2 && column(n) >= 90) {
    return { ...PLAIN, form: 'stack', columns: n, drumPx: stack };
  }
  const text = width - side - DRUM_TEXT_GAP;
  const big = text >= 110 && row >= 100;
  const lines = row >= 80 ? 2 : row >= NAME + FIGURE + LINE ? 1 : 0;
  const used = NAME + (big ? HERO : FIGURE) + lines * LINE + 8;
  const extras = text >= 110 ? Math.max(0, Math.floor((row - used) / ROW)) : 0;
  const days = n === 1 ? daysIn(height - side - ROW_GAP) : 0;
  const tail = lines === 0 && text >= TAIL_MIN;
  return { ...PLAIN, columns: 1, drumPx: side, big, lines, tail, extras, days };
}
