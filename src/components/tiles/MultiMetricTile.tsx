import { useState, type CSSProperties, type FC, type ReactNode } from 'react';
import { BaseTile, type TileStatus } from './BaseTile';
import { MissingTile } from './MissingTile';
import { TileModal } from './TileModal';
import { TrendCell } from './TableCells';
import {
  CELL_GAP,
  COLUMN_GAP,
  NAME_GAP,
  figurePx,
  fitNumbers,
  metricWidths,
  planMetrics,
  numberSteps,
  readMetricPlan,
  type Metric,
  type Widths,
} from './metrics';
import { getEntityDisplayState, useEntities, useHass, useHassEnv, useHistorySummary } from '../../hass';
import { describeMissing } from '../../format/missing';
import { stateText } from '../../format/stateText';
import {
  ListSlot,
  StatusGlyph,
  dayRangeLine,
  dayRangeText,
  evaluateThresholds,
  readingOf,
  usePaneValue,
  type Thresholds,
} from '../pane';
import { Digits } from '../pane/Digits';
import { INSET_X, capsWidth, lineWidth } from '../pane/fit';

interface MetricSpec {
  entityId: string;
  label: string;
  precision?: number;
  // Override entity's unit_of_measurement.
  unit?: string;
  // Marks this one when it is past a limit, and the pane with it.
  thresholds?: Thresholds;
}

interface MultiMetricTileProps {
  label: string;
  icon?: ReactNode;
  pill?: string;
  // Overrides what the limits of the metrics say about the pane.
  status?: TileStatus;
  metrics: MetricSpec[];
  // At most this many beside each other. Left out, as many as there is width for.
  columns?: number;
}

const NONE: MetricSpec[] = [];
// Px a trend needs to be one, and a label with a high and a low under it.
const TREND_MIN_PX = 72;
const RANGE_ROOM = 96;

function useMetrics(specs: readonly MetricSpec[]): Metric[] {
  const store = useHass();
  const env = useHassEnv();
  const entities = useEntities(specs.map((m) => m.entityId));
  return specs.map(({ entityId, label, precision, unit, thresholds }, i): Metric => {
    const entity = entities[i];
    const { missing } = getEntityDisplayState(entityId, entity, store, env.locale);
    const base = { id: `${i}|${entityId}`, entityId, label, thresholds, reading: null, unit: '' };
    if (missing || !entity) {
      return { ...base, word: missing?.pill ?? 'No device', unknown: true, status: 'idle' };
    }
    const reading = readingOf(entity, env, precision);
    return {
      ...base,
      reading,
      unit: unit ?? reading?.unit ?? '',
      word: stateText(entity, {
        formatEntityState: env.formatEntityState,
        language: env.locale?.language,
      }).text,
      unknown: false,
      status: reading ? evaluateThresholds(reading.value, thresholds) : 'idle',
    };
  });
}

const isPast = (m: Metric): m is Metric & { status: 'warn' | 'alarm' } =>
  m.status === 'warn' || m.status === 'alarm';

// The number on the right edge of its column and the unit on the left edge of the next
// one, so 162.4 °F and 14.2 PSI line up by their points.
const Value: FC<{ metric: Metric }> = ({ metric }) => (
  <span className="metric__value">
    {isPast(metric) && <StatusGlyph kind={metric.status} size={14} />}
    {metric.reading ? (
      <>
        <span className="metric__num">
          <Digits>{metric.reading.text}</Digits>
        </span>
        {metric.unit && (
          <span className={metric.unit === '%' ? 'unit unit--tight' : 'unit'}>{metric.unit}</span>
        )}
      </>
    ) : (
      <span className={`metric__word${metric.unknown ? ' is-unknown' : ''}`}>{metric.word}</span>
    )}
  </span>
);

// "H 178 L 149": the last day. Nothing when too little of it is known.
const Range: FC<{ metric: Metric; room: number; long?: boolean }> = ({ metric, room, long = false }) => {
  const day = useHistorySummary(metric.entityId);
  const text = metric.reading && (long ? dayRangeLine : dayRangeText)(day, metric.reading.format);
  return text && lineWidth(text) <= room ? <span className="metric__range">{text}</span> : null;
};

const Trend: FC<{ metric: Metric }> = ({ metric }) => (
  <span className="metric__trend">
    {metric.reading && (
      <TrendCell entityId={metric.entityId} reading={metric.reading} thresholds={metric.thresholds} />
    )}
  </span>
);

interface RowProps {
  metric: Metric;
  trend: boolean;
  // Px for the high and the low under the label. 0 = not here.
  range: number;
}

