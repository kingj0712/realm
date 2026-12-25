import { useContext, type CSSProperties, type FC, type ReactNode } from 'react';
import { usePaneSize, usePaneValue } from '../../layout/PaneContext';
import { Digits } from './Digits';
import { ROW_PX, roomUnderLead } from './fit';
import { OpenContext, useFoot } from './room';
import type { Stat } from './statText';
import { Unit } from './Unit';

// Only what starts with a number is set in the readout face. "~Feb 13" is text
// with a number in it, "None" is a word and also steps back a tone.
function valueClass(base: string, value: ReactNode, isWord = false): string {
  if (isWord) return `${base} is-text is-word`;
  if (typeof value !== 'string' || /^[~+\u2212-]?\d/.test(value)) return base;
  return /\d/.test(value) ? `${base} is-text` : `${base} is-text is-word`;
}

const Value: FC<{ base: string } & Omit<Stat, 'label'>> = ({ base, value, unit, isWord }) => {
  const className = valueClass(base, value, isWord);
  return (
    <span className={className}>
      {typeof value === 'string' && className === base ? <Digits>{value}</Digits> : value}
      <Unit>{unit}</Unit>
    </span>
  );
};

// Label over value. For a row of two to four under a chart.
const StatCell: FC<Stat> = ({ label, ...value }) => (
  <div className="stat-cell">
    <div className="stat-cell__label">{label}</div>
    <Value base="stat-cell__value" {...value} />
  </div>
);

// Label left, value right, one 20px line. For a column.
export const TagRow: FC<Stat> = ({ label, ...value }) => (
  <div className="tag-row">
    <span className="tag-row__label">{label}</span>
    <Value base="tag-row__value" {...value} />
  </div>
);

interface StatsProps {
  items: readonly Stat[];
  // Leave it out and the pane decides: a row of cells where there is width for
  // it (T, XL, W), a column of tag rows everywhere else.
  as?: 'cells' | 'rows';
}

const CELL_PX = 40;
const CELL_GAP = 8;

// The secondary figures of a pane. Goes in BaseTile's `attrs` slot. Put the one
// that matters most first: under the hero of a regular pane (M, and the column
// of an L) only as many are shown as there is height for.
export const Stats: FC<StatsProps> = ({ items, as }) => {
  const { cls, w } = usePaneSize();
  const foot = useFoot();
  // In a row from the left, whatever the pane asks for beside its chart. Over the
  // buttons of a finger there is no height for one, and then it is a line after all.
  const across = useContext(OpenContext);
  const open = usePaneValue((box) => across > 0 && roomUnderLead(box, foot) >= CELL_PX);
  const own = as ? as === 'cells' : w !== 'narrow' && (cls === 'T' || cls === 'XL' || cls === 'W');
  const cells = open || (own && across === 0);
  // Cells under each other happen in one place, beside the slim tank of a phone.
  const room = usePaneValue((box) => {
    if (cls !== 'M' && cls !== 'L') return Infinity;
    const px = roomUnderLead(box, foot);
    if (open) return across * Math.floor((px + CELL_GAP) / (CELL_PX + CELL_GAP));
    if (cells && w !== 'narrow') return Infinity;
    return Math.max(0, Math.floor(cells ? (px + CELL_GAP) / (CELL_PX + CELL_GAP) : px / ROW_PX));
  });
  const shown = items.slice(0, room);
  if (shown.length === 0) return null;
  const Item = cells ? StatCell : TagRow;
  return (
    <div
      className={`stats stats--${cells ? 'cells' : 'rows'}${open ? ' stats--open' : ''}`}
      style={open ? ({ '--across': across } as CSSProperties) : undefined}
    >
      {shown.map((item) => (
        <Item key={item.label} {...item} />
      ))}
    </div>
  );
};
