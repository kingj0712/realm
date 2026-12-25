import { useState, type FC, type ReactNode } from 'react';
import { BaseTile } from './BaseTile';
import { MissingTile } from './MissingTile';
import { Named } from './Named';
import { useQuestion } from './useQuestion';
import { useEntityDisplay, useHassEnv } from '../../hass';
import { lampColor } from '../../format/color';
import { stateText } from '../../format/stateText';
import type { HassEntity } from '../../types';
import { EntityDetailModal } from '../EntityDetailModal';
import {
  ContextLine,
  Lamp,
  POWER,
  StateWord,
  Switch,
  asksFirst,
  brightnessOf,
  isPending,
  lampIcons,
  switchCommand,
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
  const [open, setOpen] = useState(false);
  const { ask, question } = useQuestion();

  const describe = (state: string): string =>
    display.entity
      ? stateText(
          { ...display.entity, state },
          { formatEntityState: env.formatEntityState, language: env.locale?.language },
        ).text
      : '';
  const words = [describe('on'), describe('off')];
  const story = useStateStory({
    entity: display.missing ? null : display.entity,
    describe: (state) => ({ text: describe(state), tone: state === 'off' ? 'rest' : 'active' }),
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

  const on = entity.state !== 'off';
  const text = describe(entity.state);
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
        status={on ? 'info' : 'idle'}
        meta={story.held}
        command={command}
        onClick={() => setOpen(true)}
        primary={
          <>
            <Lamp
              state={on ? 'on' : 'off'}
              pending={pending}
              {...lampIcons(icon, entityId)}
              color={lampColor(entity)}
              label={friendly}
              onPress={toggle}
            />
            <StateWord text={text} words={words} active={on} lead={lead} />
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
            <Named
              name="Power"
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
          }
        />
      )}
      {question}
    </>
  );
};
