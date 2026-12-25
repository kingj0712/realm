import { useState, type FC, type ReactNode } from 'react';
import { mdiFan, mdiFanOff, mdiLightbulb, mdiLightbulbOutline } from '@mdi/js';
import { BaseTile } from './BaseTile';
import { MissingTile } from './MissingTile';
import { Named } from './Named';
import { DAY_MS, useEntityDisplay, useHassEnv, type EntityDisplayState } from '../../hass';
import { lampColor } from '../../format/color';
import { sentenceCase } from '../../format/stateText';
import type { HassEntity } from '../../types';
import { EntityDetailModal } from '../EntityDetailModal';
import { StateDetail } from '../StateDetail';
import {
  DIRECTION,
  SPEED,
  directionCommand,
  fanPresetCommand,
  fanSpeedOf,
  hasSpeeds,
  turnSeconds,
} from './fan';
import { FanSlider } from './FanSlider';
import {
  ContextLine,
  Hero,
  LEVEL,
  Lamp,
  POWER,
  Segmented,
  Slider,
  StateDays,
  StateStrip,
  StateWord,
  Switch,
  askedNumber,
  askedText,
  brightnessOf,
  dimCommand,
  hasStateHistory,
  isKnownState,
  isPending,
  switchCommand,
  useCommand,
  useHeld,
  useLampLead,
  usePaneSize,
  usePaneValue,
  useStateWindow,
  useTouchPx,
  wantsOn,
  type Command,
  type StripTone,
} from '../pane';

interface LightFanTileProps {
  label?: string;
  icon?: ReactNode;
  lightEntityId: string;
  fanEntityId: string;
}

const percent = (value: number) => `${value}%`;
const tone = (state: string): StripTone =>
  !isKnownState(state) ? 'gap' : state === 'off' ? 'rest' : 'active';

const KINDS = {
  light: {
    name: 'Light',
    icons: { icon: mdiLightbulbOutline, iconOn: mdiLightbulb },
    topic: LEVEL,
    levelOf: brightnessOf,
    // A bulb that can only be on or off says so.
    dims: ({ attributes: a }: HassEntity) =>
      !Array.isArray(a.supported_color_modes) || a.supported_color_modes.some((mode) => mode !== 'onoff'),
  },
  fan: {
    name: 'Fan',
    icons: { icon: mdiFanOff, iconOn: mdiFan },
    topic: SPEED,
    levelOf: fanSpeedOf,
    dims: hasSpeeds,
  },
} as const;

interface Half {
  display: EntityDisplayState;
  command: Command;
  lamp: ReactNode;
  // The number, or the word.
  readout: ReactNode;
  // The same in the small type that fits under a lamp in half a phone.
  small: string;
  line: string;
  history: ReactNode;
  slider: ReactNode;
  toggle: ReactNode;
  done: boolean;
}

