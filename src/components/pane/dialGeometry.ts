// Geometry of the 270 degree dial (spec 7.4). Pure, in px of the dial's own
// box. The opening is at the bottom; the scale runs clockwise from bottom left.

import { lineWidth } from './fit';

export interface DialGeometry {
  size: number; // outer diameter
  center: number;
  radius: number; // of the middle of the track
  stroke: number;
  // The whole track. It is given pathLength 100, so a fill is a dash of that
  // many percent.
  track: string;
  // Height the arc needs, down to its two ends.
  arcHeight: number;
}

const START = 135; // degrees, clockwise from three o'clock
const SWEEP = 270;
const COS45 = Math.SQRT1_2;
// Room for the limit ticks to cross the track.
const OVERSHOOT = 2;

const r1 = (n: number) => Math.round(n * 10) / 10;

export function dialPoint(g: { center: number }, fraction: number, radius: number): { x: number; y: number } {
  const a = ((START + SWEEP * fraction) * Math.PI) / 180;
  return { x: r1(g.center + radius * Math.cos(a)), y: r1(g.center + radius * Math.sin(a)) };
}

export function dialGeometry(size: number): DialGeometry {
  const center = size / 2;
  // 7 to 8% of the diameter, and never a hairline.
  const stroke = Math.max(5, Math.round(size * 0.075));
  const radius = center - stroke / 2 - OVERSHOOT;
  const from = dialPoint({ center }, 0, radius);
  const to = dialPoint({ center }, 1, radius);
  return {
    size,
    center,
    radius,
    stroke,
    track: `M${from.x},${from.y}A${radius},${radius} 0 1 1 ${to.x},${to.y}`,
    arcHeight: center + (radius + stroke / 2) * COS45,
  };
}

// Height of the line of numbers under the two ends.
export const DIAL_FOOT = 18;
export const DIAL_MAX = 180;

// The biggest dial for a box: it needs the full diameter across and, with its
// line of numbers, a bit less than that down. Even, so its center is a whole px.
export function dialSizeFor(width: number, height: number, foot: number = DIAL_FOOT): number {
  let size = Math.floor(Math.min(DIAL_MAX, width) / 2) * 2;
  while (size > 40 && dialGeometry(size).arcHeight + foot > height) size -= 2;
  return size;
}

export const fractionOf = (value: number, min: number, max: number) =>
  max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0;

// Room for a line of text between the two ends of the scale? Their labels are
// centered under the ends, so half of each reaches in. 6px of air on each side.
export function footFits(g: DialGeometry, foot: string, min: string, max: string): boolean {
  const chord = 2 * g.radius * COS45;
  return lineWidth(foot) + (lineWidth(min) + lineWidth(max)) / 2 + 12 <= chord;
}
