import { useState, type FC, type ReactNode } from 'react';
import { BaseTile } from './BaseTile';
import { MissingTile } from './MissingTile';
import { Named } from './Named';
import { ColorChart } from './ColorChart';
import {
  COLOR,
  askedNumbers,
  chartFor,
  colorCommand,
  colorName,
  readColor,
  readKelvin,
  skillsOf,
  whiteCommand,
  whiteName,
} from './lightColor';
import { useEntityDisplay } from '../../hass';
import { hsToRgb, kelvinToRgb, lampColor, type Hs } from '../../format/color';
import { EntityDetailModal } from '../EntityDetailModal';
import {
  ContextLine,
  Hero,
  LEVEL,
  Lamp,
  POWER,
  Slider,
  StateWord,
  Switch,
  askedNumber,
  askedText,
  brightnessOf,
  dimCommand,
  isPending,
  lampIcons,
  switchCommand,
  useCommand,
  useLampLead,
  useSliderBesideLamp,
  usePaneSize,
  usePaneValue,
  useStateStory,
  useTouchPx,
  wantsOn,
} from '../pane';
import { paneSizeFor } from '../../layout/paneSize';
import { footRows } from '../pane/fit';

interface ColorPickerTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
}

const percent = (value: number) => `${value}%`;
const kelvins = (value: number) => `${value} K`;
const UNUSED = 'Not in use';
const rgb = (color: readonly number[]) => `rgb(${color.join(', ')})`;

// The tracks show what is being chosen.
const track = (colors: ReadonlyArray<readonly number[]>) =>
  `linear-gradient(90deg, ${colors.map(rgb).join(', ')})`;
const HUES = track([0, 60, 120, 180, 240, 300, 360].map((hue) => hsToRgb(hue, 100)));
const strengths = (hue: number) => track([hsToRgb(hue, 0), hsToRgb(hue, 100)]);
const whites = (min: number, max: number) =>
  track([0, 0.25, 0.5, 0.75, 1].map((s) => kelvinToRgb(min + (max - min) * s)));

