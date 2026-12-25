import { useState, type FC, type ReactNode } from 'react';
import { BaseTile, type TileStatus } from './BaseTile';
import { MissingTile } from './MissingTile';
import { buttonActions, domainOf, isPressOnly, type ButtonAction, type ServiceCall } from './buttonActions';
import { useEntityDisplay, useHassEnv } from '../../hass';
import { ownWord, stateText } from '../../format/stateText';
import { formatSince } from '../../format/time';
import { ConfirmModal } from '../ConfirmModal';
import { EntityDetailModal } from '../EntityDetailModal';
import { Icon } from '../Icon';
import {
  Annunciator,
  Button,
  ContextLine,
  Lamp,
  StateWord,
  buttonsWidth,
  isPending,
  isRestState,
  lampIcons,
  useCommand,
  useLampLead,
  usePaneSize,
  useRoomBeside,
  useStateStory,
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
  // When true, show a confirmation modal before firing the service. Good for
  // garage doors, locks, or anything where an accidental tap is consequential.
  // Stop never asks.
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
// For half a phone, where the whole word would be cut.
const SHORT: Record<string, Record<string, string>> = {
  update: { on: 'Update' },
  alarm_control_panel: {
    triggered: 'Alarm',
    armed_home: 'Armed',
    armed_away: 'Armed',
    armed_night: 'Armed',
    armed_vacation: 'Armed',
    armed_custom_bypass: 'Armed',
  },
};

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
  confirmMessage,
}) => {
  const display = useEntityDisplay(entityId);
  const env = useHassEnv();
  const command = useCommand(entityId);
  const lead = useLampLead();
  const { cls } = usePaneSize();
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState<ButtonAction | null>(null);
  const { locale } = env;

  const { entity } = display;
  const pressOnly = isPressOnly(entityId);
  // 'unknown' is a button nobody has pressed yet, not one that is broken.
  const missing = pressOnly && display.missing?.kind === 'no-data' ? null : display.missing;
  const live = missing ? null : entity;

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
    entity: pressOnly ? null : live,
    describe: (s) => ({ text: describe(s).text, tone: isRestState(s) ? 'rest' : 'active' }),
    activeWord: set ? describe(set.active).text : undefined,
    quiet: 'No change',
  });

  const now = describe(state);
  const actions = live
    ? buttonActions({ entity: live, stateLabel: states?.[state]?.buttonText, buttonText, service })
    : [];
  // One beside the word in a short pane. The second one is in the details.
  const shown = cls === 'S' ? actions.slice(0, 1) : actions;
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

  const friendly = label ?? (entity?.attributes.friendly_name as string | undefined) ?? entityId;
  if (missing || !live) {
    return <MissingTile label={friendly} icon={icon} state={missing ?? display.missing!} />;
  }

  const active = !pressOnly && !isRestState(state);
  const wrong = now.status === 'warn' || now.status === 'alarm' ? now.status : null;
  const pending = command.phase === 'pending';
  const icons = lampIcons(icon, entityId);
  const brief = states?.[state]?.pill ? undefined : SHORT[domain]?.[state];

  // The service stands in for a value: it says which of two buttons is waiting.
  const send = (spec: CommandSpec) => command.send({ ...spec, value: spec.service });
  const press = (action: ButtonAction) => {
    const asks = confirmBeforeAction || action.asks || action.withCode;
    if (asks && !action.always) setAsking(action);
    else send(action.spec);
  };
  const button = (action: ButtonAction) => (
    <Button
      key={action.spec.service}
      label={action.label}
      name={`${action.label} ${friendly}`}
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
        // Without a button the square is the button, and a lamp carries no mark.
        indicator={roomForButton || actions.length === 0 ? 'body' : 'header'}
        meta={story.held || undefined}
        command={actions.length > 0 ? command : undefined}
        onClick={() => setOpen(true)}
        primary={
          <>
            {/* A sensor has nothing to press: then it is a window, too. */}
            {roomForButton || actions.length === 0 ? (
              <Annunciator
                status={wrong ?? (active ? 'active' : 'rest')}
                icon={<Icon path={active ? icons.iconOn : icons.icon} />}
              />
            ) : (
              <Lamp
                state={active ? 'on' : 'off'}
                pending={pending}
                {...icons}
                label={`${actions[0].label} ${friendly}`}
                onPress={() => press(actions[0])}
              />
            )}
            <StateWord
              text={now.text}
              words={words}
              short={brief ? { text: brief } : undefined}
              active={active}
              lead={lead}
            />
          </>
        }
        context={line ? <ContextLine>{line}</ContextLine> : undefined}
        flex={story.flex}
        attrs={story.attrs}
        footer={roomForButton && shown.length > 0 ? <>{shown.map(button)}</> : undefined}
      />
      {open && (
        <EntityDetailModal
          entityId={entityId}
          title={friendly}
          pill={now.text}
          onClose={() => setOpen(false)}
          controls={actions.length > 0 ? <>{actions.map(button)}</> : undefined}
        />
      )}
      {asking && (
        <ConfirmModal
          title={asking.label}
          message={confirmMessage || `${asking.label} ${friendly}?`}
          confirmText={asking.label}
          tone="caution"
          askCode={asking.withCode != null}
          onCancel={() => setAsking(null)}
          onConfirm={(code) => {
            setAsking(null);
            send(asking.withCode?.(code) ?? asking.spec);
          }}
        />
      )}
    </>
  );
};
