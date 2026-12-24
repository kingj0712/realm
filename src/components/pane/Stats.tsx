import type { FC, ReactNode } from 'react';
import { usePaneSize, usePaneValue } from '../../layout/PaneContext';
import { Digits } from './Digits';
import { ROW_PX, roomUnderLead } from './fit';
import { useFoot } from './room';
import type { Stat } from './statText';

const Unit: FC<{ unit?: string }> = ({ unit }) =>
  unit ? <span className={unit === '%' ? 'unit unit--tight' : 'unit'}>{unit}</span> : null;

// Only what starts with a number is set in the readout face. "~Feb 13" is text
// with a number in it, "None" is a word and also steps back a tone.
function valueClass(base: string, value: ReactNode): string {
  if (typeof value !== 'string' || /^[~+\u2212-]?\d/.test(value)) return base;
  return /\d/.test(value) ? `${base} is-text` : `${base} is-text is-word`;
}

const Value: FC<{ base: string } & Omit<Stat, 'label'>> = ({ base, value, unit }) => {
  const className = valueClass(base, value);
  return (
    <span className={className}>
      {typeof value === 'string' && className === base ? <Digits>{value}</Digits> : value}
      <Unit unit={unit} />
    </span>
  );
};

// Label over value. For a row of two to four under a chart.
export const StatCell: FC<Stat> = ({ label, value, unit }) => (
  <div className="stat-cell">
    <div className="stat-cell__label">{label}</div>
    <Value base="stat-cell__value" value={value} unit={unit} />
  </div>
);

// Label left, value right, one 20px line. For a column.
export const TagRow: FC<Stat> = ({ label, value, unit }) => (
  <div className="tag-row">
    <span className="tag-row__label">{label}</span>
    <Value base="tag-row__value" value={value} unit={unit} />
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
  const cells = as ? as === 'cells' : w !== 'narrow' && (cls === 'T' || cls === 'XL' || cls === 'W');
  // Cells under each other happen in one place, beside the slim tank of a phone.
  const room = usePaneValue((box) => {
    if (cls !== 'M' && cls !== 'L') return Infinity;
    const px = roomUnderLead(box, foot);
    if (cells && w !== 'narrow') return Infinity;
    return Math.max(0, Math.floor(cells ? (px + CELL_GAP) / (CELL_PX + CELL_GAP) : px / ROW_PX));
  });
  const shown = items.slice(0, room);
  if (shown.length === 0) return null;
  const Item = cells ? StatCell : TagRow;
  return (
    <div className={cells ? 'stats stats--cells' : 'stats stats--rows'}>
      {shown.map((item) => (
        <Item key={item.label} {...item} />
      ))}
    </div>
  );
};
