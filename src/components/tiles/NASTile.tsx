import { useState, type FC, type ReactNode } from 'react';
import { BaseTile } from './BaseTile';
import { HOST_LIMITS } from './hostLimits';
import { RingSide, useRingRoom } from './ringSide';
import { ValueTile } from './ValueTile';
import {
  DAY_MS,
  useEntityDisplay,
  useHassEnv,
  useHistoryPhase,
  useHistoryPoints,
  useHistorySummary,
} from '../../hass';
import { notAvailable } from '../../format/missing';
import { formatNumber, parseNumber } from '../../format/value';
import { EntityDetailModal } from '../EntityDetailModal';
import {
  ContextLine,
  Hero,
  SMALL_DIAL,
  Stats,
  TrendSlot,
  amountStat,
  daysLeftText,
  evaluateThresholds,
  hasTrend,
  limitsOf,
  projectDepletion,
  rangeOf,
  readingOf,
  usePaneSize,
  type Stat,
  Ring,
} from '../pane';

interface NASTileProps {
  // How full it is, in percent. total_tb, used_tb, read_mbps, write_mbps and
  // connected_users are read from its attributes, each only if it is there.
  entityId: string;
  label?: string;
  icon?: ReactNode;
}

// A disk fills over months. Four samples a day, as the tanks have.
const WINDOW_MS = 30 * DAY_MS;
const BUCKETS = 120;
export const NASTile: FC<NASTileProps> = ({ entityId, label, icon }) => {
  const display = useEntityDisplay(entityId);
  const env = useHassEnv();
  const { cls, w } = usePaneSize();
  const [open, setOpen] = useState(false);
  const points = useHistoryPoints(display.missing ? '' : entityId, BUCKETS, WINDOW_MS);
  const month = useHistorySummary(display.missing ? '' : entityId, WINDOW_MS);
  const phase = useHistoryPhase(display.missing ? '' : entityId, WINDOW_MS);
  const narrow = w === 'narrow';
  const attributes = display.missing ? {} : display.entity.attributes;
  // Notes to self: the attributes are called mbps and have always been printed
  // as MB/s. Whoever feeds them has made them fit that, so it stays.
  const rate = (name: string, value: unknown): Stat | null => {
    const n = parseNumber(value);
    return n == null ? null : { label: name, value: formatNumber(n, 1, env.locale), unit: 'MB/s' };
  };
  const users = parseNumber(attributes.connected_users);
  const figures = [
    rate('Read', attributes.read_mbps),
    rate('Write', attributes.write_mbps),
    users == null ? null : { label: 'Users', value: formatNumber(users, 0, env.locale) },
  ].filter((s): s is Stat => s != null);
  const total = parseNumber(attributes.total_tb);
  const room = useRingRoom(figures.length > 0 || total != null);
  const reading = display.missing ? null : readingOf(display.entity, env);

  // No device, or a word: a storage pane that says "degraded" is not at 0%.
  if (display.missing || !reading) return <ValueTile entityId={entityId} label={label} icon={icon} />;
  const entity = display.entity;
  const friendly = label ?? (entity.attributes.friendly_name as string | undefined) ?? entityId;

  const thresholds = HOST_LIMITS.disk;
  const status = evaluateThresholds(reading.value, thresholds);
  const percent = formatNumber(reading.value, 0, env.locale);

  const used = parseNumber(attributes.used_tb) ?? (total != null ? (total * reading.value) / 100 : null);
  const tb = (n: number) => formatNumber(n, Number.isInteger(n) ? 0 : 1, env.locale);
  const free = total != null && used != null ? Math.max(0, Math.round((total - used) * 10) / 10) : null;
  // What is free runs out like oil does. Null, and no figure, until a month of
  // history really shows it going down.
  const left = projectDepletion(
    points.map((p) => ({ t: p.t, v: 100 - p.v })),
    100 - reading.value,
  );
  const fullIn = left && left.days < 365 ? daysLeftText(left.days) : '';
  // "25% free" under 75% is the same thing twice. When it is full is not, and until that is
  // known the line is empty.
  const freeText =
    free != null
      ? `${tb(free)} TB free`
      : fullIn
        ? `Full in ${fullIn}`
        : phase === 'waiting'
          ? '\u00a0'
          : `${formatNumber(100 - reading.value, 0, env.locale)}% free`;
  const estimate = fullIn ? [amountStat('Full in', fullIn)] : [];
  const listed = free == null ? figures : [...figures, ...estimate];

  const ring = { value: reading.value, status, limits: limitsOf(thresholds), format: reading.formatLimit };
  const line = <ContextLine>{freeText}</ContextLine>;
  const drawn = (
    <Ring {...ring} size={room.size} text={percent} unit="%" line={room.lined ? line : undefined} />
  );
  // Beside a ring too small to say what is free, that is the first figure.
  const column =
    !room.lined && free != null ? [{ label: 'Free', value: tb(free), unit: 'TB' }, ...figures] : figures;

  return (
    <>
      <BaseTile
        entityId={entityId}
        label={friendly}
        icon={icon}
        status={status}
        meta={total != null && used != null ? `${tb(used)} of ${tb(total)} TB` : undefined}
        onClick={() => setOpen(true)}
        visual={<RingSide room={room} ring={drawn} figures={column} />}
        primary={<Hero value={percent} unit="%" />}
        context={line}
        micro={!narrow ? <Ring {...ring} size={SMALL_DIAL} /> : undefined}
        microPx={SMALL_DIAL}
        flex={
          // On a phone the figures take the room under the ring.
          cls === 'M' || (narrow && listed.length > 0) ? undefined : hasTrend(points) ? (
            <TrendSlot
              points={points}
              buckets={BUCKETS}
              windowMs={WINDOW_MS}
              format={reading.format}
              formatLimit={reading.formatLimit}
              thresholds={thresholds}
              minSpan={10}
              range={rangeOf(month, reading)}
            />
          ) : phase === 'ready' ? undefined : (
            // The place of the month, or the ring stands in the middle until it comes.
            <div className="chart-first">
              {phase === 'error' && <span className="slot-note">{notAvailable('History')}</span>}
            </div>
          )
        }
        attrs={
          listed.length > 0 && cls !== 'M' && (cls !== 'T' || narrow) ? (
            <Stats items={listed} as={cls === 'XL' || narrow ? 'rows' : 'cells'} />
          ) : undefined
        }
      />
      {open && (
        <EntityDetailModal
          entityId={entityId}
          title={friendly}
          pill={`${percent}%`}
          windowMs={WINDOW_MS}
          figures={estimate}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
};
