import type { FC, ReactNode } from 'react';
import { ConnectionPane } from './ConnectionPane';
import { pingText } from './throughput';
import { useEntity, useHassEnv } from '../../hass';
import { formatNumber, parseNumber } from '../../format/value';
import type { HassEntity } from '../../types';

interface StarlinkTileProps {
  // The dish. Its download_mbps, upload_mbps, ping_ms, obstruction_pct and
  // uptime_pct attributes are used for whatever has no sensor below.
  entityId: string;
  label?: string;
  icon?: ReactNode;
  // Home Assistant's own Starlink integration has a sensor for each of these.
  // With the first two there is a trend.
  downloadEntityId?: string;
  uploadEntityId?: string;
  pingEntityId?: string;
}

// Past this much of the sky the calls start to drop: time to look for the
// branch. Under it, trees go by.
const OBSTRUCTED_PCT = 5;

export const StarlinkTile: FC<StarlinkTileProps> = ({ pingEntityId, ...pane }) => {
  const { locale } = useHassEnv();
  const pingSensor = useEntity(pingEntityId ?? '');
  const obstructed = (entity: HassEntity) => parseNumber(entity.attributes.obstruction_pct);
  const blocked = (entity: HassEntity) => (obstructed(entity) ?? 0) > OBSTRUCTED_PCT;
  const percent = (pct: number) => formatNumber(pct, pct < 10 ? 1 : 0, locale);
  return (
    <ConnectionPane
      {...pane}
      strict
      concern={blocked}
      facts={({ entity, narrow, lists }) => {
        const pct = obstructed(entity);
        const sky = pct != null && `${percent(pct)}% obstructed`;
        const ping = pingText(pane.entityId, pingSensor, entity.attributes.ping_ms, locale);
        // What is wrong goes first, and a phone half pane has room for one.
        if (blocked(entity)) return narrow ? [sky] : [sky, ping];
        return (narrow && ping) || lists ? [ping] : [ping, sky];
      }}
      figures={({ entity, lists }) => {
        const pct = obstructed(entity);
        // The dish's own count, over whatever stretch it keeps.
        const up = parseNumber(entity.attributes.uptime_pct);
        return [
          up == null ? null : { label: 'Uptime', value: formatNumber(up, 1, locale), unit: '%' },
          pct == null || !lists || blocked(entity)
            ? null
            : { label: 'Obstructed', value: percent(pct), unit: '%' },
        ];
      }}
    />
  );
};
