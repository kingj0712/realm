// Where everything in the energy diagram goes, in px of its own box. Pure. The
// house is a column at the left edge, the sources are boxes down the right, and
// each has a pipe between them.
//
// Notes to self: px and not a viewBox. The old drawing was 300 x 180 scaled to
// fit, which printed 5px labels in a low pane and left a wide one two thirds
// empty. Here the text keeps its size and only the pipes stretch.

export interface FlowBox {
  w: number;
  h: number;
}

export interface FlowPlace {
  // Top of the box.
  y: number;
  // The pipe from the box to the house.
  path: string;
  // Middle of the pipe and the way it runs there, for the arrow.
  mid: { x: number; y: number; angle: number };
}

export interface FlowGeometry {
  homeW: number;
  boxX: number;
  boxW: number;
  boxH: number;
  // Two lines in a box: the name over the value.
  twoLine: boolean;
  places: FlowPlace[];
}

const r1 = (n: number) => Math.round(n * 10) / 10;

// One line of text is the least a box can be.
const MIN_BOX = 20;

// Is there height for `count` sources? Under this a bar of the mix says it.
export const flowFits = (h: number, count: number): boolean => h >= count * MIN_BOX;

export function flowGeometry({ w, h }: FlowBox, count: number): FlowGeometry {
  const n = Math.max(1, count);
  const narrow = w < 200;
  const tall = h >= 240;
  const minGap = h < 80 ? 2 : h < 120 ? 8 : 12;
  const boxH = Math.min(tall ? 80 : 56, Math.max(MIN_BOX, Math.floor((h - (n - 1) * minGap) / n)));
  // A tall box holds its day beside the value, which wants a little more of the width.
  const boxW = narrow ? 96 : Math.min(tall && w >= 400 ? 208 : 176, Math.round(w * (tall ? 0.52 : 0.46)));
  const homeW = narrow ? 24 : h < 80 ? 32 : 40;
  const boxX = w - boxW;
  // Two boxes at the far ends of a tall pane read as two panes, so the gap stops
  // growing and the group stands in the middle.
  const gap = n > 1 ? Math.min(48, (h - n * boxH) / (n - 1)) : 0;
  const top = (h - n * boxH - (n - 1) * gap) / 2;
  const x1 = boxX;
  const x2 = homeW;
  const places = Array.from({ length: n }, (_, i) => {
    const y = top + i * (boxH + gap);
    const from = y + boxH / 2;
    // The pipes gather a little on their way in, where they are long enough to.
    const to = h / 2 + (from - h / 2) * (narrow ? 1 : 0.62);
    const cx = (x1 + x2) / 2;
    return {
      y: r1(y),
      path: `M${r1(x1)},${r1(from)}C${r1(cx)},${r1(from)} ${r1(cx)},${r1(to)} ${r1(x2)},${r1(to)}`,
      mid: {
        x: r1(cx),
        y: r1((from + to) / 2),
        // Slope of the curve at its middle, in degrees, for a pipe running from the
        // box to the house.
        angle: r1((Math.atan2(1.5 * (to - from), 0.75 * (x2 - x1)) * 180) / Math.PI),
      },
    };
  });
  return { homeW, boxX: r1(boxX), boxW, boxH, twoLine: boxH >= 40, places };
}

// How thick a pipe is, by its part of everything that moves.
export const pipeWidth = (share: number, boxH: number): number =>
  r1(2 + Math.min(1, Math.max(0, share)) * Math.min(28, boxH * 0.4));

// Seconds a dash takes for its own length: 6 for a trickle, 2 for everything
// there is (spec 8.4). Never faster, so an alarm always outranks it.
export const flowSeconds = (share: number): number =>
  Math.round((6 - 4 * Math.min(1, Math.max(0, (share - 0.1) / 0.9))) * 10) / 10;