// One of the two devices, and everything the pane shows of it. `room` is what the
// half has to itself in px.
function useHalf(entityId: string, kind: keyof typeof KINDS, owner: string, room: number): Half {
  const k = KINDS[kind];
  const display = useEntityDisplay(entityId);
  const command = useCommand(entityId);
  const { locale } = useHassEnv();
  const { h } = usePaneSize();
  const lead = useLampLead();
  // The hero works out its size from the whole pane. The other half counts as
  // something that stands in front of it. 4px to spare: the arithmetic takes a
  // percent sign for a letter, and here that is what it comes down to.
  const inFront = usePaneValue((box) => box.w - 24 - room) + lead + 4;
  const [draft, setDraft] = useState<number | null>(null);
  const entity = display.missing ? null : display.entity;
  const segments = useStateWindow(entity ? entityId : '');
  const { held, line } = useHeld(entity, segments, locale);
  const name = `${owner} ${k.name.toLowerCase()}`;

  if (!entity) {
    return {
      display,
      command,
      lamp: <Lamp state="unavailable" {...k.icons} label={name} />,
      readout: <Hero value="--" muted lead={inFront} />,
      small: '--',
      line: `${k.name} ${(display.missing?.pill ?? 'offline').toLowerCase()}`,
      history: null,
      slider: null,
      toggle: null,
      done: false,
    };
  }

  const on = entity.state !== 'off';
  const dims = k.dims(entity);
  const reported = k.levelOf(entity);
  const asked = askedNumber(command, k.topic);
  const shown = draft ?? asked ?? reported;
  const pending = isPending(command, POWER);
  const toggle = () => command.send(switchCommand(entityId, !wantsOn(command, on)));
  // Null: a fan a preset runs. It is on, and that is all there is to say.
  const number = dims && shown != null && (shown > 0 || shown !== reported);
  const word = on ? 'On' : 'Off';
  const known = hasStateHistory(segments);
  return {
    display,
    command,
    lamp: (
      <Lamp
        state={on ? 'on' : 'off'}
        level={dims}
        pending={pending}
        {...k.icons}
        color={kind === 'light' ? lampColor(entity) : undefined}
        turns={kind === 'fan' ? turnSeconds(reported) : undefined}
        label={name}
        onPress={toggle}
      />
    ),
    readout: number ? (
      <Hero value={String(shown)} unit="%" requested={shown !== reported} lead={inFront} />
    ) : (
      <StateWord text={word} words={['On', 'Off']} active={on} lead={inFront} />
    ),
    small: number ? percent(shown) : word,
    line:
      command.reason ??
      command.says ??
      (room < 136 ? `${k.name}, ${held}` : `${k.name} ${line.charAt(0).toLowerCase()}${line.slice(1)}`),
    history: !known ? null : h === 'tall' ? (
      <StateDays segments={segments} tone={tone} days={7} />
    ) : (
      <StateStrip segments={segments} windowMs={DAY_MS} tone={tone} />
    ),
    slider: !dims ? null : kind === 'fan' ? (
      <FanSlider label={`${name} speed`} entity={entity} command={command} onDraft={setDraft} />
    ) : (
      <Slider
        label={`${name} brightness`}
        value={brightnessOf(entity)}
        requested={asked}
        format={percent}
        pending={isPending(command, LEVEL)}
        onDraft={setDraft}
        onCommit={(value) => command.send(dimCommand(value))}
      />
    ),
    toggle: (
      <Switch
        on={on}
        requested={wantsOn(command, on)}
        word={word}
        label={name}
        pending={pending}
        onChange={toggle}
      />
    ),
    done: command.phase === 'confirmed',
  };
}

const Lead: FC<{ half: Half; children?: ReactNode }> = ({ half, children }) => (
  <div className={`tile__primary duo__lead${half.done ? ' is-done' : ''}`}>
    {half.lamp}
    {half.readout}
    {children}
  </div>
);

