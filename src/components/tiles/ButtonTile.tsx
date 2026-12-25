import { useState, type FC, type ReactNode } from 'react';
import { BaseTile, type TileStatus } from './BaseTile';
import { MissingTile } from './MissingTile';
import {
  buttonActions,
  domainOf,
  isPressOnly,
  mainOf,
  type ButtonAction,
  type ServiceCall,
} from './buttonActions';
import { useQuestion } from './useQuestion';
import { useDateWord } from './useDateWord';
import { useEntityDisplay, useHassEnv } from '../../hass';
import { factsOf } from './facts';
import { ownWord, shortText, stateText } from '../../format/stateText';
import { formatSince } from '../../format/time';
import type { HassEntity } from '../../types';
import { EntityDetailModal } from '../EntityDetailModal';
import { Icon } from '../Icon';
import { INSET_X } from '../pane/fit';
import {
  Annunciator,
  Button,
  ContextLine,
  DAYS_MIN,
  MOVE,
  StateWord,
  Stats,
  TILT,
  askedText,
  asksFirst,
  buttonsWidth,
  isAsked,
  isPending,
  isRestState,
  lampIcons,
  positionOf,
  useCommand,
  useLampLead,
  usePaneSize,
  usePaneValue,
  useRoomBeside,
  useRoomInRow,
  useStateStory,
  type Ask,
  type CommandSpec,
} from '../pane';

interface StateConfig {
  pill?: string;
  status?: TileStatus;
  buttonText?: string;
}

interface ButtonTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
  // The verb, for every state that has none of its own below. Left out (or left
  // at the old OPERATE and TOGGLE) it follows the state: Open, Close, Stop.
  buttonText?: string;
  // Service to call. Left out, the entity's own: open and close for a cover, lock
  // and unlock, on and off, press.
  service?: ServiceCall;
  // Per-state overrides for the state word, its status, and the button label.
  states?: Record<string, StateConfig>;
  // Ask before it acts. Left out, it does for what is hard to take back: unlocking,
  // a garage or a gate that opens, a car that starts. Stop never asks.
  ask?: Ask;
  // The same from before there was a choice. A saved pane that says true asks always.
  confirmBeforeAction?: boolean;
  confirmMessage?: string;
}

// The states a pane can end up showing, for the size of its word, and the one
// worth counting.
const STATES: Record<string, { all: readonly string[]; active: string }> = {
  cover: { all: ['open', 'closed', 'opening', 'closing'], active: 'open' },
  valve: { all: ['open', 'closed', 'opening', 'closing'], active: 'open' },
  lock: { all: ['unlocked', 'locked'], active: 'unlocked' },
};
const ON_OFF = { all: ['on', 'off'], active: 'on' } as const;
// Between two buttons (--space-2).
const ROW_GAP = 8;
// Open says nothing about how far, and a valve can be open a third. Installing takes a
// while, and some say how much of it is done.
function howFar(entity: HassEntity): string | undefined {
  const domain = domainOf(entity.entity_id);
  if (domain === 'update') {
    const { in_progress: busy, update_percentage: done } = entity.attributes;
    return busy === true && typeof done === 'number' ? `${Math.round(done)}% done` : undefined;
  }
  const at = domain === 'cover' || domain === 'valve' ? positionOf(entity) : null;
  return at != null && at > 0 && at < 100 ? `${at}% open` : undefined;
}

