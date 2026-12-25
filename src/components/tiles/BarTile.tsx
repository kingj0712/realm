import { useState, type FC, type ReactNode } from 'react';
import { BaseTile, type TileStatus } from './BaseTile';
import { ValueTile } from './ValueTile';
import { DAY_MS, useEntityDisplay, useHassEnv, useHistoryPoints, useHistorySummary } from '../../hass';
import { EntityDetailModal } from '../EntityDetailModal';
import { joinUnitText } from '../../format/value';
import {
  Hero,
  Stats,
  TrendSlot,
  bandOf,
  dayStats,
  evaluateThresholds,
  hasTrend,
  limitsOf,
  minSpanFor,
  rangeOf,
  readingOf,
  useListsFigures,
  usePaneSize,
  usePaneValue,
  type Thresholds,
} from '../pane';
import { fractionOf } from '../pane/dialGeometry';
import { LEAD_MIN, lineWidth, stripIsLabeled } from '../pane/fit';
import { paneSizeFor } from '../../layout/paneSize';

interface BarTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
  precision?: number;
  // Range over which the bar fills (e.g., 0-100 for %, 0-20 for inches).
  min?: number;
  max?: number;
  thresholds?: Thresholds;
}

const BUCKETS = 96;
// Px between two numbers under the bar.
const LABEL_AIR = 4;

// How far along its scale a level stands. The number says how much, the strip
// under it how full; from regular height up the day goes under both.
export const BarTile: FC<BarTileProps> = ({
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
  const listed = useListsFigures();
  const [open, setOpen] = useState(false);
  const reading = display.missing ? null : readingOf(display.entity, env, precision);
  const historyId = reading ? entityId : '';
  const points = useHistoryPoints(historyId, BUCKETS, DAY_MS);
  const day = useHistorySummary(historyId);

  // No device, no reading, or a word: the Value pane says all of those.
  if (display.missing || !reading) return <ValueTile entityId={entityId} label={label} icon={icon} />;
  const entity = display.entity;
  const friendly = label ?? (entity.attributes.friendly_name as string | undefined) ?? entityId;
  const status = evaluateThresholds(reading.value, thresholds);
  const stats = dayStats(day, reading, env.locale, cls === 'XL' || cls === 'W');

  return (
    <>
      <BaseTile
        entityId={entityId}
        label={friendly}
        icon={icon}
        status={status}
        onClick={() => setOpen(true)}
        primary={<Hero value={reading.text} shorter={reading.shorter} unit={reading.unit} />}
        context={
          <LevelStrip
            value={reading.value}
            min={min}
            max={max}
            status={status}
            thresholds={thresholds}
            format={reading.formatLimit}
          />
        }
        flex={
          hasTrend(points) ? (
            <TrendSlot
              points={points}
              buckets={BUCKETS}
              windowMs={DAY_MS}
              format={reading.format}
              formatLimit={reading.formatLimit}
              thresholds={thresholds}
              minSpan={minSpanFor(reading.unit, reading.value)}
              range={listed ? undefined : rangeOf(day, reading)}
            />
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

interface LevelStripProps {
  value: number;
  min: number;
  max: number;
  status: TileStatus;
  thresholds?: Thresholds;
  format: (value: number) => string;
}

// The bar itself: filled from the low end of its scale to the reading, with the
// limits as ticks across it and the numbers under it.
// Notes to self: not the RangeStrip. That one answers "is this normal" and draws
// nothing without limits; this one answers "how full", so the fill is the mark
// and the scale is always there.
const LevelStrip: FC<LevelStripProps> = ({ value, min, max, status, thresholds, format }) => {
  const { h } = usePaneSize();
  // A short pane has 28px left under its hero, which is the bar and its numbers.
  const labeled = usePaneValue(stripIsLabeled) || h === 'short';
  const at = (v: number) => Math.round(fractionOf(v, min, max) * 1000) / 10;
  const limits = limitsOf(thresholds).filter((l) => l.value > min && l.value < max);
  const band = bandOf(thresholds);
  const edges = limits.filter((l) => l.value === band?.lo || l.value === band?.hi);
  // The ends first, they are the scale. Then the limit it is past, which is why the pane
  // is red, the edges of what is normal, and the rest. One that would touch a number already placed is left out. Counted in px:
  // as a share of the scale the alarm at 10 went without its number on a bar of 656px.
  const passed = limits.filter((l) => l.status === status);
  const px = usePaneValue((box) => {
    const { cls } = paneSizeFor(box.w, box.h);
    return cls === 'W' || cls === 'L' ? LEAD_MIN : Math.floor(box.w) - 24;
  });
  const labels: Array<{ at: number; value: number; from: number; to: number }> = [];
  for (const v of [min, max, ...[...passed, ...edges, ...limits].map((l) => l.value)]) {
    const wide = lineWidth(format(v));
    const middle = Math.min(px - wide / 2, Math.max(wide / 2, (at(v) / 100) * px));
    const [from, to] = [middle - wide / 2, middle + wide / 2];
    if (labels.every((l) => from - l.to >= LABEL_AIR || l.from - to >= LABEL_AIR))
      labels.push({ at: at(v), value: v, from, to });
  }
  return (
    <div className="level-strip" role="img" aria-label={`${format(min)} to ${format(max)}`}>
      <div className="level-strip__lane">
        <div className="level-strip__track">
          <span
            className={`level-strip__fill level-strip__fill--${status}`}
            style={{ width: `${at(value)}%` }}
          />
        </div>
        {limits.map((l) => (
          <span
            key={`${l.status}${l.side}`}
            className="level-strip__limit"
            style={{ left: `${at(l.value)}%` }}
          />
        ))}
      </div>
      {labeled && (
        <div className="level-strip__labels" aria-hidden>
          {labels.map((l) => (
            <span
              key={l.value}
              className={l.at === 0 ? 'is-start' : l.at === 100 ? 'is-end' : undefined}
              style={l.at === 0 || l.at === 100 ? undefined : { left: `${l.at}%` }}
            >
              {format(l.value)}
            </span>
          ))}
        </div>
      )}
    </div>
  );
};
