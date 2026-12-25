import type { SensorPlot } from '../SensorPlots';
import type { ReactNode } from 'react';
import { mdiArrowDown, mdiArrowUp } from '@mdi/js';
import {
  DAY_MS,
  useEntity,
  useHassEnv,
  useHistoryPoints,
  useHistorySummary,
  type HistoryPoint,
} from '../../hass';
import { rateFactor } from '../../format/rate';
import { formatNumber, parseNumber, resolveDecimals } from '../../format/value';
import type { HassEntity } from '../../types';
import {
  HeroParts,
  MirrorTrend,
  TREND_MIN,
  TrendSlot,
  WELL_MIN,
  attrText,
  dayStats,
  hasTrend,
  usePaneSize,
  useRoomFor,
  type Stat,
} from '../pane';

// Down and up, the way every connection pane shows them (Network, Speedtest,
// Starlink, UDM): two numbers with one unit and one number of decimals, and the
// two traces mirrored about zero.

interface ThroughputInput {
  // Whose numbers these are, for the one decision about their decimals.
  entityId: string;
  // The connection itself. Null while there is nothing to read.
  connection: HassEntity | null;
  // Its attributes with the two rates, in Mbps. Used for whatever has no sensor.
  attributes: { down: string; up: string };
  // Sensors for the two. An attribute has no history in Home Assistant, so there
  // is a trend only with these.
  downloadEntityId?: string;
  uploadEntityId?: string;
  // The stretch the trend and the figures cover.
  windowMs?: number;
  // Rows of controls under the trend.
  rows?: number;
  // Px the pane has for it on top of the usual: it prints no line under its hero.
  extra?: number;
}

interface Rate {
  value: number;
  unit: string;
}

const BUCKETS = 96;

// A figure from its own sensor, in the unit that sensor reports, or from an
// attribute of the connection, whose name says the unit.
function rateOf(sensor: HassEntity | null, connection: HassEntity | null, attribute: string): Rate | null {
  const own = sensor && parseNumber(sensor.state);
  if (own != null) return { value: own, unit: attrText(sensor!, 'unit_of_measurement') ?? '' };
  const value = parseNumber(connection?.attributes[attribute]);
  return value == null ? null : { value, unit: 'Mbps' };
}

export interface Throughput {
  // Is there a number at all?
  known: boolean;
  // Is there a history of either?
  recorded: boolean;
  // The two numbers, for the `primary` slot. Muted when they are old.
  hero: (muted?: boolean) => ReactNode;
  // What the hero prints, for the arithmetic of what fits beside it.
  printed: string;
  unit: string;
  // A phone half pane has room for the two numbers or for their unit, not both.
  // Then it goes first in the line under them.
  unitBelow: boolean;
  // The mirrored traces, where there is room for both.
  trend?: ReactNode;
  // The download alone as a bare line, where there is not (a regular pane with a
  // row of controls).
  line?: ReactNode;
  // The average and the low of the download. The peak is on the trend.
  stats: Stat[];
}

