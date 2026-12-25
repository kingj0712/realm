import { useState, type FC, type ReactNode } from 'react';
import { BaseTile } from './BaseTile';
import { ValueTile } from './ValueTile';
import { DAY_MS, useEntityDisplay, useHassEnv, useHistoryPoints, useHistorySummary } from '../../hass';
import { EntityDetailModal } from '../EntityDetailModal';
import { joinUnitText } from '../../format/value';
import {
  Hero,
  NumberContext,
  SMALL_DIAL,
  Stats,
  TrendSlot,
  dayStats,
  evaluateThresholds,
  hasTrend,
  limitsOf,
  LOW_MARKS,
  minSpanFor,
  rangeOf,
  readingOf,
  useDialFits,
  useListsFigures,
  usePaneSize,
  usePaneValue,
  Ring,
  type Thresholds,
} from '../pane';
import { DIAL_MAX } from '../pane/dialGeometry';

interface DonutTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
  precision?: number;
  // Left out, the marks of something that runs out. Null is none at all: a humidity.
  warnBelow?: number | null;
  alarmBelow?: number | null;
}

const BUCKETS = 96;
// Room for a two digit limit on each side of the ring.
const LABEL_LANE = 20;

// One part of a whole: a battery, a filter, a disk. The gauge's twin (the same
// sizes, the same stroke, the same places for its trend and figures), but a
// closed ring, because a percentage has no scale to print.
export const DonutTile: FC<DonutTileProps> = ({
  entityId,
  label,
  icon,
  precision,
  warnBelow = LOW_MARKS.warn,
  alarmBelow = LOW_MARKS.alarm,
}) => {
  const display = useEntityDisplay(entityId);
  const env = useHassEnv();
  const { cls } = usePaneSize();
  const [open, setOpen] = useState(false);
  const reading = display.missing ? null : readingOf(display.entity, env, precision);
  const historyId = reading ? entityId : '';
  const points = useHistoryPoints(historyId, BUCKETS, DAY_MS);
  const day = useHistorySummary(historyId);
  // The small ring takes half the width of a trend, so it fits beside its number
  // in panes that are too narrow for one, down to the phone's.
  const roomBeside = useDialFits(reading?.text ?? '', reading?.unit);
  const listed = useListsFigures();
  // As the gauge: 168px in a tall pane too, the rest is for the trend.
  const size = usePaneValue((box) => {
    const body = Math.floor(box.h) - 48;
    const height = cls === 'T' ? 168 : cls === 'XL' ? Math.min(168, body - 96) : body;
    return Math.floor(Math.min(DIAL_MAX, box.w - 24, height) / 2) * 2;
  });
  const labels = usePaneValue((box) => box.w - 24 - size >= 2 * LABEL_LANE);

  // No device, no reading, or a word. A battery that says "charging" is not at
  // 0%, and it is not an alarm.
  if (display.missing || !reading) return <ValueTile entityId={entityId} label={label} icon={icon} />;
  const entity = display.entity;
  const friendly = label ?? (entity.attributes.friendly_name as string | undefined) ?? entityId;

  // At or under, not under: a battery that reads exactly 25 is low.
  const thresholds: Thresholds = {
    warn: { lt: warnBelow ?? undefined },
    alarm: { lt: alarmBelow ?? undefined },
    inclusive: true,
  };
  const status = evaluateThresholds(reading.value, thresholds);
  const ring = { value: reading.value, status, limits: limitsOf(thresholds), format: reading.formatLimit };
  const figures = cls === 'XL' || (cls === 'W' && listed);
  const stats = figures ? dayStats(day, reading, env.locale, cls === 'XL') : [];
  const drawn = cls !== 'M' && cls !== 'S' && hasTrend(points);
  const printed = drawn && stats.length === 0 ? rangeOf(day, reading) : null;
  // The limits are on the ring, so the line is about the day. Where the trend has its
  // high and low, that is the change.
  const line = (
    <NumberContext entity={entity} reading={reading} figures={stats.length > 0 || printed != null} />
  );

  return (
    <>
      <BaseTile
        entityId={entityId}
        label={friendly}
        icon={icon}
        status={status}
        onClick={() => setOpen(true)}
        visual={
          <Ring
            {...ring}
            size={size}
            labels={labels}
            text={reading.text}
            shorter={reading.shorter}
            unit={reading.unit}
            // XL lists the change under the ring.
            line={cls === 'XL' && stats.length > 0 ? undefined : line}
          />
        }
        primary={<Hero value={reading.text} shorter={reading.shorter} unit={reading.unit} />}
        context={line}
        micro={roomBeside ? <Ring {...ring} size={SMALL_DIAL} /> : undefined}
        microPx={SMALL_DIAL}
        flex={
          drawn ? (
            <TrendSlot
              points={points}
              buckets={BUCKETS}
              windowMs={DAY_MS}
              format={reading.format}
              formatLimit={reading.formatLimit}
              thresholds={thresholds}
              minSpan={minSpanFor(reading.unit, reading.value)}
              range={printed}
            />
          ) : undefined
        }
        attrs={stats.length > 0 ? <Stats items={stats} as={cls === 'XL' ? 'rows' : 'cells'} /> : undefined}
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
