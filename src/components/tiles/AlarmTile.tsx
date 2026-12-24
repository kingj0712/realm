import { useState, type FC, type ReactNode } from 'react';
import { BaseTile } from './BaseTile';
import { MissingTile } from './MissingTile';
import { useEntityDisplay, useHassEnv } from '../../hass';
import { EntityDetailModal } from '../EntityDetailModal';
import {
  Annunciator,
  ContextLine,
  StateHistory,
  StateWord,
  Stats,
  attrText,
  hasStateHistory,
  isKnownState,
  quietText,
  stateStats,
  useHeld,
  useLampLead,
  useStateWindow,
  type StripTone,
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
  safety: ['Unsafe', 'Unsafe'],
  tamper: ['Tampered', 'Tamper'],
  cold: ['Too cold', 'Cold'],
  heat: ['Too hot', 'Hot'],
};
const REST = 'Clear';

export const AlarmTile: FC<AlarmTileProps> = ({ entityId, label, icon, alarmWhen = 'on', activeText }) => {
  const display = useEntityDisplay(entityId);
  const { locale } = useHassEnv();
  const [open, setOpen] = useState(false);
  // Read at every size: it is what knows how long the state has really held.
  const segments = useStateWindow(display.missing ? '' : entityId);
  const lead = useLampLead();
  const { held, line } = useHeld(display.entity, segments, locale);

  const isActive = (state: string) => state === alarmWhen;
  const isAlarm = !display.missing && isActive(display.entity.state);
  const known = display.entity ? HEADLINES[attrText(display.entity, 'device_class') ?? ''] : undefined;
  const [long, short] = activeText ? [activeText, activeText] : (known ?? ['Alarm', 'Alarm']);
  const text = isAlarm ? long : REST;

  const friendly = label ?? (display.entity?.attributes.friendly_name as string | undefined) ?? entityId;

  // Notes to self: this check has to stay ahead of the alarmWhen comparison.
  // Without it an unavailable smoke detector is "not on", so it rendered as a
  // green CLEAR. Now it is an Offline pane, and a warning for safety sensors.
  if (display.missing) return <MissingTile label={friendly} icon={icon} state={display.missing} />;
  const entity = display.entity;

  const tone = (state: string): StripTone =>
    !isKnownState(state) ? 'gap' : isActive(state) ? 'alarm' : 'rest';
  const word = (state: string) => (isActive(state) ? short : tone(state) === 'gap' ? 'Offline' : REST);
  const stats = stateStats(segments, isActive, 'Alarm', locale);
  // Most detectors never trip. A week of blank bars, "0 times" and "None" says
  // that three times over; this says it once.
  const quiet = quietText(segments, isActive, 'No alarms');

  return (
    <>
      <BaseTile
        entityId={entityId}
        label={friendly}
        status={isAlarm ? 'alarm' : 'ok'}
        since={entity.last_changed}
        indicator="body"
        meta={held}
        onClick={() => setOpen(true)}
        primary={
          <>
            <Annunciator status={isAlarm ? 'alarm' : 'rest'} icon={icon} />
            <StateWord
              text={text}
              words={[REST, long]}
              short={{ text: isAlarm ? short : REST, words: [REST, short] }}
              active={isAlarm}
              lead={lead}
            />
          </>
        }
        context={<ContextLine>{line}</ContextLine>}
        // No `micro`: a strip beside CLEAR and none beside LEAK DETECTED made two
        // alarm panes side by side look like two kinds of pane.
        flex={
          !quiet && hasStateHistory(segments) ? (
            <StateHistory segments={segments} tone={tone} word={word} stats={stats} />
          ) : undefined
        }
        attrs={
          stats.length > 0 ? <Stats items={stats} /> : quiet ? <ContextLine>{quiet}</ContextLine> : undefined
        }
      />
      {open && (
        <EntityDetailModal entityId={entityId} title={friendly} pill={text} onClose={() => setOpen(false)} />
      )}
    </>
  );
};