export function useThroughput({
  entityId,
  connection,
  attributes,
  downloadEntityId = '',
  uploadEntityId = '',
  windowMs = DAY_MS,
  rows = 0,
  extra = 0,
}: ThroughputInput): Throughput {
  const { locale } = useHassEnv();
  const { w } = usePaneSize();
  const downEntity = useEntity(downloadEntityId);
  const upEntity = useEntity(uploadEntityId);
  const downPoints = useHistoryPoints(downloadEntityId, BUCKETS, windowMs);
  const upPoints = useHistoryPoints(uploadEntityId, BUCKETS, windowMs);
  const downSpan = useHistorySummary(downloadEntityId, windowMs);
  const upSpan = useHistorySummary(uploadEntityId, windowMs);
  const roomForMirror = useRoomFor(WELL_MIN, rows);
  const roomForLine = useRoomFor(TREND_MIN, rows);

  const down = rateOf(downEntity, connection, attributes.down);
  const up = rateOf(upEntity, connection, attributes.up);
  // Both are printed in the download's unit. Null when one of the two units is
  // not a rate we know: then each number carries its own.
  const unit = down?.unit ?? up?.unit ?? '';
  const upFactor = up ? rateFactor(up.unit, unit) : 1;
  const oneUnit = upFactor != null;
  const upScaled: readonly HistoryPoint[] =
    upFactor == null || upFactor === 1 ? upPoints : upPoints.map((p) => ({ t: p.t, v: p.v * upFactor }));

  // One decision for both, or it reads "940" beside "38.0".
  const decimals = resolveDecimals({ key: `${entityId}|rate`, unit, reference: down?.value ?? up?.value });
  const format = (v: number) => formatNumber(v, decimals, locale);
  const recorded = hasTrend(downPoints) || hasTrend(upPoints);
  const unitBelow = w === 'narrow' && oneUnit && unit !== '';
  const part = (icon: string, name: string, r: Rate | null, factor: number) => ({
    icon,
    name,
    value: r ? format(r.value * factor) : '--',
    unit: oneUnit ? undefined : r?.unit,
  });
  const parts = [part(mdiArrowDown, 'Download', down, 1), part(mdiArrowUp, 'Upload', up, upFactor ?? 1)];

  const [, low, average] = down
    ? dayStats(downSpan, { value: down.value, decimals, format }, locale, false)
    : [];
  const stats: Stat[] = [];
  if (average) stats.push({ ...average, label: 'Avg down', unit });
  if (low) stats.push({ ...low, label: 'Low down', unit });

  return {
    known: down != null || up != null,
    recorded,
    hero: (muted = false) => (
      <HeroParts unit={oneUnit && !unitBelow ? unit : ''} parts={parts} muted={muted} />
    ),
    printed: parts.map((p) => p.value).join(''),
    unit,
    unitBelow,
    trend:
      recorded && oneUnit && roomForMirror ? (
        <MirrorTrend
          up={downPoints}
          down={upScaled}
          peaks={{ up: downSpan?.hi ?? null, down: upSpan ? upSpan.hi * upFactor : null }}
          buckets={BUCKETS}
          windowMs={windowMs}
          format={format}
          unit={unit}
        />
      ) : undefined,
    line:
      hasTrend(downPoints) && !roomForMirror && roomForLine ? (
        // Not from zero, so it says its low and its high. Beside the 24 h of the next
        // pane a week on a trimmed axis read as a day with a bad line in it.
        <TrendSlot
          points={downPoints}
          buckets={BUCKETS}
          windowMs={windowMs}
          format={format}
          minSpan={(down?.value ?? 0) * 0.2}
          range={downSpan}
          extra={extra}
        />
      ) : undefined,
    stats,
  };
}

// "ping 14 ms", from its own sensor or the connection's attribute. Null when
// nobody measured it.
export function pingText(
  entityId: string,
  sensor: HassEntity | null,
  attribute: unknown,
  locale: ReturnType<typeof useHassEnv>['locale'],
): string | null {
  const unit = (sensor && attrText(sensor, 'unit_of_measurement')) ?? 'ms';
  const ping = parseNumber(sensor?.state) ?? parseNumber(attribute);
  if (ping == null) return null;
  const decimals = resolveDecimals({ key: `${entityId}|ping`, unit, reference: ping });
  return `ping ${formatNumber(ping, decimals, locale)} ${unit}`;
}

// The parts there are, as one sentence. The unit keeps its own case, whatever
// comes first.
export function factLine(unit: string, facts: ReadonlyArray<string | null | undefined | false>): string {
  const line = facts.filter((s) => s).join(', ');
  return unit ? [unit, line].filter((s) => s).join(', ') : line.charAt(0).toUpperCase() + line.slice(1);
}

// The sensors of a connection, as many as it has, for the detail window.
export const speedPlots = (down?: string, up?: string, ping?: string): SensorPlot[] =>
  [
    { entityId: down, label: 'Download' },
    { entityId: up, label: 'Upload' },
    { entityId: ping, label: 'Ping' },
  ].flatMap(({ entityId, label }) => (entityId ? [{ entityId, label }] : []));
