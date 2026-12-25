import { useState, type FC, type ReactNode } from 'react';
import { BaseTile } from './BaseTile';
import { MissingTile } from './MissingTile';
import { DAY_MS, useEntityDisplay, useHassEnv, useHistoryPoints, useHistorySummary } from '../../hass';
import { stateText } from '../../format/stateText';
import { joinUnitText } from '../../format/value';
import { EntityDetailModal } from '../EntityDetailModal';
import {
  ContextLine,
  Dial,
  Hero,
  NumberContext,
  SMALL_DIAL,
  StateWord,
  Stats,
  TrendSlot,
  bandOf,
  dayRangeLine,
  dayRangeText,
  dayStats,
  dialSizeFor,
  evaluateThresholds,
  hasTrend,
  limitsOf,
  minSpanFor,
  rangeOf,
  readingOf,
  useDialFits,
  useListsFigures,
  usePaneSize,
  usePaneValue,
  type Band,
  type Thresholds,
} from '../pane';

interface GaugeTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
  precision?: number;
  // Range mapped onto the 270° arc.
  min?: number;
  max?: number;
  thresholds?: Thresholds;
}

const BUCKETS = 96;

function bandText({ lo, hi }: Band, format: (v: number) => string): string {
  if (lo != null && hi != null) return `Normal ${format(lo)} to ${format(hi)}`;
  if (hi != null) return `Normal under ${format(hi)}`;
  return lo != null ? `Normal over ${format(lo)}` : '';
}

// From regular height up the dial is the pane: its center number is the hero
// and its limits are the context. A short pane has no room for a dial with a
// number in it, so there it is a normal hero with a small arc to its right.
export const GaugeTile: FC<GaugeTileProps> = ({
  entityId,
  label,
  icon,
  precision,
  min = 0,
  max = 100,
  thresholds,
}) => {
  const display = useEntityDisplay(entityId);
  const env = useHassEnv();
  const { cls } = usePaneSize();
  const [open, setOpen] = useState(false);
  const reading = display.missing ? null : readingOf(display.entity, env, precision);
  const historyId = reading ? entityId : '';
  const points = useHistoryPoints(historyId, BUCKETS, DAY_MS);
  const day = useHistorySummary(historyId);
  const band = bandOf(thresholds);
  const line = !reading ? '' : band ? bandText(band, reading.formatLimit) : dayRangeLine(day, reading);
  const roomBeside = useDialFits(reading?.text ?? '', reading?.unit, line);
  const listed = useListsFigures();
  // In a tall pane something goes under the dial, so there it gets the 168px it
  // has in a regular one: a trend at T, the four figures (96 with their gap) at
  // XL.
  const size = usePaneValue((box) => {
    const body = Math.floor(box.h) - 48;
    const height = cls === 'T' ? 168 : cls === 'XL' ? Math.min(168, body - 96) : body;
    return dialSizeFor(Math.min(box.w - 24, 200), height);
  });

  const friendly = label ?? (display.entity?.attributes.friendly_name as string | undefined) ?? entityId;
  if (display.missing) return <MissingTile label={friendly} icon={icon} state={display.missing} />;
  const entity = display.entity;
  const word = reading ? '' : stateText(entity).text;
  const modal = open && (
    <EntityDetailModal
      entityId={entityId}
      title={friendly}
      pill={reading ? joinUnitText(reading.text, reading.unit) : word}
      onClose={() => setOpen(false)}
    />
  );
  const frame = { entityId, label: friendly, icon, onClick: () => setOpen(true) };
  if (!reading) {
    return (
      <>
        <BaseTile {...frame} primary={<StateWord text={word} />} />
        {modal}
      </>
    );
  }

  const status = evaluateThresholds(reading.value, thresholds);
  const { format } = reading;
  const dial = {
    value: reading.value,
    min,
    max,
    status,
    limits: limitsOf(thresholds),
    format: reading.formatLimit,
  };
  const trend = {
    points,
    buckets: BUCKETS,
    windowMs: DAY_MS,
    format,
    formatLimit: reading.formatLimit,
    thresholds,
    minSpan: minSpanFor(reading.unit, reading.value),
  };
  // Listed under the dial of an XL pane and beside the chart of a 12 column strip.
  // The strip's line under the hero is the change already, unless it is a band.
  const figures = cls === 'XL' || (cls === 'W' && listed);
  const stats = figures ? dayStats(day, reading, env.locale, cls === 'XL' || band != null) : [];

  return (
    <>
      <BaseTile
        {...frame}
        status={status}
        visual={
          <Dial
            {...dial}
            size={size}
            text={reading.text}
            shorter={reading.shorter}
            unit={reading.unit}
            foot={stats.length > 0 ? null : dayRangeText(day, reading)}
          />
        }
        primary={<Hero value={reading.text} shorter={reading.shorter} unit={reading.unit} />}
        context={
          band && cls === 'S' ? (
            <ContextLine>{line}</ContextLine>
          ) : (
            <NumberContext
              entity={entity}
              reading={reading}
              thresholds={thresholds}
              min={min}
              max={max}
              figures={stats.length > 0}
            />
          )
        }
        micro={roomBeside ? <Dial {...dial} size={SMALL_DIAL} /> : undefined}
        microPx={SMALL_DIAL}
        flex={
          cls !== 'M' && hasTrend(points) ? (
            // The dial has the high and the low under it. A strip has not.
            <TrendSlot
              {...trend}
              range={cls === 'W' && band && !listed ? rangeOf(day, reading) : undefined}
            />
          ) : undefined
        }
        attrs={stats.length > 0 ? <Stats items={stats} as={cls === 'XL' ? 'rows' : 'cells'} /> : undefined}
      />
      {modal}
    </>
  );
};
