import { useState, type FC, type ReactNode } from 'react';
import { mdiPause, mdiPlay } from '@mdi/js';
import { BaseTile } from './BaseTile';
import { MissingTile } from './MissingTile';
import { TimerDial } from './TimerDial';
import { clockTime } from './media';
import { RUN, TIMER_COMMANDS, readTimer } from './timer';
import { useSecond } from './useSecond';
import { useEntityDisplay, useHassEnv } from '../../hass';
import { formatClock, formatDuration } from '../../format/time';
import { EntityDetailModal } from '../EntityDetailModal';
import {
  Button,
  ContextLine,
  Hero,
  Lamp,
  StateWord,
  Stats,
  isAsked,
  isPending,
  useCommand,
  useLampLead,
  usePaneSize,
  usePaneValue,
  useRoomBeside,
  useRoomOver,
} from '../pane';

interface TimerTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
}

const NOTHING = { state: 'idle', attributes: {} } as never;

// A countdown. The time left is the hero and is never inside the dial: a number that
// is read across the kitchen should not be the size of what fits in a ring.
export const TimerTile: FC<TimerTileProps> = ({ entityId, label, icon }) => {
  const display = useEntityDisplay(entityId);
  const { locale } = useHassEnv();
  const command = useCommand(entityId);
  const lead = useLampLead();
  const { cls, w } = usePaneSize();
  const [open, setOpen] = useState(false);
  const entity = display.missing ? null : display.entity;
  const now = useSecond(entity?.state === 'active');
  const timer = readTimer(entity ?? NOTHING, now);
  // The dial: over the whole height of a wide pane, over the buttons beside the
  // number at M, and under the number in a tall one, which is where the height is.
  const over = useRoomOver(1);
  const dialPx = usePaneValue((box) => {
    const width = box.w - 24;
    if (box.w >= 480) return Math.floor(Math.min(box.h - 48, width * 0.45));
    return Math.floor(cls === 'T' ? Math.min(over - 76 - 16, width) : Math.min(over, width * 0.42));
  });

  // A small one at the end of a short pane, unless the number needs the width.
  const roomForDial = useRoomBeside({ value: clockTime(timer.left) }, lead, 132);

  const friendly = label ?? (display.entity?.attributes.friendly_name as string | undefined) ?? entityId;
  if (!entity) return <MissingTile label={friendly} icon={icon} state={display.missing!} />;

  const { state, left, total, ends } = timer;
  const running = state === 'active';
  const send = (what: keyof typeof TIMER_COMMANDS) => command.send(TIMER_COMMANDS[what]);
  const button = (what: keyof typeof TIMER_COMMANDS, verb: string) => (
    <Button
      key={what}
      label={verb}
      name={`${verb} ${friendly}`}
      asked={isAsked(command, RUN, what)}
      pending={isPending(command, RUN, what)}
      onPress={() => send(what)}
    />
  );
  // Home Assistant puts a timer that ran out back to idle. Until it has, it is done.
  const main = timer.over
    ? button('start', 'Start again')
    : running
      ? button('pause', 'Pause')
      : button('start', state === 'paused' ? 'Resume' : 'Start');
  const buttons = state === 'idle' ? [main] : [main, button('cancel', timer.over ? 'Clear' : 'Cancel')];

  const word = timer.over ? 'Done' : state === 'paused' ? 'Paused' : undefined;
  const whole = total > 0 ? formatDuration(total * 1000, { locale }) : '';
  const line = timer.over
    ? `Done at ${formatClock(ends, { locale })}`
    : running && ends != null
      ? `Ends ${formatClock(ends, { locale })}`
      : state === 'paused'
        ? // Not when it would end: that moves on for as long as nobody presses Resume.
          `Of ${whole}`
        : whole && `Runs for ${whole}`;
  const figures =
    state === 'idle' || !whole
      ? []
      : [
          ...(running ? [{ label: 'Set for', value: clockTime(total) }] : []),
          { label: 'Elapsed', value: clockTime(total - left) },
        ];
  const share = state === 'idle' || total === 0 ? 0 : Math.min(1, left / total);
  const short = cls === 'S' || cls === 'W';
  const slim = w === 'narrow';
  // The hero knows about a graphic of the usual width. This one can be wider.
  const inFront = short ? lead : cls === 'M' ? Math.max(0, dialPx - 96) : 0;
  const dial = (
    <div className="dial-slot" style={{ width: dialPx, height: dialPx }}>
      <TimerDial left={share} minutes={total / 60} running={running} />
    </div>
  );
  return (
    <>
      <BaseTile
        entityId={entityId}
        label={friendly}
        icon={short ? undefined : icon}
        status={running ? 'info' : 'idle'}
        word={word}
        command={command}
        onClick={() => setOpen(true)}
        primary={
          <>
            {short && (
              <Lamp
                state={running ? 'on' : 'off'}
                pending={isPending(command, RUN)}
                icon={mdiPlay}
                iconOn={mdiPause}
                label={`${running ? 'Pause' : state === 'paused' ? 'Resume' : 'Start'} ${friendly}`}
                onPress={() => send(running ? 'pause' : 'start')}
              />
            )}
            {state === 'idle' ? (
              <StateWord text="Idle" lead={inFront} />
            ) : (
              <Hero value={clockTime(left)} lead={inFront} />
            )}
          </>
        }
        context={<ContextLine>{line}</ContextLine>}
        micro={
          roomForDial ? (
            <div className="dial-slot">
              <TimerDial left={share} minutes={total / 60} running={running} />
            </div>
          ) : undefined
        }
        graphic={slim || cls === 'T' ? undefined : dial}
        flex={
          cls === 'T' ? (
            dial
          ) : slim || cls === 'W' ? (
            <div className={`timer-bar${running ? ' is-running' : ''}`}>
              <span style={{ width: `${share * 100}%` }} />
            </div>
          ) : undefined
        }
        attrs={
          !slim && cls !== 'T' && figures.length > 0 ? (
            <Stats items={figures} as={cls === 'XL' ? 'cells' : 'rows'} />
          ) : undefined
        }
        footer={
          cls === 'S' ? undefined : cls === 'W' && state !== 'idle' ? (
            button('cancel', 'Cancel')
          ) : cls === 'W' ? undefined : (
            <>{buttons}</>
          )
        }
      />
      {open && (
        <EntityDetailModal
          entityId={entityId}
          title={friendly}
          pill={word ?? (running ? 'Running' : 'Idle')}
          command={command}
          onClose={() => setOpen(false)}
          controls={<div className="control-row">{buttons}</div>}
        />
      )}
    </>
  );
};
