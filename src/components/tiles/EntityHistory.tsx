import { useState, type FC } from 'react';
import { PlotChart } from './PlotChart';
import {
  DAY_MS,
  useEntity,
  useHassEnv,
  useHistoryPhase,
  useHistoryPoints,
  useHistorySummary,
} from '../../hass';
import { notAvailable } from '../../format/missing';
import { Segmented, Stats, dayStats, hasTrend, minSpanFor, readingOf, type Stat } from '../pane';
import { DATED_MS, drawnSpan, windowLabel } from '../pane/trend';
import { useMinute } from '../pane/clock';

const WEEK_MS = 7 * DAY_MS;
// A point per quarter of an hour in a day, and in anything longer as many as there are px
// to tell apart.
const bucketsOf = (windowMs: number) => (windowMs > WEEK_MS ? 120 : windowMs === WEEK_MS ? 84 : 96);

// The stretches to choose from: a day, a week, and the one of the pane.
export function stretches(windowMs: number): number[] {
  const all = new Set([DAY_MS, windowMs]);
  if (windowMs > WEEK_MS) all.add(WEEK_MS);
  return [...all].sort((a, b) => a - b);
}

interface EntityHistoryProps {
  entityId: string;
  // How far back the pane looks that this was opened from.
  windowMs?: number;
  // What it has worked out from there. Over the high and the low.
  figures?: readonly Stat[];
}

// The past of one number, for the detail window and the entity page: the
// plot with its axes and its figures under it. A word gets StateDetail
// instead. No frame and no number of its own: the window around it already says
// the name and the reading.
// Put it in a <Pane> with a height, like a tile.
export const EntityHistory: FC<EntityHistoryProps> = ({ entityId, windowMs = DAY_MS, figures = [] }) => {
  const entity = useEntity(entityId);
  const env = useHassEnv();
  const [span, setSpan] = useState(windowMs);
  const reading = entity ? readingOf(entity, env) : null;
  const id = reading ? entityId : '';
  const buckets = bucketsOf(span);
  const points = useHistoryPoints(id, buckets, span);
  const phase = useHistoryPhase(id, span);
  const summary = useHistorySummary(id, span);
  const now = useMinute();
  if (!reading) return null;
  const choices = stretches(windowMs);
  const drawn = hasTrend(points);
  // A day of nothing is nothing. With a choice, or while a month is on its way, the place
  // of the plot stays.
  if (!drawn && choices.length === 1 && figures.length === 0) return null;
  // "High 47, low 47, average 47" is one fact, and the flat line has said it.
  const stats = dayStats(summary, reading, env.locale, true);
  const flat = stats.length > 1 && stats[0].value === stats[1].value;
  return (
    <div className="entity-history">
      {choices.length > 1 && (
        <div className="entity-history__span">
          <Segmented
            label="Stretch"
            options={choices.map((ms) => ({ value: String(ms), label: windowLabel(ms) }))}
            value={String(span)}
            requested={undefined}
            onSelect={(ms) => setSpan(Number(ms))}
          />
        </div>
      )}
      {figures.length > 0 && <Stats items={figures} as="cells" />}
      {drawn ? (
        <PlotChart
          points={points}
          buckets={buckets}
          windowMs={span}
          format={reading.format}
          formatLimit={reading.formatLimit}
          unit={reading.unit}
          minSpan={minSpanFor(reading.unit, reading.value)}
          // Said by the choice over it, unless there is less than that.
          named={span > DATED_MS && drawnSpan(points, now, span, buckets) === windowLabel(span)}
        />
      ) : (
        <div className="plot-chart">
          {phase === 'error' && <span className="slot-note">{notAvailable('History')}</span>}
        </div>
      )}
      {drawn && stats.length > 0 && !flat && <Stats items={stats} as="cells" />}
    </div>
  );
};
