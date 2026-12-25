import type { FC } from 'react';
import type { TileStatus } from './BaseTile';
import { DAY_MS, useHistoryPoints } from '../../hass';
import { StatusGlyph, TrendSlot, hasTrend, minSpanFor, type Reading, type Thresholds } from '../pane';
import { Digits } from '../pane/Digits';

// What the two tables (rooms, metrics) have in common.

interface FigureProps {
  text: string;
  unit?: string;
  // Past a limit: the mark goes in front of the number. The number never takes the
  // color.
  status?: TileStatus;
}

export const Figure: FC<FigureProps> = ({ text, unit, status }) => (
  <span className="figure">
    {(status === 'warn' || status === 'alarm') && <StatusGlyph kind={status} size={14} />}
    <span className="figure__num">
      <Digits>{text}</Digits>
    </span>
    {unit && <span className={unit === '%' ? 'unit unit--tight' : 'unit'}>{unit}</span>}
  </span>
);

const POINTS = 48;

interface TrendCellProps {
  entityId: string;
  reading: Reading;
  thresholds?: Thresholds;
}

// The last day of one row, as a line. Empty while there is no history for one.
export const TrendCell: FC<TrendCellProps> = ({ entityId, reading, thresholds }) => {
  const points = useHistoryPoints(entityId, POINTS, DAY_MS);
  if (!hasTrend(points)) return null;
  return (
    <TrendSlot
      micro
      points={points}
      buckets={POINTS}
      windowMs={DAY_MS}
      format={reading.format}
      thresholds={thresholds}
      minSpan={minSpanFor(reading.unit, reading.value)}
    />
  );
};
