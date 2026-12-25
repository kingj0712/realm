import { useState, type FC, type ReactNode } from 'react';
import { BaseTile } from './BaseTile';
import { ValueTile } from './ValueTile';
import { DAY_MS, useEntityDisplay, useHassEnv, useHistoryPoints, useHistorySummary } from '../../hass';
import { EntityDetailModal } from '../EntityDetailModal';
import { joinUnitText } from '../../format/value';
import {
  Hero,
  NumberContext,
  Stats,
  TrendSlot,
  bandOf,
  dayRangeLine,
  dayStats,
  evaluateThresholds,
  hasTrend,
  minSpanFor,
  readingOf,
  useListsFigures,
  useMicroFits,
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
  precision = 1,
  points: wanted = 30,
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
  const points = useHistoryPoints(historyId, buckets, DAY_MS);
  const day = useHistorySummary(historyId);
  const strip = bandOf(thresholds) != null;
  const roomBeside = useMicroFits(
    reading?.text ?? '',
    reading?.unit,
    reading && !strip ? dayRangeLine(day, reading.format) : '',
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
    windowMs: DAY_MS,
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
            <TrendSlot {...trend} range={cls === 'M' && strip && stats.length > 0 ? day : undefined} />
          ) : undefined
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
