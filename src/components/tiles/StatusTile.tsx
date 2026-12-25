import { useState, type FC, type ReactNode } from 'react';
import { BaseTile, type TileStatus } from './BaseTile';
import { MissingTile } from './MissingTile';
import { EntityDetailModal } from '../EntityDetailModal';
import { useEntityDisplay, useHassEnv } from '../../hass';
import { stateText } from '../../format/stateText';
import { Annunciator, ContextLine, StateWord, useLampLead, useStateStory } from '../pane';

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

// ok and idle are the resting states: closed, locked, off, dry.
const isRest = (status: TileStatus) => status === 'ok' || status === 'idle';

export const StatusTile: FC<StatusTileProps> = ({ entityId, label, icon, states }) => {
  const display = useEntityDisplay(entityId);
  const env = useHassEnv();
  const [open, setOpen] = useState(false);
  const { locale } = env;
  const lead = useLampLead();

  // The wording for any state of this entity, not only the current one: the
  // history needs the words of the others.
  const describe = (state: string): StatusMapping => {
    const custom = state === 'on' ? states?.on : states?.off;
    if (custom) return custom;
    if (!display.entity) return { text: '', status: 'idle' };
    return stateText(
      { ...display.entity, state },
      { formatEntityState: env.formatEntityState, language: locale?.language },
    );
  };
  const state = display.missing ? '' : display.entity.state;
  const now = describe(state);
  const twoState = state === 'on' || state === 'off';
  const words = twoState ? [describe('on').text, describe('off').text] : [now.text];
  const story = useStateStory({
    entity: display.missing ? null : display.entity,
    describe: (s) => {
      const { text, status } = describe(s);
      // An open door is amber while it is open. Once it is shut that is history,
      // and only a real alarm keeps its color there.
      return { text, tone: isRest(status) ? 'rest' : status === 'alarm' ? 'alarm' : 'active' };
    },
    activeWord: twoState ? words.find((_, i) => !isRest(describe(['on', 'off'][i]).status)) : undefined,
    quiet: 'No change',
    words,
    lead,
  });

  const friendly = label ?? (display.entity?.attributes.friendly_name as string | undefined) ?? entityId;

  // Missing comes first, before any on/off mapping, so an offline sensor can
  // never be shown as a calm Off or Closed.
  if (display.missing) return <MissingTile label={friendly} icon={icon} state={display.missing} />;
  const entity = display.entity;

  const active = !isRest(now.status);

  return (
    <>
      <BaseTile
        entityId={entityId}
        label={friendly}
        status={now.status}
        since={entity.last_changed}
        indicator="body"
        meta={story.held}
        onClick={() => setOpen(true)}
        primary={
          <>
            <Annunciator
              status={
                now.status === 'alarm' || now.status === 'warn' ? now.status : active ? 'active' : 'rest'
              }
              icon={icon}
            />
            <StateWord text={now.text} words={words} active={active} lead={lead} />
          </>
        }
        context={<ContextLine>{story.line}</ContextLine>}
        micro={story.micro}
        flex={story.flex}
        attrs={story.attrs}
      />
      {open && (
        <EntityDetailModal
          entityId={entityId}
          title={friendly}
          pill={now.text}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
};