// A state and the one thing to do about it: a garage door, a lock, a scene. The
// word says how it is, the button says what a press will do.
export const ButtonTile: FC<ButtonTileProps> = ({
  entityId,
  label,
  icon,
  buttonText,
  service,
  states,
  confirmBeforeAction,
  ask = confirmBeforeAction ? 'always' : undefined,
  confirmMessage,
}) => {
  const display = useEntityDisplay(entityId);
  const env = useHassEnv();
  const command = useCommand(entityId);
  const lead = useLampLead();
  const { cls } = usePaneSize();
  const [open, setOpen] = useState(false);
  const { ask: question, question: asked } = useQuestion();
  const { locale } = env;

  const { entity } = display;
  const pressOnly = isPressOnly(entityId);
  // 'unknown' is a button nobody has pressed yet, not one that is broken.
  const missing = pressOnly && display.missing?.kind === 'no-data' ? null : display.missing;
  const live = missing ? null : entity;
  // The moment of the last press is in the line under it.
  const date = useDateWord(pressOnly ? null : live);

  const domain = domainOf(entityId);
  const describe = (state: string): { text: string; status: TileStatus } => {
    const own = states?.[state];
    if (!live) return { text: '', status: 'idle' };
    const known = pressOnly
      ? { text: 'Ready', status: 'idle' as const }
      : domain === 'script'
        ? { text: state === 'on' ? 'Running' : 'Ready', status: 'idle' as const }
        : stateText(
            { ...live, state },
            { formatEntityState: env.formatEntityState, language: locale?.language },
          );
    return { text: ownWord(own?.pill, known.text), status: own?.status ?? known.status };
  };
  const state = live?.state ?? '';
  const set = STATES[domain] ?? (state === 'on' || state === 'off' ? ON_OFF : null);
  const words = set ? set.all.map((s) => describe(s).text) : [describe(state).text];
  const story = useStateStory({
    note: live ? howFar(live) : undefined,
    entity: pressOnly ? null : live,
    describe: (s) => ({ text: describe(s).text, tone: isRestState(s) ? 'rest' : 'active' }),
    activeWord: set ? describe(set.active).text : undefined,
    quiet: 'No change',
  });

  const now = describe(state);
  const way = askedText(command, MOVE) ?? askedText(command, TILT);
  const sent = way != null && !way.startsWith('stop');
  const actions = live
    ? buttonActions({ entity: live, stateLabel: states?.[state]?.buttonText, buttonText, service, sent })
    : [];
  // One beside the word in a short pane. The second one is in the details.
  // Beside each other they are as wide as each other, and in half a phone ARM AWAY and
  // ARM HOME both came out as ARM...
  const widest = Math.max(0, ...actions.map((action) => buttonsWidth([action.label])));
  const roomForAll = usePaneValue(
    (box) => actions.length * (widest + ROW_GAP) - ROW_GAP <= box.w - 2 * INSET_X,
  );
  const shown = cls === 'S' || !roomForAll ? actions.filter((action) => action === mainOf(actions)) : actions;
  const line = pressOnly
    ? state === 'unknown'
      ? 'Not pressed yet'
      : `Last pressed ${formatSince(state, { locale })}`
    : story.line;
  const roomForButton = useRoomBeside(
    { words },
    lead,
    buttonsWidth(shown.map((action) => action.label)),
    line,
  );

  const roomForDays = useRoomInRow(DAYS_MIN, buttonsWidth(shown.map((action) => action.label)));

  const friendly = label ?? (entity?.attributes.friendly_name as string | undefined) ?? entityId;
  if (missing || !live) {
    return <MissingTile label={friendly} icon={icon} state={missing ?? display.missing!} />;
  }

  const facts = factsOf(live, locale);
  const active = !pressOnly && !isRestState(state);
  const wrong = now.status === 'warn' || now.status === 'alarm' ? now.status : null;
  const icons = lampIcons(icon, live);
  const brief = states?.[state]?.pill ? undefined : shortText(live);

  // The service stands in for a value: it says which of two buttons is waiting.
  const send = (spec: CommandSpec) => command.send({ ...spec, value: spec.service });
  const press = (action: ButtonAction) => {
    const asks = action.asks || action.withCode || asksFirst(action.spec, live, ask);
    if (action.always || !asks) return send(action.spec);
    question({
      verb: action.label,
      name: friendly,
      message: confirmMessage,
      askCode: action.withCode != null,
      onYes: (code) => send(action.withCode?.(code) ?? action.spec),
    });
  };
  const button = (action: ButtonAction) => (
    <Button
      key={action.spec.service}
      label={action.label}
      name={`${action.label} ${friendly}`}
      asked={isAsked(command, action.spec.topic ?? '', action.spec.service)}
      pending={isPending(command, action.spec.topic ?? '', action.spec.service)}
      onPress={() => press(action)}
    />
  );

  return (
    <>
      <BaseTile
        entityId={entityId}
        label={friendly}
        status={now.status}
        since={live.last_changed}
        indicator="body"
        meta={story.held || undefined}
        command={actions.length > 0 ? command : undefined}
        onClick={() => setOpen(true)}
        primary={
          <>
            {/* Only ever a window. It used to be the button of a pane too narrow for
                one, and nothing about it said that a tap would open the garage. */}
            <Annunciator
              status={wrong ?? (active ? 'active' : 'rest')}
              icon={<Icon path={active ? icons.iconOn : icons.icon} />}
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
        context={line ? <ContextLine>{line}</ContextLine> : undefined}
        flex={roomForDays ? story.flex : undefined}
        attrs={facts.length > 0 ? <Stats items={facts} /> : story.attrs}
        // Where the button does not fit beside the word it takes the line under it.
        footerAtS={roomForButton ? 'beside' : 'under'}
        footer={shown.length > 0 ? <>{shown.map(button)}</> : undefined}
      />
      {open && (
        <EntityDetailModal
          entityId={entityId}
          title={friendly}
          pill={now.text}
          command={command}
          onClose={() => setOpen(false)}
          controls={
            actions.length + facts.length > 0 ? (
              <>
                {facts.length > 0 && <Stats items={facts} as="cells" />}
                {facts.length > 0 ? (
                  <div className="control-row">{actions.map(button)}</div>
                ) : (
                  actions.map(button)
                )}
              </>
            ) : undefined
          }
        />
      )}
      {asked}
    </>
  );
};
