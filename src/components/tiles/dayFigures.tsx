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

// Undefined leaves it to the pane.
export function figuresAs(box: PaneBox, hero: HeroText, stats: readonly Stat[]): 'rows' | undefined {
  const { cls, w, h } = paneSizeFor(box.w, box.h);
  // Everywhere else they are rows already, or have the width of a strip.
  if (stats.length === 0 || w === 'narrow' || (cls !== 'T' && cls !== 'XL')) return undefined;
  const body = box.w - 2 * INSET_X;
  const lead = Math.max(LEAD_MIN, numeralWidth(hero.text.length, hero.unit, h, h));
  const room = cls === 'T' ? body : body - lead - COL_GAP;
  const fit = Math.floor((room + COL_GAP) / (CELL_MIN + COL_GAP));
  const pitch = (room + COL_GAP) / Math.max(1, Math.min(stats.length, fit));
  // The last one of a row ends at the edge of the pane, and not in the gap behind it.
  const isTight = stats.some((s, i) => figureWidth(s) + ((i + 1) % fit ? AIR : COL_GAP) > pitch);
  return isTight ? 'rows' : undefined;
}

export const DayFigures: FC<{ items: readonly Stat[]; hero: HeroText }> = ({ items, hero }) => (
  <Stats items={items} as={usePaneValue((box) => figuresAs(box, hero, items))} />
);
