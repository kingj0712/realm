import { useState, type FC, type ReactNode } from 'react';
import { BaseTile } from './BaseTile';
import { PlotChart } from './PlotChart';
import { SparklineTile } from './SparklineTile';
import { ValueTile } from './ValueTile';
import {
  DAY_MS,
  HOUR_MS,
  MINUTE_MS,
  useEntityDisplay,
  useHassEnv,
  useHistoryPhase,
  useHistoryPoints,
  useHistorySummary,
} from '../../hass';
import { EntityDetailModal } from '../EntityDetailModal';
import { notAvailable } from '../../format/missing';
import { joinUnitText } from '../../format/value';
import {
  ContextLine,
  Hero,
  NumberContext,
  Stats,
  TrendSlot,
  WELL_MIN,
  dayRangeText,
  dayStats,
  evaluateThresholds,
  hasTrend,
  minSpanFor,
  readingOf,
  useListsFigures,
  useMinute,
  usePaneSize,
  useRoomFor,
  type Thresholds,
} from '../pane';
import { DATED_MS, drawnSpan } from '../pane/trend';

interface PlotTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
  // Decimals. Left out, or null as older panes have it: as many as the sensor's other
  // panes show (format/value.ts).
  precision?: number | null;
  // How many points the line is drawn with: the window cut into that many
  // averages.
  points?: number;
  // The Inspector sets hours. Older layouts stored only a free-text label.
  hours?: number;
  timeRange?: string;
  thresholds?: Thresholds;
}

const RANGE_UNITS: Record<string, number> = { m: MINUTE_MS, h: HOUR_MS, d: DAY_MS, w: 7 * DAY_MS };

// Interpret a saved label only when the entire string is a duration. Never
// write it back: a later edit to Hours shown takes precedence.
function plotWindow({ hours, timeRange }: PlotTileProps): number {
  if (typeof hours === 'number' && hours > 0 && Number.isFinite(hours * HOUR_MS)) return hours * HOUR_MS;
  if (typeof timeRange !== 'string') return DAY_MS;
  const match = /^(\d+)\s*([mhdw])$/.exec(timeRange.trim().toLowerCase());
  if (!match) return DAY_MS;
  const ms = Number(match[1]) * RANGE_UNITS[match[2]];
  return Number.isSafeInteger(ms) && ms > 0 ? ms : DAY_MS;
}

// The chart you can read values off, with a time axis and a readout under the
// pointer. The number and its line come first, as in every pane; the chart gets
// all the rest, and at XL the full width.
export const PlotTile: FC<PlotTileProps> = (props) => {
  const { entityId, label, icon, points: buckets = 60, thresholds } = props;
  const precision = props.precision ?? undefined;
  const display = useEntityDisplay(entityId);
  const env = useHassEnv();
  const { cls } = usePaneSize();
  const [open, setOpen] = useState(false);
  const windowMs = plotWindow(props);

  // A short pane has no room for axes. There it is a sparkline, which reads its
  // own history.
  const axes = cls !== 'S';
  const reading = display.missing ? null : readingOf(display.entity, env, precision);
  const historyId = reading && axes ? entityId : '';
  const points = useHistoryPoints(historyId, buckets, windowMs);
  const summary = useHistorySummary(historyId, windowMs);
  const phase = useHistoryPhase(historyId, windowMs);
  const now = useMinute();
  const listed = useListsFigures();
  // An hour axis under a plot takes 18px. A pane dragged very low has only room
  // for the line itself.
  const roomForAxes = useRoomFor(WELL_MIN);

  if (display.missing || !reading) return <ValueTile entityId={entityId} label={label} icon={icon} />;
  if (!axes) {
    return <SparklineTile {...{ entityId, label, icon, precision, thresholds, windowMs }} points={buckets} />;
  }
  const entity = display.entity;
  const friendly = label ?? (entity.attributes.friendly_name as string | undefined) ?? entityId;

  // The limits are lines in the chart, with their numbers. A range strip under the
  // hero would say them a second time, so the line is always about the window.
  const stats = listed ? dayStats(summary, reading, env.locale, false) : [];
  const chart = {
    points,
    buckets,
    windowMs,
    format: reading.format,
    formatLimit: reading.formatLimit,
    thresholds,
    minSpan: minSpanFor(reading.unit, reading.value),
  };
  const range = stats.length === 0 ? dayRangeText(summary, reading) : null;
  const drawn = hasTrend(points);
  const span = drawnSpan(points, now, windowMs, buckets);
  const context =
    phase === 'error' ? (
      <ContextLine>{notAvailable('History')}</ContextLine>
    ) : // NumberContext talks about the last 24 hours. Another window says its own.
    windowMs === DAY_MS ? (
      <NumberContext entity={entity} reading={reading} figures={stats.length > 0} />
    ) : range ? (
      <ContextLine>{`${range} in ${span}`}</ContextLine>
    ) : undefined;
  const isDated = windowMs > DATED_MS;

  return (
    <>
      <BaseTile
        entityId={entityId}
        label={friendly}
        icon={icon}
        status={evaluateThresholds(reading.value, thresholds)}
        meta={isDated && drawn && roomForAxes && !range ? span : undefined}
        onClick={() => setOpen(true)}
        primary={<Hero value={reading.text} shorter={reading.shorter} unit={reading.unit} />}
        context={context}
        flex={
          !drawn ? (
            // Its place, for as long as it is on its way.
            phase === 'waiting' ? (
              <div className="chart-first" />
            ) : undefined
          ) : roomForAxes ? (
            <PlotChart {...chart} unit={reading.unit} named={isDated} />
          ) : (
            <TrendSlot {...chart} />
          )
        }
        attrs={stats.length > 0 ? <Stats items={stats} /> : undefined}
      />
      {open && (
        <EntityDetailModal
          entityId={entityId}
          title={friendly}
          pill={joinUnitText(reading.text, reading.unit)}
          windowMs={windowMs}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
};