// A ceiling fan with a light in it: two devices, two of everything, side by side.
// Each half is a small pane of its own, and each control stands under the state it
// changes.
export const LightFanTile: FC<LightFanTileProps> = ({
  label = 'Light + fan',
  icon,
  lightEntityId,
  fanEntityId,
}) => {
  const { cls, w } = usePaneSize();
  const [open, setOpen] = useState(false);
  // Half the pane less its insets and the split. In steps, so a drag of the pane
  // does not draw it again for every px.
  // In half a phone the two stand over each other, from regular height up.
  const { h } = usePaneSize();
  const slim = w === 'narrow';
  const stacked = slim && h !== 'short';
  const room = usePaneValue((box) => (stacked ? box.w - 24 : Math.floor((box.w - 24 - 32) / 8) * 4));
  // What a low pane, or one for a finger, has no height for is left out.
  const touch = useTouchPx();
  const roomForHistory = usePaneValue((box) => box.h - 48 >= 64 + 16 + 28 + 8 + touch);
  const roomForLines = usePaneValue((box) => !stacked || box.h - 48 >= 2 * 64 + 16);
  const roomForSliders = usePaneValue((box) => !stacked || box.h - 48 >= 2 * (44 + touch) + 16);
  const light = useHalf(lightEntityId, 'light', label, room);
  const fan = useHalf(fanEntityId, 'fan', label, room);
  const halves = [light, fan];

  if (light.display.missing && fan.display.missing) {
    return <MissingTile label={label} icon={icon} state={light.display.missing} />;
  }

  // The frame shows that something is out. Which of the two, and why, is said in
  // its own half.
  const busy = halves.find((h) => h.command.phase !== 'idle')?.command;
  const both = (render: (half: Half) => ReactNode, className = '') => (
    <div className={`duo ${className}`}>
      {halves.map((half, i) => (
        <div key={i} className="duo__half">
          {render(half)}
        </div>
      ))}
    </div>
  );
  const fanEntity = fan.display.missing ? null : fan.display.entity;
  return (
    <>
      <BaseTile
        label={label}
        status={halves.some((h) => !h.display.missing && h.display.entity.state !== 'off') ? 'info' : 'idle'}
        command={{ phase: busy?.phase ?? 'idle' }}
        onClick={() => setOpen(true)}
        primary={both((half) =>
          slim ? (
            <div className="tile__primary duo__lead">{half.lamp}</div>
          ) : (
            <Lead half={half}>{cls === 'W' && <div className="duo__beside">{half.slider}</div>}</Lead>
          ),
        )}
        context={both((half) => (
          <ContextLine>{slim ? half.small : half.line}</ContextLine>
        ))}
        visual={both(
          (half) => (
            <>
              <Lead half={half} />
              {/* Two of them over each other have a line each only when it is all there
                  is, or when there is height for everything. */}
              {(!stacked || h === 'tall' || (!roomForSliders && roomForLines)) && (
                <div className="tile__context">
                  <ContextLine>{half.line}</ContextLine>
                </div>
              )}
              {!slim && roomForHistory && half.history && <div className="duo__history">{half.history}</div>}
              {/* Kept empty for a fan without speeds, so the two histories line up. */}
              {roomForSliders && (half.slider || (!stacked && halves.some((h) => h.slider))) && (
                <div className="duo__control" onClick={(e) => e.stopPropagation()}>
                  {half.slider}
                </div>
              )}
            </>
          ),
          stacked ? 'duo--stacked' : 'duo--tall',
        )}
      />
      {open && (
        <EntityDetailModal
          entityId={light.display.missing ? fanEntityId : lightEntityId}
          title={label}
          onClose={() => setOpen(false)}
          controls={
            <>
              {halves.map((half, i) => (
                <Named key={i} name={i === 0 ? 'Light' : 'Fan'} aside={half.toggle}>
                  {half.slider}
                </Named>
              ))}
              {fanEntity && <FanExtras entity={fanEntity} command={fan.command} />}
            </>
          }
        >
          {halves.map(
            (half, i) => !half.display.missing && <StateDetail key={i} entity={half.display.entity} />,
          )}
        </EntityDetailModal>
      )}
    </>
  );
};

// What a fan has besides a speed. Set once a season, so only in the details.
const FanExtras: FC<{ entity: HassEntity; command: Command }> = ({ entity, command }) => {
  const { direction, preset_mode: preset, preset_modes: presets } = entity.attributes;
  return (
    <>
      {Array.isArray(presets) && presets.length > 0 && (
        <Segmented
          label="Preset"
          showName
          options={presets.map((p) => ({ value: String(p), label: sentenceCase(String(p)) }))}
          value={typeof preset === 'string' ? preset : ''}
          requested={askedText(command, SPEED)}
          pending={isPending(command, SPEED) && askedText(command, SPEED) != null}
          onSelect={(p) => command.send(fanPresetCommand(p))}
        />
      )}
      {typeof direction === 'string' && (
        <Segmented
          label="Direction"
          showName
          options={[
            { value: 'forward', label: 'Forward' },
            { value: 'reverse', label: 'Reverse' },
          ]}
          value={direction}
          requested={askedText(command, DIRECTION)}
          pending={isPending(command, DIRECTION)}
          onSelect={(d) => command.send(directionCommand(d))}
        />
      )}
    </>
  );
};
