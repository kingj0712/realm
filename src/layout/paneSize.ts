// How big a pane is, in words. Pure math: base px in, a size class out.
//
// Notes to self:
// - The input is the pane's REAL size on screen (after the breakpoint reflow,
//   with Home Assistant's sidebar open), never the saved w and h. A 3 column
//   pane is 336px on a desktop, 242px on a small laptop and 175px on a phone.
// - The thresholds are the ones in docs/design/pane-evaluation.md 5.3, in base
//   px. A canvas scale other than 1 divides the measured px first.
// - There are nine possible answers and each one is a single frozen object, so
//   `===` works, React bails out by itself when a resize does not change the
//   class, and a size can sit in a dependency list.
import { GRID_MARGIN, ROW_HEIGHT, type Rect } from './grid';

export const PANE_BREAKS = {
  height: { regular: 150, tall: 280 },
  // Under 200 is compact mode: no header icon, no meta, one column of content.
  width: { regular: 200, wide: 480 },
} as const;

export type PaneHeight = 'short' | 'regular' | 'tall';
export type PaneWidth = 'narrow' | 'regular' | 'wide';
// The composition a pane draws. Narrow is a flag on top of S, M and T.
//   S  short          hero and one line        W  short and wide    hero, chart to its right
//   M  regular        hero, context, one block L  regular and wide  hero column, chart column
//   T  tall           M plus attributes        XL tall and wide     hero, big chart, attributes
export type PaneClass = 'S' | 'M' | 'T' | 'W' | 'L' | 'XL';

export interface PaneSize {
  readonly cls: PaneClass;
  readonly h: PaneHeight;
  readonly w: PaneWidth;
}

// A pane's box in base px.
export interface PaneBox {
  readonly w: number;
  readonly h: number;
}

const HEIGHTS: readonly PaneHeight[] = ['short', 'regular', 'tall'];
const WIDTHS: readonly PaneWidth[] = ['narrow', 'regular', 'wide'];

function classFor(h: PaneHeight, w: PaneWidth): PaneClass {
  const wide = w === 'wide';
  if (h === 'short') return wide ? 'W' : 'S';
  if (h === 'regular') return wide ? 'L' : 'M';
  return wide ? 'XL' : 'T';
}

const SIZES: ReadonlyMap<string, PaneSize> = new Map(
  HEIGHTS.flatMap((h) =>
    WIDTHS.map((w): [string, PaneSize] => [`${h}|${w}`, Object.freeze({ cls: classFor(h, w), h, w })]),
  ),
);

export function paneSizeFor(width: number, height: number, scale: number = 1): PaneSize {
  const w = width / scale;
  const h = height / scale;
  const { height: byHeight, width: byWidth } = PANE_BREAKS;
  const ph: PaneHeight = h >= byHeight.tall ? 'tall' : h >= byHeight.regular ? 'regular' : 'short';
  const pw: PaneWidth = w >= byWidth.wide ? 'wide' : w >= byWidth.regular ? 'regular' : 'narrow';
  return SIZES.get(`${ph}|${pw}`)!;
}

// The px box a grid rect will get. The dashboard uses it to give each pane its
// size BEFORE the first paint; after that the shared ResizeObserver reports the
// real one (see PaneContext.tsx).
export function gridPaneBox(rect: Pick<Rect, 'w' | 'h'>, cols: number, containerWidth: number): PaneBox {
  const [mx, my] = GRID_MARGIN;
  const colW = (containerWidth - mx * (cols - 1)) / cols;
  return {
    w: rect.w * colW + Math.max(0, rect.w - 1) * mx,
    h: rect.h * ROW_HEIGHT + Math.max(0, rect.h - 1) * my,
  };
}
