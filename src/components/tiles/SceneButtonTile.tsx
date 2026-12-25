import { useState, type FC, type ReactNode } from 'react';
import { mdiAutoFix } from '@mdi/js';
import { BaseTile, type TileStatus } from './BaseTile';
import { MissingTile } from './MissingTile';
import { useEntities, useEntityDisplay, useHassEnv } from '../../hass';
import { formatAge, formatSince } from '../../format/time';
import { stateText } from '../../format/stateText';
import type { HassEntity } from '../../types';
import { EntityDetailModal } from '../EntityDetailModal';
import { Icon } from '../Icon';
import {
  ContextLine,
  ListSlot,
  Row,
  brightnessOf,
  isRestState,
  positionOf,
  useCommand,
  useMinute,
  usePaneSize,
} from '../pane';

interface SceneButtonTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
  // A color for the pane, from the days when it had one. A scene is never abnormal,
  // so every value looks the same. Kept because saved panes have it.
  status?: TileStatus;
}

// The devices a scene sets, as Home Assistant lists them. Scenes that come from a
// device of their own (Hue) list none.
const membersOf = (entity: HassEntity | null): string[] => {
  const ids = entity?.attributes.entity_id;
  return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [];
};

// A scene is a button and nothing else, so the button is what the pane shows. From
// regular height up it lists what the scene sets, and how that stands right now. It
// says "Now" over them: 50% under a button that says Run scene read like the recipe.
export const SceneButtonTile: FC<SceneButtonTileProps> = ({ entityId, label, icon }) => {
  const display = useEntityDisplay(entityId);
  const env = useHassEnv();
  const { locale } = env;
  const command = useCommand(entityId);
  const { cls, w } = usePaneSize();
  const [open, setOpen] = useState(false);
  useMinute();

  const { entity } = display;
  const members = useEntities(membersOf(entity));
  const friendly = label ?? (entity?.attributes.friendly_name as string | undefined) ?? entityId;
  // 'unknown' is a scene nobody has run yet, not one that is broken.
  const never = display.missing?.kind === 'no-data';
  if (display.missing && !never) return <MissingTile label={friendly} icon={icon} state={display.missing} />;

  // Its state is the moment it was last run.
  const ran = never || !entity ? NaN : Date.parse(entity.state);
  const line = Number.isFinite(ran) ? `Last run ${formatSince(ran, { locale })}` : 'Not run yet';
  const run = () =>
    command.send({ domain: 'scene', service: 'turn_on', says: 'Setting the scene', value: 'run' });
  const button = (
    <button
      type="button"
      className={`btn scene-button${command.phase === 'pending' ? ' is-pending' : ''}`}
      // Voice control finds a button by the words that are on it.
      aria-label={`Run scene, ${friendly}`}
      onClick={(e) => {
        e.stopPropagation();
        run();
      }}
    >
      <span className="scene-button__icon">{icon ?? <Icon path={mdiAutoFix} size={20} />}</span>
      <span className="btn__label">Run scene</span>
    </button>
  );
  const known = members.filter((m): m is HassEntity => m != null);
  const list = known.length > 0 && (
    <div className="scene-now">
      <span className="scene-now__head">Now</span>
      <ListSlot
        rows={known}
        columnPx={200}
        first={(m) => !isRestState(m.state)}
        render={(m) => (
          <Row
            key={m.entity_id}
            name={String(m.attributes.friendly_name ?? m.entity_id)}
            word={stateText(m, { formatEntityState: env.formatEntityState, language: locale?.language }).text}
            active={!isRestState(m.state)}
            aside={levelOf(m)}
          />
        )}
      />
    </div>
  );
  return (
    <>
      <BaseTile
        entityId={entityId}
        label={friendly}
        status="idle"
        meta={Number.isFinite(ran) && w !== 'narrow' ? formatAge(ran, { locale }) : undefined}
        command={command}
        onClick={() => setOpen(true)}
        primary={button}
        context={<ContextLine>{line}</ContextLine>}
        flex={cls === 'S' ? undefined : list || undefined}
      />
      {open && (
        <EntityDetailModal
          entityId={entityId}
          title={friendly}
          command={command}
          onClose={() => setOpen(false)}
          controls={button}
        />
      )}
    </>
  );
};

// How far, for a member that is on or open in part.
function levelOf(m: HassEntity): string | undefined {
  if (m.entity_id.startsWith('light.') && m.state === 'on' && typeof m.attributes.brightness === 'number')
    return `${brightnessOf(m)}%`;
  const position = m.entity_id.startsWith('cover.') ? positionOf(m) : null;
  return position != null && position > 0 && position < 100 ? `${position}%` : undefined;
}
