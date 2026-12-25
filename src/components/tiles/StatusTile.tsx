import type { FC, ReactNode } from 'react';
import { BaseTile, type TileStatus } from './BaseTile';
import { MissingTile } from './MissingTile';
import { useEntityDisplay, useHassEnv } from '../../hass';
import { stateText } from '../../format/stateText';

interface StatusMapping {
  text: string;
  status: TileStatus;
}

interface StatusTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
  // Override the wording and status for this pane. `on` applies when the
  // state is 'on', `off` to every other state. Leave it unset and the words
  // come from the entity's device class (a door says Open or Closed, a leak
  // sensor Leak or Dry), see format/stateText.ts.
  states?: { on?: StatusMapping; off?: StatusMapping };
}

export const StatusTile: FC<StatusTileProps> = ({ entityId, label, icon, states }) => {
  const display = useEntityDisplay(entityId);
  const env = useHassEnv();
  const friendly = label ?? (display.entity?.attributes.friendly_name as string | undefined) ?? entityId;

  // Missing comes first, before any on/off mapping, so an offline sensor can
  // never be shown as a calm Off or Closed.
  if (display.missing) return <MissingTile label={friendly} icon={icon} state={display.missing} />;
  const entity = display.entity;

  const custom = entity.state === 'on' ? states?.on : states?.off;
  const cfg =
    custom ?? stateText(entity, { formatEntityState: env.formatEntityState, language: env.locale?.language });

  return (
    <BaseTile label={friendly} status={cfg.status} icon={icon}>
      <div className={`status-tile__state status-tile__state--${cfg.status}`}>{cfg.text}</div>
    </BaseTile>
  );
};
