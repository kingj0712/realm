import type { FC } from 'react';
import { PlotChart } from './PlotChart';
import { DAY_MS, useEntity, useHassEnv, useHistoryPoints, useHistorySummary } from '../../hass';
import { Stats, dayStats, hasTrend, minSpanFor, readingOf } from '../pane';

const BUCKETS = 96;

// The last day of one number, for the detail window and the entity page: the
// plot with its axes and the day's figures under it. A word gets StateDetail
// instead. No frame and no number of its own: the window around it already says
// the name and the reading.
// Put it in a <Pane> with a height, like a tile.
export const EntityHistory: FC<{ entityId: string }> = ({ entityId }) => {
  const entity = useEntity(entityId);
  const env = useHassEnv();
  const reading = entity ? readingOf(entity, env) : null;
  const points = useHistoryPoints(reading ? entityId : '', BUCKETS, DAY_MS);
  const day = useHistorySummary(reading ? entityId : '');
  if (!reading || !hasTrend(points)) return null;
  // "High 47, low 47, average 47" is one fact, and the flat line has said it.
  const stats = dayStats(day, reading, env.locale, true);
  const flat = stats.length > 1 && stats[0].value === stats[1].value;
  return (
    <div className="entity-history">
      <PlotChart
        points={points}
        buckets={BUCKETS}
        windowMs={DAY_MS}
        format={reading.format}
        formatLimit={reading.formatLimit}
        unit={reading.unit}
        minSpan={minSpanFor(reading.unit, reading.value)}
      />
      {stats.length > 0 && !flat && <Stats items={stats} as="cells" />}
    </div>
  );
};
