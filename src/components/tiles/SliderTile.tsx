import { useState, type FC, type ReactNode } from 'react';
import { BaseTile } from './BaseTile';
import { MissingTile } from './MissingTile';
import { Named } from './Named';
import { useEntityDisplay } from '../../hass';
import { lampColor } from '../../format/color';
import type { HassEntity } from '../../types';
import { EntityDetailModal } from '../EntityDetailModal';
import {
  ContextLine,
  Hero,
  LEVEL,
  Lamp,
  POWER,
  Segmented,
  Slider,
  StateWord,
  Switch,
  askedNumber,
  brightnessOf,
  dimCommand,
  isPending,
  lampIcons,
  switchCommand,
  useCommand,
  useLampLead,
  useSliderBesideLamp,
  usePaneSize,
  useStateStory,
  useTouchPx,
  wantsOn,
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
  const isBeside = useSliderBesideLamp();
  const touch = useTouchPx();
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
  const asked = askedNumber(command, LEVEL);
  const shown = draft ?? asked ?? reported;
  const dims = canDim(entity);

  const toggle = () => command.send(switchCommand(entityId, !wantsOn(command, on)));
  const dim = (value: number) => command.send(dimCommand(value));

  const isRow = isBeside && dims;
  const slider = (
    <Slider
      label={`${friendly} brightness`}
      value={reported}
      requested={asked}
      min={min}
      max={max}
      step={step}
      format={percent}
      pending={isPending(command, LEVEL)}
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
        meta={isRow ? undefined : story.held}
        word={isRow ? (shown > 0 ? percent(shown) : 'Off') : undefined}
        command={command}
        onClick={() => setOpen(true)}
        primary={
          <>
            <Lamp
              state={on ? 'on' : 'off'}
              level={dims}
              pending={isPending(command, POWER)}
              {...lampIcons(icon, entity)}
              color={lampColor(entity)}
              label={friendly}
              onPress={toggle}
            />
            {isRow ? (
              <div className="lamp-slider">{slider}</div>
            ) : dims && (shown > 0 || shown !== reported) ? (
              <Hero value={String(shown)} unit="%" requested={shown !== reported} lead={lead} />
            ) : (
              <StateWord text={on ? 'On' : 'Off'} words={['On', 'Off']} active={on} lead={lead} />
            )}
          </>
        }
        context={isRow ? undefined : <ContextLine>{story.line}</ContextLine>}
        // W has one row of 64px: the slider takes the place of the history.
        flex={cls === 'W' ? undefined : story.flex}
        attrs={cls === 'W' ? undefined : story.attrs}
        footerAtS="under"
        // Under the lamp of a short pane there are 32px, and a thumb that wanted the light
        // took hold of the handle instead. So for a finger it stands beside the lamp, or in
        // the details where that is too narrow.
        footer={!dims || (cls === 'S' && touch > 32) ? undefined : [slider, levels]}
      />
      {open && (
        <EntityDetailModal
          entityId={entityId}
          title={friendly}
          pill={on ? 'On' : 'Off'}
          command={command}
          onClose={() => setOpen(false)}
          controls={
            <>
              <Named
                name={dims ? 'Brightness' : 'Power'}
                aside={
                  <Switch
                    on={on}
                    requested={wantsOn(command, on)}
                    word={on ? 'On' : 'Off'}
                    label={friendly}
                    pending={isPending(command, POWER)}
                    onChange={toggle}
                  />
                }
              >
                {dims && slider}
              </Named>
              {dims && levels}
            </>
          }
        />
      )}
    </>
  );
};
