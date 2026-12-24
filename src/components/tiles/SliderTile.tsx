import { useState, type FC, type ReactNode } from 'react';
import { BaseTile } from './BaseTile';
import { MissingTile } from './MissingTile';
import { useEntityDisplay } from '../../hass';
import { lampColor } from '../../format/color';
import type { HassEntity } from '../../types';
import { EntityDetailModal } from '../EntityDetailModal';
import {
  ContextLine,
  Hero,
  Lamp,
  Segmented,
  Slider,
  StateWord,
  Switch,
  brightnessOf,
  dimCommand,
  lampIcons,
  switchCommand,
  useCommand,
  useLampLead,
  usePaneSize,
  useStateStory,
} from '../pane';

interface SliderTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
  // Of a dimmable light, in percent.
  min?: number;
  max?: number;
  step?: number;
}

const LEVELS = [25, 50, 75, 100];
const levelOptions = LEVELS.map((level) => ({ value: String(level), label: `${level}%` }));
const percent = (value: number) => `${value}%`;

// A bulb that can only be on or off says so. Anything that does not say is taken
// for a dimmer, or why would it be on this pane.
function canDim(entity: HassEntity): boolean {
  const modes = entity.attributes.supported_color_modes;
  return !Array.isArray(modes) || modes.some((mode) => mode !== 'onoff');
}

// A light and how bright it is. The lamp switches it, the slider dims it.
export const SliderTile: FC<SliderTileProps> = ({ entityId, label, icon, min = 0, max = 100, step = 1 }) => {
  const display = useEntityDisplay(entityId);
  const command = useCommand(entityId);
  const lead = useLampLead();
  const { cls } = usePaneSize();
  const [draft, setDraft] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const story = useStateStory({
    entity: display.missing ? null : display.entity,
    describe: (state) => ({
      text: state === 'off' ? 'Off' : 'On',
      tone: state === 'off' ? 'rest' : 'active',
    }),
    activeWord: 'On',
    quiet: 'No change',
  });

  const friendly = label ?? (display.entity?.attributes.friendly_name as string | undefined) ?? entityId;
  if (display.missing) return <MissingTile label={friendly} icon={icon} state={display.missing} />;
  const entity = display.entity;

  const on = entity.state !== 'off';
  const reported = brightnessOf(entity);
  const asked = typeof command.value === 'number' ? command.value : undefined;
  const shown = draft ?? asked ?? reported;
  const pending = command.phase === 'pending';
  const dims = canDim(entity);

  const wanted = command.value === 'on' || command.value === 'off' ? command.value === 'on' : on;
  const toggle = () => command.send(switchCommand(entityId, !wanted));
  const dim = (value: number) => command.send(dimCommand(value));

  const slider = (
    <Slider
      label={`${friendly} brightness`}
      value={reported}
      requested={asked}
      min={min}
      max={max}
      step={step}
      format={percent}
      pending={pending && asked != null}
      onDraft={setDraft}
      onCommit={dim}
    />
  );
  const levels = (
    <Segmented
      label="Level"
      options={levelOptions}
      value={String(reported)}
      requested={asked == null ? undefined : String(asked)}
      onSelect={(level) => dim(Number(level))}
    />
  );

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
              pending={pending && asked == null}
              {...lampIcons(icon, entityId)}
              color={lampColor(entity)}
              label={friendly}
              onPress={toggle}
            />
            {dims && (shown > 0 || shown !== reported) ? (
              <Hero value={String(shown)} unit="%" requested={shown !== reported} lead={lead} />
            ) : (
              <StateWord text={on ? 'On' : 'Off'} words={['On', 'Off']} active={on} lead={lead} />
            )}
          </>
        }
        context={<ContextLine>{story.line}</ContextLine>}
        // W has one row of 64px: the slider takes the place of the history.
        flex={cls === 'W' ? undefined : story.flex}
        attrs={cls === 'W' ? undefined : story.attrs}
        footerAtS="under"
        footer={dims ? [slider, levels] : undefined}
      />
      {open && (
        <EntityDetailModal
          entityId={entityId}
          title={friendly}
          pill={on ? 'On' : 'Off'}
          onClose={() => setOpen(false)}
          controls={
            <>
              <Switch on={on} word={on ? 'On' : 'Off'} label={friendly} onChange={toggle} />
              {dims && slider}
              {dims && levels}
            </>
          }
        />
      )}
    </>
  );
};
