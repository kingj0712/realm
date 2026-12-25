import type { FC, ReactNode } from 'react';
import { ConnectionPane } from './ConnectionPane';
import { pingText } from './throughput';
import { useEntity, useHassEnv } from '../../hass';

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

export const NetworkTile: FC<NetworkTileProps> = ({ pingEntityId, ...pane }) => {
  const { locale } = useHassEnv();
  const pingSensor = useEntity(pingEntityId ?? '');
  return (
    <ConnectionPane
      {...pane}
      facts={({ entity, held, narrow }) => {
        const ping = pingText(pane.entityId, pingSensor, entity.attributes.ping_ms, locale);
        return [ping, held && !(narrow && ping) && `online for ${held}`];
      }}
    />
  );
};