const MetricRow: FC<RowProps> = ({ metric, trend, range }) => (
  <div className={`metric${trend ? ' has-trend' : ''}`}>
    <span className="metric__names">
      <span className="metric__label">{metric.label}</span>
      {range > 0 && <Range metric={metric} room={range} />}
    </span>
    {trend && <Trend metric={metric} />}
    <Value metric={metric} />
  </div>
);

const vars = (widths: Widths, px: number): CSSProperties =>
  ({
    '--metric-label': `${widths.label}px`,
    '--metric-num': `${widths.number}px`,
    '--metric-unit': `${widths.unit}px`,
    '--metric-size': `calc(${px}px * var(--canvas-scale))`,
  }) as CSSProperties;

// A few readings that are read together: supply, return, their difference. A small
// table, numbers under each other; beside each other in a short wide pane.
export const MultiMetricTile: FC<MultiMetricTileProps> = ({
  label,
  icon,
  pill,
  status,
  metrics: specs = NONE,
  columns,
}) => {
  const [open, setOpen] = useState(false);
  const read = useMetrics(specs);
  const max = columns && columns > 0 ? columns : undefined;
  const { look, rowPx, across } = readMetricPlan(usePaneValue((box) => planMetrics(box, specs.length, max)));
  // Px one of them has, whichever way they are laid out.
  const share = usePaneValue((box) =>
    Math.floor((box.w - 2 * INSET_X - (across - 1) * (look === 'rows' ? COLUMN_GAP : CELL_GAP)) / across),
  );
  const names = Math.max(0, ...read.map((m) => capsWidth(m.label)));
  const { px, texts } = fitNumbers(
    read,
    numberSteps(look, rowPx),
    look === 'rows' ? share - names - NAME_GAP : share,
  );
  const metrics = read.map((m, i) => (m.reading ? { ...m, reading: { ...m.reading, text: texts[i] } } : m));
  // The high and low go under the label, where the row is high and wide enough.
  const range =
    look !== 'rows' || (rowPx >= 40 && RANGE_ROOM <= share - figurePx(metricWidths(metrics, px, false)));
  const widths = metricWidths(metrics, px, range);
  // Then a trend takes what is left between the two.
  const trend =
    look === 'rows'
      ? rowPx >= 32 && share - widths.label - figurePx(widths) - 32 >= TREND_MIN_PX
      : look === 'cells' && share - Math.max(widths.label, figurePx(widths)) - 16 >= TREND_MIN_PX;

  const underLabel = !range ? 0 : trend ? widths.label : share - figurePx(widths) - NAME_GAP;

  if (specs.length === 0) {
    return (
      <MissingTile
        label={label}
        icon={icon}
        state={describeMissing('empty-collection', {
          line: 'Nothing to measure yet',
          action: 'Add a metric',
        })}
        ghost="rows"
      />
    );
  }

  const worst = metrics.find((m) => m.status === 'alarm') ?? metrics.find(isPast);
  const windowWidths = metricWidths(read, 20, true);

  return (
    <>
      <BaseTile
        entityId={worst?.entityId}
        label={label}
        status={status ?? worst?.status ?? 'idle'}
        icon={icon}
        word={pill}
        // What the lines and the highs and lows are of.
        meta={look === 'rows' && (trend || range) ? '24 h' : undefined}
        onClick={() => setOpen(true)}
        primary={null}
        flex={
          look !== 'rows' ? (
            <div
              className={`metrics metrics--${look}`}
              style={{ ...vars(widths, px), '--metric-across': across } as CSSProperties}
            >
              {metrics.map((m) => (
                <div key={m.id} className={`metric-cell${trend ? ' has-trend' : ''}`}>
                  <span className="metric__label">{m.label}</span>
                  <Value metric={m} />
                  {look !== 'stats' && <Range metric={m} room={share} long={look === 'blocks'} />}
                  {(trend || look === 'blocks') && <Trend metric={m} />}
                </div>
              ))}
            </div>
          ) : (
            <div className="metrics" style={vars(widths, px)}>
              <ListSlot
                rows={metrics}
                rowPx={rowPx}
                first={isPast}
                columnPx={across > 1 ? share : undefined}
                render={(m) => <MetricRow key={m.id} metric={m} trend={trend} range={underLabel} />}
              />
            </div>
          )
        }
      />
      {open && (
        <TileModal title={label} pill={pill} onClose={() => setOpen(false)} size="lg">
          <div className="metrics metrics--window" style={vars(windowWidths, 20)}>
            {read.map((m) => (
              <MetricRow key={m.id} metric={m} trend range={Infinity} />
            ))}
          </div>
        </TileModal>
      )}
    </>
  );
};
