import { useState, type FC, type ReactNode } from 'react';
import { mdiArrowDown, mdiArrowUp } from '@mdi/js';
import { BaseTile, type TileStatus } from './BaseTile';
import { MissingTile } from './MissingTile';
import {
  DAY_MS,
  useEntity,
  useEntityDisplay,
  useHassEnv,
  useHistoryPoints,
  useHistorySummary,
} from '../../hass';
import { rateFactor } from '../../format/rate';
import { stateText } from '../../format/stateText';
import { formatNumber, parseNumber, resolveDecimals } from '../../format/value';
import type { HassEntity } from '../../types';
import { EntityDetailModal } from '../EntityDetailModal';
import {
  Annunciator,
  ContextLine,
  HeroParts,
  MirrorTrend,
  StateHistory,
  StateWord,
  Stats,
  WELL_MIN,
  attrText,
  dayStats,
  hasStateHistory,
  hasTrend,
  quietText,
  uptimeStats,
  useHeld,
  useLampLead,
  usePaneSize,
  useRoomFor,
  useStateWindow,
  type Stat,
  type StripTone,
} from '../pane';

interface NetworkTileProps {
  // The connection itself: online or offline. Its download_mbps, upload_mbps
  // and ping_ms attributes are used for whatever has no sensor below.
  entityId: string;
  label?: string;
  icon?: ReactNode;
  // Sensors for the figures. An attribute has no history in Home Assistant, so
  // the trend is only there when these are set.
  downloadEntityId?: string;
  uploadEntityId?: string;
  pingEntityId?: string;
}

const BUCKETS = 96;
const UP = new Set(['online', 'on', 'connected', 'home', 'up']);
const DOWN = new Set(['offline', 'off', 'disconnected', 'not_home', 'down']);
const isUp = (state: string) => UP.has(state);
const isDown = (state: string) => DOWN.has(state);
const isKnown = (state: string) => isUp(state) || isDown(state);

interface Rate {
  value: number;
  unit: string;
}

// A figure from its own sensor, in the unit that sensor reports, or from an
// attribute of the connection, whose name says the unit.
function rateOf(sensor: HassEntity | null, connection: HassEntity, attribute: string): Rate | null {
  const own = sensor && parseNumber(sensor.state);
  if (own != null) return { value: own, unit: attrText(sensor!, 'unit_of_measurement') ?? '' };
  const value = parseNumber(connection.attributes[attribute]);
  return value == null ? null : { value, unit: 'Mbps' };
}

