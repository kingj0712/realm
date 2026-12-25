import { useState, type FC, type ReactNode } from 'react';
import { BaseTile, type TileStatus } from './BaseTile';
import { MissingTile } from './MissingTile';
import { EntityDetailModal } from '../EntityDetailModal';
import { useDateWord } from './useDateWord';
import { useEntityDisplay, useHassEnv } from '../../hass';
import { shortText, stateText } from '../../format/stateText';
import { Icon } from '../Icon';
import {
  Annunciator,
  ContextLine,
  StateWord,
  entityIcons,
  isRestState,
  switchStates,
  useLampLead,
  useStateStory,
} from '../pane';

interface StatusMapping {
  text: string;
  status: TileStatus;
}

interface StatusTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
  // Override the wording and status for this pane. `on` applies when the state is
  // 'on' (or open, or unlocked), `off` to the others. Leave it unset and the words
  // come from the entity's device class (a door says Open or Closed, a leak
  // sensor Leak or Dry), see format/stateText.ts.
  states?: { on?: StatusMapping; off?: StatusMapping };
}

// ok and idle are the resting states: closed, locked, off, dry.
const isRest = (status: TileStatus) => status === 'ok' || status === 'idle';
// The words nobody has a status for are idle too: Playing, Cleaning, Heat. Those are not
// at rest, and beside a lamp that is On they looked switched off.
const works = (state: string, status: TileStatus) =>
  !isRest(status) || (status === 'idle' && state !== 'on' && !isRestState(state));

export const StatusTile: FC<StatusTileProps> = ({ entityId, label, icon, states }) => {
  const display = useEntityDisplay(entityId);
  const env = useHassEnv();
  const [open, setOpen] = useState(false);
  const { locale } = env;
  const lead = useLampLead();

  // The wording for any state of this entity, not only the current one: the
  // history needs the words of the others.
  // Notes to self: a lock never says on. With the owner's two words on it, an unlocked
  // one got the word for off, and that is Locked. Jammed has no word of theirs.
  const [onState, offState] = switchStates(entityId);
  const customOf = (state: string): StatusMapping | undefined =>
    state === onState ? states?.on : state === offState || offState === 'off' ? states?.off : undefined;
  const describe = (state: string): StatusMapping => {
    const custom = customOf(state);
    if (custom) return custom;
    if (!display.entity) return { text: '', status: 'idle' };
    return stateText(
      { ...display.entity, state },
      { formatEntityState: env.formatEntityState, language: locale?.language },
    );
  };
  const state = display.missing ? '' : display.entity.state;
  const now = describe(state);
  const isActive = (s: string) => (customOf(s) ? !isRest(describe(s).status) : works(s, describe(s).status));
  const twoState = state === onState || state === offState;
  const words = twoState ? [describe(onState).text, describe(offState).text] : [now.text];
  const date = useDateWord(display.entity);
  const story = useStateStory({
    entity: display.missing ? null : display.entity,
    describe: (s) => {
      const { text, status } = describe(s);
      // An open door is amber while it is open. Once it is shut that is history,
      // and only a real alarm keeps its color there.
      return { text, tone: status === 'alarm' ? 'alarm' : isActive(s) ? 'active' : 'rest' };
    },
    activeWord: twoState ? words.find((_, i) => isActive([onState, offState][i])) : undefined,
    quiet: 'No change',
    words,
    lead,
  });

  const friendly = label ?? (display.entity?.attributes.friendly_name as string | undefined) ?? entityId;

  // Missing comes first, before any on/off mapping, so an offline sensor can
  // never be shown as a calm Off or Closed.
  if (display.missing) return <MissingTile label={friendly} icon={icon} state={display.missing} />;
  const entity = display.entity;

  const active = isActive(state);
  const icons = entityIcons(entity);
  const brief = customOf(state) ? undefined : shortText(entity);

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
              icon={icon ?? <Icon path={isRestState(state) ? icons.icon : icons.iconOn} />}
            />
            <StateWord
              text={date ?? now.text}
              words={date ? undefined : words}
              short={brief ? { text: brief } : undefined}
              active={active}
              lead={lead}
            />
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