// A light with colors. How bright is the number, the lamp has the light's color, and
// the chart takes it to another one.
export const ColorPickerTile: FC<ColorPickerTileProps> = ({ entityId, label, icon }) => {
  const display = useEntityDisplay(entityId);
  const command = useCommand(entityId);
  const lead = useLampLead();
  const isRow = useSliderBesideLamp();
  const touch = useTouchPx();
  const { cls, w } = usePaneSize();
  const [level, setLevel] = useState<number | null>(null);
  const [tint, setTint] = useState<Hs | null>(null);
  const [warmth, setWarmth] = useState<number | null>(null);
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
  // Swatches across and down, none smaller than a press needs. In a short pane they
  // stand beside the number, if there is room.
  const chartSize = usePaneValue((box) => {
    const { cls: size, h } = paneSizeFor(box.w, box.h);
    const wide = size === 'L' || size === 'XL';
    const w =
      size === 'S'
        ? box.w - 24 - 128
        : size === 'W'
          ? box.w - 24 - 432
          : wide
            ? (box.w - 56) / 2
            : box.w - 24;
    const rowPx = Math.max(36, touch);
    const foot = h === 'tall' && !wide ? 16 + touch * 2 : 48;
    const tall = size === 'S' ? 0 : size === 'W' ? 64 : wide ? box.h - 48 : box.h - 48 - 76 - 16 - foot;
    const across = Math.min(8, Math.floor((w + 4) / rowPx));
    // Two of them are no choice of colors, and they squeeze the slider beside them.
    return (size === 'S' || size === 'W') && across < 4
      ? '0|0'
      : `${across}|${Math.max(1, Math.floor((tall + 4) / rowPx))}`;
  });
  const twoRows = usePaneValue((box) => footRows(box, 2, touch) === 2);
  const [columns, rowsDown] = chartSize.split('|').map(Number);

  const friendly = label ?? (display.entity?.attributes.friendly_name as string | undefined) ?? entityId;
  if (display.missing) return <MissingTile label={friendly} icon={icon} state={display.missing} />;
  const entity = display.entity;

  const { attributes } = entity;
  const on = entity.state !== 'off';
  const skills = skillsOf(attributes);
  const kelvin = on ? readKelvin(attributes) : null;
  const color = on ? readColor(attributes) : null;

  // ---- brightness ----
  const reported = brightnessOf(entity);
  const asked = askedNumber(command, LEVEL);
  const shown = level ?? asked ?? reported;
  const toggle = () => command.send(switchCommand(entityId, !wantsOn(command, on)));
  const stacked =
    twoRows && !(cls === 'S' || cls === 'W' || (cls === 'M' && skills.color)) && skills.white != null;
  const slider = (named = false) => (
    <Slider
      label={`${friendly} brightness`}
      name={named ? 'Level' : undefined}
      value={reported}
      requested={asked}
      format={percent}
      pending={isPending(command, LEVEL)}
      onDraft={setLevel}
      onCommit={(value) => command.send(dimCommand(value))}
    />
  );

  // ---- color ----
  const wantedColor = askedText(command, COLOR);
  const askedColor = askedNumbers(wantedColor, 'color') as Hs | null;
  const askedKelvin = askedNumbers(wantedColor, 'white')?.[0];
  const chart = (across: number, down: number) => (
    <ColorChart
      label={`${friendly} colors`}
      swatches={chartFor(skills, across, down)}
      columns={across}
      hs={kelvin == null ? (color?.hs ?? null) : null}
      kelvin={kelvin}
      requested={wantedColor}
      dim={!on}
      onPick={(swatch) => command.send(swatch.spec)}
    />
  );
  // Any color, for the details. A white has a hue nobody can see; start from red.
  const hs: Hs = askedColor ?? color?.hs ?? [0, 0];
  // The handles have to stand somewhere. A light that shows a color has no temperature
  // of white, and "4300 K" beside the name was made up.
  const colored = askedColor != null || tint != null || (color != null && kelvin == null);
  const whitened = askedKelvin != null || warmth != null || kelvin != null;
  const mix = tint ?? hs;
  const tune = (name: string, index: 0 | 1, background: string) => (
    <Named name={name}>
      <div className="color-slider">
        <Slider
          label={`${friendly} ${name.toLowerCase()}`}
          value={Math.round(color?.hs[index] ?? 0)}
          requested={askedColor?.[index]}
          max={index === 0 ? 359 : 100}
          format={(v) => (!colored ? UNUSED : index === 0 ? colorName([v, 100]) : percent(v))}
          track={background}
          pending={isPending(command, COLOR)}
          onDraft={(v) => setTint(v == null ? null : index === 0 ? [v, hs[1]] : [hs[0], v])}
          // At 0% every hue is white. Choosing one means wanting to see it.
          onCommit={(v) =>
            command.send(colorCommand(index === 0 ? [v, hs[1] < 10 ? 100 : hs[1]] : [hs[0], v]))
          }
        />
      </div>
    </Named>
  );
  const warm = (named = false) =>
    skills.white && (
      <div className="color-slider">
        <Slider
          label={`${friendly} white`}
          name={named ? 'White' : undefined}
          value={kelvin ?? Math.round((skills.white.min + skills.white.max) / 200) * 100}
          requested={askedKelvin}
          min={skills.white.min}
          max={skills.white.max}
          step={50}
          nudge={250}
          format={(v) => (whitened ? kelvins(v) : UNUSED)}
          track={whites(skills.white.min, skills.white.max)}
          pending={isPending(command, COLOR)}
          onDraft={setWarmth}
          onCommit={(value) => command.send(whiteCommand(value))}
        />
      </div>
    );

  // What it shows, or what is being picked, in words.
  const name = tint
    ? colorName(tint)
    : warmth != null
      ? `${whiteName(warmth)}, ${kelvins(warmth)}`
      : kelvin != null
        ? whiteName(kelvin)
        : color
          ? colorName(color.hs)
          : '';
  const line =
    name && tint == null && warmth == null
      ? `${name}, ${w === 'narrow' ? '' : 'on '}${lower(story.line)}`
      : name || story.line;

  const short = cls === 'S' || cls === 'W';
  // At M there is one block between the line and the slider: the chart, or the
  // whites of a light that has nothing else.
  // A short pane has one row for a finger, see SliderTile.
  const rows = cls === 'S' && touch > 32 ? [] : stacked ? [slider(true), warm(true)] : [slider()];
  const field = !short || (cls === 'W' && columns > 0) ? skills.color && chart(columns, rowsDown) : null;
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
              level
              pending={isPending(command, POWER)}
              {...lampIcons(icon, entity)}
              color={lampColor(entity)}
              label={friendly}
              onPress={toggle}
            />
            {isRow ? (
              <div className="lamp-slider">{slider()}</div>
            ) : shown > 0 || shown !== reported ? (
              <Hero value={String(shown)} unit="%" requested={shown !== reported} lead={lead} />
            ) : (
              <StateWord text={on ? 'On' : 'Off'} words={['On', 'Off']} active={on} lead={lead} />
            )}
            {cls === 'S' && !isRow && columns > 0 && chart(columns, 1)}
          </>
        }
        context={isRow ? undefined : <ContextLine>{line}</ContextLine>}
        flex={
          (cls === 'W' && field ? <div className="chart-line">{field}</div> : field) ||
          (short ? undefined : story.flex)
        }
        flexAtXL={field ? 'side' : 'under'}
        attrs={cls === 'M' || cls === 'T' || cls === 'W' ? undefined : story.attrs}
        footerAtS="under"
        footerRows={2}
        footer={rows.filter(Boolean)}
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
                name="Brightness"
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
                {slider()}
              </Named>
              {skills.color && tune('Color', 0, HUES)}
              {skills.color && tune('Strength', 1, strengths(mix[0]))}
              {skills.white && <Named name="White">{warm()}</Named>}
              <div className="color-chart-box">{chart(8, skills.color ? 3 : 1)}</div>
            </>
          }
        />
      )}
    </>
  );
};

const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
