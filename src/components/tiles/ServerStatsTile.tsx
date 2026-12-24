import { useState, type CSSProperties, type FC, type ReactNode } from 'react';
import { BaseTile, type TileStatus } from './BaseTile';
import { HOST_LIMITS, type HostMetric } from './hostLimits';
import { HostTrend } from './HostTrend';
import { MissingTile } from './MissingTile';
import { PlotTile } from './PlotTile';
import { TileModal } from './TileModal';
import {
  DAY_MS,
  useEntityDisplay,
  useHassEnv,
  useHistoryPoints,
  useHistorySummary,
  type HistoryPoint,
  type HistorySummary,
} from '../../hass';
import { formatDelta } from '../../format/value';
import { Pane } from '../../layout/PaneContext';
import {
  Meter,
  Stats,
  TREND_MIN,
  dayStats,
  evaluateThresholds,
  hasTrend,
  readingOf,
  usePaneSize,
  usePaneValue,
  useRoomFor,
  type Reading,
  type Stat,
} from '../pane';
import { INSET_X, LEAD_MIN, numeralWidth, type Rung } from '../pane/fit';

interface ServerStatsTileProps {
  label?: string;
  icon?: ReactNode;
  cpuEntityId: string;
  memoryEntityId: string;
  diskEntityId: string;
}

const BUCKETS = 96;
const COLUMN_GAP = 16;

interface Metric {
  key: HostMetric;
  name: string;
  entityId: string;
  // null while the sensor is offline.
  reading: Reading | null;
  status: TileStatus;
  points: readonly HistoryPoint[];
  day: HistorySummary | null;
}

// `trace` = this one is drawn, so its day has to be read.
function useMetric(key: HostMetric, name: string, entityId: string, trace: boolean) {
  const display = useEntityDisplay(entityId);
  const env = useHassEnv();
  const points = useHistoryPoints(trace ? entityId : '', BUCKETS, DAY_MS);
  const day = useHistorySummary(entityId);
  const reading = display.missing ? null : readingOf(display.entity, env);
  const status = reading ? evaluateThresholds(reading.value, HOST_LIMITS[key]) : 'idle';
  const metric: Metric = { key, name, entityId, reading, status, points, day };
  return { metric, missing: display.missing };
}

// How full a computer is. Three figures that are read together, each over its
// own bar, and the day of the two that move.
export const ServerStatsTile: FC<ServerStatsTileProps> = ({
  label = 'HA server',
  icon,
  cpuEntityId,
  memoryEntityId,
  diskEntityId,
}) => {
  const { cls } = usePaneSize();
  const { locale } = useHassEnv();
  const [open, setOpen] = useState(false);
  const cpu = useMetric('cpu', 'CPU', cpuEntityId, true);
  const memory = useMetric('memory', 'RAM', memoryEntityId, true);
  const disk = useMetric('disk', 'Disk', diskEntityId, false);
  // The labels and bars are 12px taller than the line other panes have there.
  const roomForTrend = useRoomFor(TREND_MIN + 12);

  // A slot nobody filled in is left out. One whose sensor died stays, with
  // dashes: a disk that stopped reporting is worth seeing.
  const all = [cpu, memory, disk].filter((m) => m.metric.entityId);
  const metrics = all.map((m) => m.metric);
  const rung = usePaneValue<Rung>((box) => {
    const width = cls === 'W' || cls === 'L' ? LEAD_MIN : box.w - 2 * INSET_X;
    const n = Math.max(1, metrics.length);
    const column = (width - (n - 1) * (box.w < 200 ? 8 : COLUMN_GAP)) / n;
    const steps: Rung[] = cls === 'T' || cls === 'XL' ? ['regular', 'short'] : ['short'];
    const chars = Math.max(2, ...metrics.map((m) => m.reading?.text.length ?? 2));
    // The percent sign is wider than the letters the arithmetic is made for.
    return steps.find((r) => numeralWidth(chars, '%', r, 'short') + 4 <= column) ?? 'min';
  });

  // Nothing to show at all. The first slot says why.
  if (metrics.every((m) => m.reading == null)) {
    const missing = (all[0] ?? cpu).missing;
    if (missing) return <MissingTile label={label} icon={icon} state={missing} />;
  }

  const status: TileStatus = metrics.some((m) => m.status === 'warn') ? 'warn' : 'ok';
  const traces = [cpu.metric, memory.metric].map(({ name, points }) => ({ name, points }));
  const columns = { '--host-cols': metrics.length } as CSSProperties;

  const stats: Stat[] = [cpu.metric, memory.metric].flatMap((m) => {
    if (!m.reading) return [];
    const [high] = dayStats(m.day, m.reading, locale, false);
    return high ? [{ label: `${m.name} high`, value: high.value, unit: m.reading.unit }] : [];
  });
  const grown = disk.metric.reading && dayStats(disk.metric.day, disk.metric.reading, locale, true);
  // A disk moves by tenths, so a change of nothing is not worth a figure.
  const moved = grown?.find((s) => s.label === 'Change');
  if (moved && disk.metric.day && disk.metric.reading) {
    const delta = formatDelta(disk.metric.reading.value - disk.metric.day.first, 1, locale);
    if (/[1-9]/.test(delta)) stats.push({ label: 'Disk change', value: delta, unit: '%' });
  }

  return (
    <>
      <BaseTile
        entityId={metrics[0]?.entityId}
        label={label}
        icon={icon}
        status={status}
        onClick={() => setOpen(true)}
        primary={
          <span className={`host-stats hero--${rung}`} style={columns}>
            {metrics.map((m) => (
              <span key={m.key} className={`host-stats__num${m.reading ? '' : ' hero--muted'}`}>
                <span className="sr-only">{m.name} </span>
                <span className="hero__num">{m.reading?.text ?? '--'}</span>
                {m.reading && <span className="unit unit--tight">{m.reading.unit}</span>}
              </span>
            ))}
          </span>
        }
        context={
          <div className="host-stats host-stats--bars" style={columns}>
            {metrics.map((m) => (
              <div key={m.key}>
                <span className="host-stats__name" aria-hidden>
                  {m.name}
                </span>
                {m.reading && (
                  <Meter
                    as="bar"
                    label={m.name}
                    value={m.reading.value}
                    text={m.reading.text}
                    unit={m.reading.unit}
                    thresholds={HOST_LIMITS[m.key]}
                  />
                )}
              </div>
            ))}
          </div>
        }
        flex={
          roomForTrend && traces.some((t) => hasTrend(t.points)) ? (
            <HostTrend traces={traces} buckets={BUCKETS} windowMs={DAY_MS} />
          ) : undefined
        }
        attrs={stats.length > 0 ? <Stats items={stats} /> : undefined}
      />
      {open && (
        <TileModal title={label} onClose={() => setOpen(false)} size="lg">
          <div className="entity-detail">
            {metrics
              .filter((m) => m.reading)
              .map((m) => (
                <Pane key={m.key} className="entity-detail__chart" nominalHeight={240}>
                  <PlotTile entityId={m.entityId} label={m.name} points={96} timeRange="24h" />
                </Pane>
              ))}
          </div>
        </TileModal>
      )}
    </>
  );
};
