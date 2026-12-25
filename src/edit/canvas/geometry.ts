// Cells to px and back, for what edit mode draws over the grid. Pure.
//
// Notes to self: boxOf has to give the same whole px as react-grid-layout does, or
// an outline sits half a px beside the pane it is around. It rounds the left edge of
// a pane and the left edge of what comes after it, and takes the gutter off that.

import { GRID_MARGIN, ROW_HEIGHT, type Rect } from '../../layout/grid';

export interface Metrics {
  // Of the grid, in px and in columns.
  width: number;
  cols: number;
}

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

const [GUTTER_X, GUTTER_Y] = GRID_MARGIN;

// From one row to the next, and from one column to the next.
export const STEP_Y = ROW_HEIGHT + GUTTER_Y;
export const stepX = ({ width, cols }: Metrics): number => (width + GUTTER_X) / cols;

export function boxOf(rect: Rect, m: Metrics): Box {
  const step = stepX(m);
  const left = Math.round(rect.x * step);
  return {
    left,
    top: rect.y * STEP_Y,
    width: Math.round((rect.x + rect.w) * step) - GUTTER_X - left,
    height: rect.h * STEP_Y - GUTTER_Y,
  };
}

// The cell a px position is at, not rounded: what is near enough is for landing.ts.
export const cellAt = (at: Point, m: Metrics): Point => ({ x: at.x / stepX(m), y: at.y / STEP_Y });

// The smallest rectangle around all of them.
export function around(rects: readonly Rect[]): Rect {
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  return {
    x,
    y,
    w: Math.max(...rects.map((r) => r.x + r.w)) - x,
    h: Math.max(...rects.map((r) => r.y + r.h)) - y,
  };
}
