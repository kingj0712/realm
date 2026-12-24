import { useState, type FC, type ReactNode } from 'react';
import { BaseTile, type TileStatus } from './BaseTile';
import { MissingTile } from './MissingTile';
import { EntityDetailModal } from '../EntityDetailModal';
import { DAY_MS, useEntityDisplay, useHassEnv } from '../../hass';
import { stateText } from '../../format/stateText';
import {
  Annunciator,
  ContextLine,
  StateHistory,
  StateStrip,
  StateWord,
  Stats,
  hasStateHistory,
  isKnownState,
  quietText,
  stateStats,
  useHeld,
  useLampLead,
  useMicroFitsWord,
  useStateWindow,
  type StripTone,
} from '../pane';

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
  // Read at every size, also where no strip is drawn: it is what knows how long
  // the state has really held (useHeld).
  const segments = useStateWindow(display.missing ? '' : entityId);
  const lead = useLampLead();
  const { held, line } = useHeld(display.entity, segments, locale);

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
  const roomBeside = useMicroFitsWord(words, lead, line);

  const friendly = label ?? (display.entity?.attributes.friendly_name as string | undefined) ?? entityId;

  // Missing comes first, before any on/off mapping, so an offline sensor can
  // never be shown as a calm Off or Closed.
  if (display.missing) return <MissingTile label={friendly} icon={icon} state={display.missing} />;
  const entity = display.entity;

  const active = !isRest(now.status);

  // An open door is amber while it is open. Once it is shut that is history,
  // and only a real alarm keeps its color there.
  const tone = (s: string): StripTone => {
    if (!isKnownState(s)) return 'gap';
    const { status } = describe(s);
    if (isRest(status)) return 'rest';
    return status === 'alarm' ? 'alarm' : 'active';
  };
  const activeWord = twoState ? words.find((_, i) => !isRest(describe(['on', 'off'][i]).status)) : undefined;
  const isActive = (s: string) => tone(s) === 'active' || tone(s) === 'alarm';
  const stats = activeWord ? stateStats(segments, isActive, activeWord, locale) : [];
  // Nothing happened: one line instead of a blank bar.
  const quiet = activeWord ? quietText(segments, isActive, 'No change') : null;
  const strip =
    activeWord && !quiet && hasStateHistory(segments) ? { segments, windowMs: DAY_MS, tone } : null;

  return (
    <>
      <BaseTile
        entityId={entityId}
        label={friendly}
        status={now.status}
        since={entity.last_changed}
        indicator="body"
        meta={held}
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
        context={<ContextLine>{line}</ContextLine>}
        micro={strip && roomBeside ? <StateStrip {...strip} /> : undefined}
        flex={
          strip ? (
            <StateHistory segments={segments} tone={tone} word={(s) => describe(s).text} stats={stats} />
          ) : undefined
        }
        attrs={
          stats.length > 0 ? <Stats items={stats} /> : quiet ? <ContextLine>{quiet}</ContextLine> : undefined
        }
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
