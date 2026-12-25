import { useState, type FC, type ReactNode } from 'react';
import { BaseTile } from './BaseTile';
import { MissingTile } from './MissingTile';
import { useEntityDisplay } from '../../hass';
import { EntityDetailModal } from '../EntityDetailModal';
import {
  Annunciator,
  ContextLine,
  StateWord,
  attrText,
  isKnownState,
  useLampLead,
  usePaneSize,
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

// Plain words for what is wrong, long form and short. The short one is for a
// pane where the long one would have to be printed smaller (see StateWord).
const HEADLINES: Record<string, readonly [long: string, short: string]> = {
  smoke: ['Smoke detected', 'Smoke'],
  moisture: ['Leak detected', 'Leak'],
  carbon_monoxide: ['CO detected', 'CO'],
  gas: ['Gas detected', 'Gas'],
  glass_break: ['Glass broken', 'Glass'],
  safety: ['Unsafe', 'Unsafe'],
  tamper: ['Tampered', 'Tamper'],
  cold: ['Too cold', 'Cold'],
  heat: ['Too hot', 'Hot'],
};
const REST = 'Clear';

export const AlarmTile: FC<AlarmTileProps> = ({ entityId, label, icon, alarmWhen = 'on', activeText }) => {
  const display = useEntityDisplay(entityId);
  const [open, setOpen] = useState(false);
  const lead = useLampLead();
  // Two alarms in two halves of a phone are equal alarms. LEAK at 24px beside HIGH
  // WATER at 20 was not, so there every one has the size the longest gets.
  const longest = usePaneSize().w === 'narrow' ? ['High water'] : [];

  const isActive = (state: string) => state === alarmWhen;
  const isAlarm = !display.missing && isActive(display.entity.state);
  const known = display.entity ? HEADLINES[attrText(display.entity, 'device_class') ?? ''] : undefined;
  const [long, short] = activeText ? [activeText, activeText] : (known ?? ['Alarm', 'Alarm']);
  const text = isAlarm ? long : REST;
  // No `words`: a strip beside CLEAR and none beside LEAK DETECTED made two alarm
  // panes side by side look like two kinds of pane.
  const story = useStateStory({
    entity: display.missing ? null : display.entity,
    describe: (state) =>
      isActive(state)
        ? { text: short, tone: 'alarm' }
        : { text: isKnownState(state) ? REST : 'Offline', tone: 'rest' },
    activeWord: 'Alarm',
    quiet: 'No alarms',
  });

  const friendly = label ?? (display.entity?.attributes.friendly_name as string | undefined) ?? entityId;

  // Notes to self: this check has to stay ahead of the alarmWhen comparison.
  // Without it an unavailable smoke detector is "not on", so it rendered as a
  // green CLEAR. Now it is an Offline pane, and a warning for safety sensors.
  if (display.missing) return <MissingTile label={friendly} icon={icon} state={display.missing} />;
  const entity = display.entity;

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
            <Annunciator status={isAlarm ? 'alarm' : 'rest'} icon={icon} />
            <StateWord
              text={text}
              words={[REST, long, ...longest]}
              short={{ text: isAlarm ? short : REST, words: [REST, short, ...longest] }}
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
