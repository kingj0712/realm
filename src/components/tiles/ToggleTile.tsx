import { useState, type FC, type ReactNode } from 'react';
import { BaseTile } from './BaseTile';
import { MissingTile } from './MissingTile';
import { Named } from './Named';
import { useDateWord } from './useDateWord';
import { useQuestion } from './useQuestion';
import { useEntityDisplay, useHassEnv } from '../../hass';
import { lampColor } from '../../format/color';
import { stateText, type StateText } from '../../format/stateText';
import type { HassEntity } from '../../types';
import { EntityDetailModal } from '../EntityDetailModal';
import { Icon } from '../Icon';
import {
  Annunciator,
  ContextLine,
  Lamp,
  POWER,
  StateWord,
  Switch,
  asksFirst,
  brightnessOf,
  canSwitch,
  isOn,
  isPending,
  isRestState,
  lampIcons,
  switchCommand,
  switchStates,
  useCommand,
  useLampLead,
  useStateStory,
  wantsOn,
} from '../pane';

interface ToggleTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
}

// "at 86%", for a light that can dim. Empty for everything else.
function dimText(entity: HassEntity): string {
  return entity.state === 'on' && typeof entity.attributes.brightness === 'number'
    ? `at ${brightnessOf(entity)}%`
    : '';
}

// One thing that is on or off. The lamp switches it, anywhere else on the pane
// opens the details.
export const ToggleTile: FC<ToggleTileProps> = ({ entityId, label, icon }) => {
  const display = useEntityDisplay(entityId);
  const env = useHassEnv();
  const command = useCommand(entityId);
  const lead = useLampLead();
  const date = useDateWord(display.entity);
  const [open, setOpen] = useState(false);
  const { ask, question } = useQuestion();

  const read = (state: string): StateText =>
    display.entity
      ? stateText(
          { ...display.entity, state },
          { formatEntityState: env.formatEntityState, language: env.locale?.language },
        )
      : { text: '', status: 'idle' };
  const describe = (state: string): string => read(state).text;
  const words = switchStates(entityId).map(describe);
  const story = useStateStory({
    entity: display.missing ? null : display.entity,
    describe: (state) => ({ text: describe(state), tone: isRestState(state) ? 'rest' : 'active' }),
    activeWord: words[0],
    quiet: 'No change',
    words,
    lead,
    note: display.entity ? dimText(display.entity) : undefined,
  });

  const friendly = label ?? (display.entity?.attributes.friendly_name as string | undefined) ?? entityId;
  // Also the reason nothing here can be pressed while the device is offline.
  if (display.missing) return <MissingTile label={friendly} icon={icon} state={display.missing} />;
  const entity = display.entity;

  const on = isOn(entity);
  // A sensor, a robot, a lock that wants a code: this pane can show it and no more. It had
  // a lit lamp all the same, and a press on it was an error message.
  const switches = canSwitch(entity, !on);
  const active = switches ? on : !isRestState(entity.state);
  const { text: said, status } = read(entity.state);
  const text = date ?? said;
  const icons = lampIcons(icon, entity);
  const pending = isPending(command, POWER);
  const toggle = () => {
    const spec = switchCommand(entityId, !wantsOn(command, on));
    // Somebody can put a lock or a garage on this pane, too.
    if (!asksFirst(spec, entity)) return command.send(spec);
    ask({
      verb: spec.service === 'unlock' ? 'Unlock' : 'Open',
      name: friendly,
      onYes: () => command.send(spec),
    });
  };

  return (
    <>
      <BaseTile
        entityId={entityId}
        label={friendly}
        status={status === 'warn' || status === 'alarm' ? status : active ? 'info' : 'idle'}
        since={entity.last_changed}
        indicator={switches ? 'header' : 'body'}
        meta={story.held}
        command={switches ? command : undefined}
        onClick={() => setOpen(true)}
        primary={
          <>
            {switches ? (
              <Lamp
                state={on ? 'on' : 'off'}
                pending={pending}
                {...icons}
                color={lampColor(entity)}
                label={friendly}
                onPress={toggle}
              />
            ) : (
              <Annunciator
                status={status === 'warn' || status === 'alarm' ? status : active ? 'active' : 'rest'}
                icon={<Icon path={active ? icons.iconOn : icons.icon} />}
              />
            )}
            <StateWord text={text} words={date ? undefined : words} active={active} lead={lead} />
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
          pill={text}
          command={command}
          onClose={() => setOpen(false)}
          controls={
            switches && (
              <Named
                // "Power: Locked" is not something a lock says.
                name={words[0] === 'On' ? 'Power' : 'State'}
                aside={
                  <Switch
                    on={on}
                    requested={wantsOn(command, on)}
                    word={text}
                    label={friendly}
                    pending={pending}
                    onChange={toggle}
                  />
                }
              />
            )
          }
        />
      )}
      {question}
    </>
  );
};
