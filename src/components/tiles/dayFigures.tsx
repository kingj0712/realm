// How the figures of the two day panes stand: in cells, a label over a number, or in rows
// where a cell is too narrow. What four weeks of water come to is a long number, and
// beside the highest stands its date: it was printed over the next number.
import type { FC } from 'react';
import { paneSizeFor, type PaneBox } from '../../layout/paneSize';
import { Stats, usePaneValue, type Stat } from '../pane';
import { COL_GAP, INSET_X, LEAD_MIN, lineWidth, numeralWidth } from '../pane/fit';

// The least a cell is wide (.stats--cells in pane.css).
const CELL_MIN = 72;
// A digit of the number in it, a point or a comma, and the gap in front of its unit.
const DIGIT_PX = 12;
const POINT_PX = 6;
const UNIT_GAP = 4;
// Between one figure and the next.
const AIR = 8;

const figureWidth = ({ value, unit }: Stat): number => {
  let px = unit ? UNIT_GAP + lineWidth(unit) : 0;
  for (const c of String(value)) px += /[.,]/.test(c) ? POINT_PX : DIGIT_PX;
  return px;
};

// The number they stand beside in a big pane.
interface HeroText {
  text: string;
  unit: string;
}

// The room they have in a tall pane, and how many cells that is.
function cellsIn(box: PaneBox, hero: HeroText): { room: number; fit: number } {
  const { cls, h } = paneSizeFor(box.w, box.h);
  const body = box.w - 2 * INSET_X;
  const lead = Math.max(LEAD_MIN, numeralWidth(hero.text.length, hero.unit, h, h));
  const room = cls === 'T' ? body : body - lead - COL_GAP;
  return { room, fit: Math.floor((room + COL_GAP) / (CELL_MIN + COL_GAP)) };
}

// As many as stand in one row, and three at least. The fourth had a row to itself, and took
// the chart under it the height of one.
export function figuresIn(box: PaneBox, hero: HeroText): number {
  const { cls } = paneSizeFor(box.w, box.h);
  return cls === 'T' || cls === 'XL' ? Math.max(3, cellsIn(box, hero).fit) : Infinity;
}

// Undefined leaves it to the pane.
export function figuresAs(box: PaneBox, hero: HeroText, stats: readonly Stat[]): 'rows' | undefined {
  const { cls, w } = paneSizeFor(box.w, box.h);
  // Everywhere else they are rows already, or have the width of a strip.
  if (stats.length === 0 || w === 'narrow' || (cls !== 'T' && cls !== 'XL')) return undefined;
  const { room, fit } = cellsIn(box, hero);
  const pitch = (room + COL_GAP) / Math.max(1, Math.min(stats.length, fit));
  // The last one of a row ends at the edge of the pane, and not in the gap behind it.
  const isTight = stats.some((s, i) => figureWidth(s) + ((i + 1) % fit ? AIR : COL_GAP) > pitch);
  return isTight ? 'rows' : undefined;
}

export const DayFigures: FC<{ items: readonly Stat[]; hero: HeroText }> = ({ items, hero }) => {
  const shown = items.slice(
    0,
    usePaneValue((box) => figuresIn(box, hero)),
  );
  return <Stats items={shown} as={usePaneValue((box) => figuresAs(box, hero, shown))} />;
};
