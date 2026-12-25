import { useState, type FC, type ReactNode } from 'react';
import { BaseTile } from './BaseTile';
import { ValueTile } from './ValueTile';
import {
  DAY_MS,
  useEntityDisplay,
  useHassEnv,
  useHistoryPhase,
  useHistoryPoints,
  useHistorySummary,
} from '../../hass';
import { EntityDetailModal } from '../EntityDetailModal';
import { notAvailable } from '../../format/missing';
import { joinUnitText } from '../../format/value';
import { drawnSpan } from '../pane/trend';
import {
  ContextLine,
  Hero,
  NumberContext,
  Stats,
  TrendSlot,
  bandOf,
  dayRangeText,
  dayStats,
  evaluateThresholds,
  hasTrend,
  minSpanFor,
  rangeOf,
  readingOf,
  useListsFigures,
  useMicroFits,
  useMinute,
  usePaneSize,
  type Thresholds,
} from '../pane';

interface SparklineTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
  precision?: number;
  // How many points the line is drawn with: the day cut into that many averages.
  // A wide pane draws at least one per 15 minutes.
  points?: number;
  // How far back it goes: a Plot pane of a month that is made small is still a month.
  windowMs?: number;
  thresholds?: Thresholds;
}

const WIDE_POINTS = 96; // one per 15 minutes, as every other trend

// A number and its trend, where the trend is the point of the pane. From regular
// height up that is the layout of a Value pane. In a short one the line gets all
// the width the number leaves, not a 132px corner, and where there is no room
// beside the number (a phone half pane) it goes under it, in place of the words.
export const SparklineTile: FC<SparklineTileProps> = ({
  entityId,
  label,
  icon,
  precision,
  points: wanted = 30,
  windowMs = DAY_MS,
  thresholds,
}) => {
  const display = useEntityDisplay(entityId);
  const env = useHassEnv();
  const { cls, w } = usePaneSize();
  // 30 points across half a screen is a line of straight 48 minute strokes.
  const buckets = w === 'wide' ? Math.max(wanted, WIDE_POINTS) : wanted;
  const [open, setOpen] = useState(false);

  const reading = display.missing ? null : readingOf(display.entity, env, precision);
  const historyId = reading ? entityId : '';
  const points = useHistoryPoints(historyId, buckets, windowMs);
  const day = useHistorySummary(historyId, windowMs);
  const phase = useHistoryPhase(historyId, windowMs);
  const now = useMinute();
  const strip = bandOf(thresholds) != null;
  const range = reading && dayRangeText(day, reading);
  const span = drawnSpan(points, now, windowMs, buckets);
  const roomBeside = useMicroFits(
    reading?.text ?? '',
    reading?.unit,
    range && !strip ? `${range} in ${span}` : '',
  );
  const listed = useListsFigures();

  // No device, no reading, or a word: the Value pane says all of those.
  if (display.missing || !reading) return <ValueTile entityId={entityId} label={label} icon={icon} />;
  const entity = display.entity;
  const friendly = label ?? (entity.attributes.friendly_name as string | undefined) ?? entityId;

  const drawn = hasTrend(points);
  const trend = {
    points,
    buckets,
    windowMs,
    format: reading.format,
    formatLimit: reading.formatLimit,
    thresholds,
    minSpan: minSpanFor(reading.unit, reading.value),
  };
  const stats = dayStats(day, reading, env.locale, strip && (cls === 'XL' || cls === 'W'));
  const under = cls === 'S' && drawn && !roomBeside;

  return (
    <>
      <BaseTile
        entityId={entityId}
        label={friendly}
        icon={icon}
        status={evaluateThresholds(reading.value, thresholds)}
        onClick={() => setOpen(true)}
        primary={<Hero value={reading.text} shorter={reading.shorter} unit={reading.unit} />}
        context={
          under ? (
            <div className="spark-under">
              <TrendSlot {...trend} micro />
            </div>
          ) : phase === 'error' ? (
            <ContextLine>{notAvailable('History')}</ContextLine>
          ) : windowMs !== DAY_MS && !strip ? (
            // NumberContext talks about the last 24 hours. Another window says its own.
            range && !(listed && stats.length > 0) && <ContextLine>{`${range} in ${span}`}</ContextLine>
          ) : (
            <NumberContext
              entity={entity}
              reading={reading}
              thresholds={thresholds}
              figures={listed && stats.length > 0}
            />
          )
        }
        micro={
          roomBeside && drawn ? (
            <div className="spark-beside">
              <TrendSlot {...trend} micro />
            </div>
          ) : undefined
        }
        flex={
          drawn ? (
            <TrendSlot {...trend} range={strip && !listed ? rangeOf(day, reading) : undefined} />
          ) : undefined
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
