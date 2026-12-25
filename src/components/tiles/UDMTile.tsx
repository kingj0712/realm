import type { FC, ReactNode } from 'react';
import { ConnectionPane } from './ConnectionPane';
import { useEntity, useHassEnv } from '../../hass';
import { formatNumber, parseNumber } from '../../format/value';
import { attrText, readingOf } from '../pane';

interface UDMTileProps {
  // The gateway. wan_status is the line, the state of the entity is the box
  // itself. Its download_mbps, upload_mbps, clients_count and uptime_days
  // attributes are used for whatever has no sensor below.
  entityId: string;
  label?: string;
  icon?: ReactNode;
  // The UniFi integration has a sensor for each of these. With the first two
  // there is a trend.
  downloadEntityId?: string;
  uploadEntityId?: string;
  cpuEntityId?: string;
  memoryEntityId?: string;
}

export const UDMTile: FC<UDMTileProps> = ({ cpuEntityId, memoryEntityId, ...pane }) => {
  const env = useHassEnv();
  const cpu = useEntity(cpuEntityId ?? '');
  const memory = useEntity(memoryEntityId ?? '');
  const whole = (n: number) => formatNumber(n, 0, env.locale);
  return (
    <ConnectionPane
      {...pane}
      strict
      downWord="WAN down"
      lineState={(entity) => attrText(entity, 'wan_status')}
      facts={({ entity, online, narrow, lists }) => {
        const clients = parseNumber(entity.attributes.clients_count);
        const days = parseNumber(entity.attributes.uptime_days);
        return [
          clients != null && `${whole(clients)} ${clients === 1 ? 'client' : 'clients'}`,
          days != null && online && !lists && !(narrow && clients != null) && `up ${whole(days)} d`,
        ];
      }}
      figures={({ entity, online, lists }) => {
        const days = parseNumber(entity.attributes.uptime_days);
        const load = (label: string, sensor: typeof cpu) => {
          const reading = sensor && readingOf(sensor, env);
          return reading ? { label, value: reading.text, unit: reading.unit } : null;
        };
        return [
          // Up is the box, and beside WAN DOWN it reads as the opposite.
          days == null || !lists || !online ? null : { label: 'Uptime', value: whole(days), unit: 'd' },
          load('CPU', cpu),
          load('RAM', memory),
        ];
      }}
    />
  );
};