export const NetworkTile: FC<NetworkTileProps> = ({
  entityId,
  label,
  icon,
  downloadEntityId,
  uploadEntityId,
  pingEntityId,
}) => {
  const display = useEntityDisplay(entityId);
  const { locale } = useHassEnv();
  const { cls, w } = usePaneSize();
  const [open, setOpen] = useState(false);
  const downEntity = useEntity(downloadEntityId ?? '');
  const upEntity = useEntity(uploadEntityId ?? '');
  const pingEntity = useEntity(pingEntityId ?? '');
  const downPoints = useHistoryPoints(downloadEntityId ?? '', BUCKETS, DAY_MS);
  const upPoints = useHistoryPoints(uploadEntityId ?? '', BUCKETS, DAY_MS);
  const downDay = useHistorySummary(downloadEntityId ?? '');
  const upDay = useHistorySummary(uploadEntityId ?? '');
  const traffic = hasTrend(downPoints) || hasTrend(upPoints);
  // With a traffic trend in the pane the outages are only a figure, and a day of
  // them is enough.
  const segments = useStateWindow(display.missing ? '' : entityId, traffic ? 1 : undefined);
  const { held } = useHeld(display.entity, segments, locale);
  const lead = useLampLead();
  const roomForMirror = useRoomFor(WELL_MIN);

  const down = display.entity && rateOf(downEntity, display.entity, 'download_mbps');
  const up = display.entity && rateOf(upEntity, display.entity, 'upload_mbps');
  // Both are printed in the download's unit. Null when one of the two units is
  // not a rate we know: then each number carries its own.
  const unit = down?.unit ?? up?.unit ?? '';
  const upFactor = up ? rateFactor(up.unit, unit) : 1;
  const upScaled =
    upFactor == null || upFactor === 1 ? upPoints : upPoints.map((p) => ({ t: p.t, v: p.v * upFactor }));

  const friendly = label ?? (display.entity?.attributes.friendly_name as string | undefined) ?? entityId;
  // Unavailable means nobody knows, which is not the same as offline.
  if (display.missing) return <MissingTile label={friendly} icon={icon} state={display.missing} />;
  const entity = display.entity;

  const online = isUp(entity.state);
  const offline = isDown(entity.state);
  // Look soon, not act now: nobody has to run for a dead modem.
  const status: TileStatus = online ? 'ok' : offline ? 'warn' : 'idle';
  const word = (state: string) =>
    isUp(state) ? 'Online' : isDown(state) ? 'Offline' : stateText('sensor', state);
  const text = word(entity.state);

  // One decision for both, or it reads "940" beside "38.0".
  const decimals = resolveDecimals({ key: `${entityId}|rate`, unit, reference: down?.value ?? up?.value });
  const rate = (v: number) => formatNumber(v, decimals, locale);
  const hasRates = down != null || up != null;
  const oneUnit = upFactor != null;
  // A phone half pane has room for the two numbers or for their unit, not both.
  const unitBelow = w === 'narrow' && oneUnit && unit !== '';
  const part = (icon: string, name: string, r: Rate | null, factor: number) => ({
    icon,
    name,
    value: r ? rate(r.value * factor) : '--',
    unit: oneUnit ? undefined : r?.unit,
  });

  const pingUnit = (pingEntity && attrText(pingEntity, 'unit_of_measurement')) ?? 'ms';
  const ping = parseNumber(pingEntity?.state) ?? parseNumber(entity.attributes.ping_ms);
  const pingText =
    ping == null
      ? null
      : `${formatNumber(ping, resolveDecimals({ key: `${entityId}|ping`, unit: pingUnit, reference: ping }), locale)} ${pingUnit}`;
  const facts = [
    pingText && `ping ${pingText}`,
    held && (w !== 'narrow' || !pingText) ? `online for ${held}` : null,
  ]
    .filter((s) => s)
    .join(', ');
  // The unit keeps its own case, whatever comes first in a sentence.
  const line = unitBelow
    ? [unit, facts].filter((s) => s).join(', ')
    : facts.charAt(0).toUpperCase() + facts.slice(1);

  // Up is the resting state of a connection, so the strip shows the outages.
  const tone = (state: string): StripTone => (isUp(state) ? 'rest' : isDown(state) ? 'warn' : 'gap');
  const upStats = uptimeStats(segments, isDown, isKnown, locale);
  // The day's low and average of the download. Ping and time online are in the
  // line under the numbers, and the peak is on the trend.
  const [, low, average] = down
    ? dayStats(downDay, { value: down.value, decimals, format: rate }, locale, false)
    : [];
  const stats: Stat[] = [...upStats];
  if (average) stats.push({ ...average, label: 'Avg down', unit });
  if (low && cls !== 'T') stats.push({ ...low, label: 'Low down', unit });

  const quiet = quietText(segments, isDown, 'No outages');
  const flex =
    traffic && oneUnit && roomForMirror ? (
      <MirrorTrend
        up={downPoints}
        down={upScaled}
        peaks={{ up: downDay?.hi ?? null, down: upDay ? upDay.hi * upFactor : null }}
        buckets={BUCKETS}
        windowMs={DAY_MS}
        format={rate}
        unit={unit}
      />
    ) : !traffic && !quiet && hasStateHistory(segments) ? (
      <StateHistory segments={segments} tone={tone} word={word} stats={upStats} />
    ) : undefined;

  return (
    <>
      <BaseTile
        entityId={entityId}
        label={friendly}
        status={status}
        icon={icon}
        since={entity.last_changed}
        indicator={offline ? 'body' : 'header'}
        word={online && hasRates ? text : undefined}
        onClick={() => setOpen(true)}
        primary={
          online && hasRates ? (
            <HeroParts
              unit={oneUnit && !unitBelow ? unit : ''}
              parts={[part(mdiArrowDown, 'Download', down, 1), part(mdiArrowUp, 'Upload', up, upFactor ?? 1)]}
            />
          ) : (
            <>
              {offline && <Annunciator status="warn" />}
              <StateWord
                text={text}
                words={['Online', 'Offline']}
                active={!online}
                lead={offline ? lead : 0}
              />
            </>
          )
        }
        context={
          online && hasRates && line ? (
            <ContextLine>{line}</ContextLine>
          ) : held ? (
            <ContextLine>{`For ${held}`}</ContextLine>
          ) : undefined
        }
        flex={flex}
        attrs={stats.length > 0 ? <Stats items={stats} /> : undefined}
      />
      {open && (
        <EntityDetailModal entityId={entityId} title={friendly} pill={text} onClose={() => setOpen(false)} />
      )}
    </>
  );
};
