import { useState, type FC, type ReactNode } from 'react';
import { BaseTile } from './BaseTile';
import { PlotChart } from './PlotChart';
import { SparklineTile } from './SparklineTile';
import { ValueTile } from './ValueTile';
import {
  DAY_MS,
  HOUR_MS,
  useEntityDisplay,
  useHassEnv,
  useHistoryPoints,
  useHistorySummary,
} from '../../hass';
import { EntityDetailModal } from '../EntityDetailModal';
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
  usePaneSize,
  useRoomFor,
  type Thresholds,
} from '../pane';
import { spanLabel } from '../pane/trend';

interface PlotTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
  // Decimals, 1 when left out. null = as many as the sensor's other panes show
  // (format/value.ts).
  precision?: number | null;
  // How many points the line is drawn with: the window cut into that many
  // averages.
  points?: number;
  // How far back it goes. 24 when left out, which is what it always drew.
  hours?: number;
  // The old window label, free text. Not printed any more: it said "60m" over a
  // day of data. The chart now names the stretch it draws. Still accepted, since
  // it is in every saved Plot pane.
  timeRange?: string;
  thresholds?: Thresholds;
}

// The chart you can read values off, with a time axis and a readout under the
// pointer. The number and its line come first, as in every pane; the chart gets
// all the rest, and at XL the full width.
export const PlotTile: FC<PlotTileProps> = (props) => {
  const { entityId, label, icon, points: buckets = 60, hours = 24, thresholds } = props;
  const precision = props.precision === undefined ? 1 : (props.precision ?? undefined);
  const display = useEntityDisplay(entityId);
  const env = useHassEnv();
  const { cls, w } = usePaneSize();
  const [open, setOpen] = useState(false);
  const windowMs = (hours > 0 ? hours : 24) * HOUR_MS;

  // A short pane has no room for axes. There it is a sparkline, which reads its
  // own history.
  const axes = cls !== 'S';
  const reading = display.missing ? null : readingOf(display.entity, env, precision);
  const historyId = reading && axes ? entityId : '';
  const points = useHistoryPoints(historyId, buckets, windowMs);
  const summary = useHistorySummary(historyId, windowMs);
  const listed = useListsFigures();
  // An hour axis under a plot takes 18px. A pane dragged very low has only room
  // for the line itself.
  const roomForAxes = useRoomFor(WELL_MIN);

  if (display.missing || !reading) return <ValueTile entityId={entityId} label={label} icon={icon} />;
  if (!axes) {
    return <SparklineTile {...{ entityId, label, icon, precision, thresholds }} points={buckets} />;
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
  const range = stats.length === 0 ? dayRangeText(summary, reading.format) : null;
  // At M the high and low stand in the header, and the 20px of their line go to the
  // chart: that is the difference between two grid lines and three.
  const inHeader = cls === 'M' && w !== 'narrow';
  const context =
    // NumberContext talks about the last 24 hours. Another window says its own.
    windowMs === DAY_MS ? (
      <NumberContext entity={entity} reading={reading} figures={stats.length > 0} />
    ) : range ? (
      <ContextLine>{`${range} in ${spanLabel(windowMs)}`}</ContextLine>
    ) : undefined;

  return (
    <>
      <BaseTile
        entityId={entityId}
        label={friendly}
        icon={icon}
        status={evaluateThresholds(reading.value, thresholds)}
        onClick={() => setOpen(true)}
        primary={<Hero value={reading.text} shorter={reading.shorter} unit={reading.unit} />}
        meta={inHeader && range ? range : undefined}
        context={inHeader ? undefined : context}
        flex={
          !hasTrend(points) ? undefined : roomForAxes ? (
            <PlotChart {...chart} unit={reading.unit} />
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
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
};
