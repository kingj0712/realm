import { useState, type FC, type ReactNode } from 'react';
import { BaseTile } from './BaseTile';
import { MissingTile } from './MissingTile';
import { useEntityDisplay } from '../../hass';
import { EntityDetailModal } from '../EntityDetailModal';
import { describeMissing } from '../../format/missing';
import { DETECTED } from '../../format/stateText';
import { Icon } from '../Icon';
import {
  Annunciator,
  ContextLine,
  StateWord,
  attrText,
  entityIcons,
  isKnownState,
  useLampLead,
  useStateStory,
} from '../pane';

interface AlarmTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
  // Which state means "alarm active." Default 'on' covers smoke/water/etc.
  alarmWhen?: 'on' | 'off';
  // What the pane says while the alarm is active, in two or three words ("High
  // water"). Left out, the device class decides.
  activeText?: string;
}

const REST = 'Clear';

// A number is never "on". Without this a pane about the level of a pit said CLEAR whatever
// the pit did, which is the worst thing a pane can say.
const NO_ALARM = describeMissing('needs-setup', { line: 'Not an alarm', action: 'Choose device' });
const isOnOff = (state: string): boolean => state === 'on' || state === 'off';

export const AlarmTile: FC<AlarmTileProps> = ({ entityId, label, icon, alarmWhen = 'on', activeText }) => {
  const display = useEntityDisplay(entityId);
  const [open, setOpen] = useState(false);
  const lead = useLampLead();

  const isActive = (state: string) => state === alarmWhen;
  const isAlarm = !display.missing && isActive(display.entity.state);
  const known = display.entity ? DETECTED[attrText(display.entity, 'device_class') ?? ''] : undefined;
  const [long, short] = activeText ? [activeText, activeText] : (known ?? ['Alarm', 'Alarm']);
  // The same word a list has for it.
  const rest = display.entity && attrText(display.entity, 'device_class') === 'safety' ? 'Safe' : REST;
  const text = isAlarm ? long : rest;
  // No `words`: a strip beside CLEAR and none beside LEAK DETECTED made two alarm
  // panes side by side look like two kinds of pane.
  const story = useStateStory({
    entity: display.missing ? null : display.entity,
    describe: (state) =>
      isActive(state)
        ? { text: short, tone: 'alarm' }
        : { text: isKnownState(state) ? rest : 'Offline', tone: 'rest' },
    activeWord: 'Alarm',
    quiet: 'No alarms',
  });

  const friendly = label ?? (display.entity?.attributes.friendly_name as string | undefined) ?? entityId;

  // Notes to self: this check has to stay ahead of the alarmWhen comparison.
  // Without it an unavailable smoke detector is "not on", so it rendered as a
  // green CLEAR. Now it is an Offline pane, and a warning for safety sensors.
  if (display.missing) return <MissingTile label={friendly} icon={icon} state={display.missing} />;
  const entity = display.entity;
  if (!isOnOff(entity.state) && isOnOff(alarmWhen))
    return <MissingTile label={friendly} icon={icon} state={NO_ALARM} />;

  return (
    <>
      <BaseTile
        entityId={entityId}
        label={friendly}
        status={isAlarm ? 'alarm' : 'ok'}
        since={entity.last_changed}
        indicator="body"
        meta={story.held}
        onClick={() => setOpen(true)}
        primary={
          <>
            <Annunciator
              status={isAlarm ? 'alarm' : 'rest'}
              icon={icon ?? <Icon path={entityIcons(entity).icon} />}
            />
            <StateWord
              text={text}
              words={[rest, long]}
              short={{ text: isAlarm ? short : rest, words: [rest, short] }}
              active={isAlarm}
              lead={lead}
            />
          </>
        }
        context={<ContextLine>{story.line}</ContextLine>}
        flex={story.flex}
        attrs={story.attrs}
      />
      {open && (
        <EntityDetailModal entityId={entityId} title={friendly} pill={text} onClose={() => setOpen(false)} />
      )}
    </>
  );
};
