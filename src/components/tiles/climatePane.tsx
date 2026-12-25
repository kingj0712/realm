import { useState, type FC, type ReactNode } from 'react';
import { mdiFire, mdiSnowflake } from '@mdi/js';
import { BaseTile } from './BaseTile';
import { SensorPlots } from '../SensorPlots';
import { MissingTile } from './MissingTile';
import { Named } from './Named';
import { ClimateDial, DIAL_LEAST, LEAD_L, dialSize } from './ClimateDial';
import { ClimateScale } from './ClimateScale';
import {
  SETPOINT,
  actionWord,
  askedRange,
  climateLine,
  fanModeCommand,
  modeCommand,
  presetCommand,
  rangeCommand,
  readClimate,
  setpointCommand,
  workOf,
  type Climate,
  type ClimateWork,
} from './climate';
import {
  DAY_MS,
  useEntity,
  useEntityDisplay,
  useHassEnv,
  useHistoryPoints,
  useHistorySummary,
} from '../../hass';
import { stateText } from '../../format/stateText';
import { formatNumber } from '../../format/value';
import { paneSizeFor, type PaneBox } from '../../layout/paneSize';
import { COL_GAP, LEAD_MIN, cellOf, footRows } from '../pane/fit';
import { EntityDetailModal } from '../EntityDetailModal';
import { Icon } from '../Icon';
import {
  Button,
  ContextLine,
  Hero,
  PLOT_MIN,
  Segmented,
  StateHistory,
  StateWord,
  Stats,
  Stepper,
  TrendSlot,
  askedNumber,
  askedText,
  buttonsWidth,
  dayStats,
  hasStateHistory,
  hasTrend,
  isKnownState,
  isPending,
  minSpanFor,
  rangeOf,
  readingOf,
  useCommand,
  useHeld,
  useListsFigures,
  usePaneSize,
  usePaneValue,
  useRoomBeside,
  useRoomFor,
  useRoomInRow,
  useSetpoint,
  useStateWindow,
  useTouchPx,
  type Setpoint,
  type Stat,
} from '../pane';

interface ClimatePaneProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
  step?: number;
  showMode?: boolean;
  showFan?: boolean;
  showPreset?: boolean;
  showHumidity?: boolean;
  showAction?: boolean;
  // A sensor with the room temperature. A climate entity keeps its temperature in
  // an attribute, and attributes have no history.
  historyId?: string;
}

const BUCKETS = 96;
const NOTHING: Climate = readClimate({ state: 'off', attributes: {} } as never);

// Entities that have shown a tenth of a degree. From then on they always get the
// decimal, or 68.5 becomes 69 and the number changes its width twice an hour.
const inTenths = new Set<string>();
function decimalsOf(key: string, ...values: Array<number | null>): number {
  if (values.some((v) => v != null && !Number.isInteger(v))) inTenths.add(key);
  return inTenths.has(key) ? 1 : 0;
}

// What `n` rows of controls take from the slot over them. The same sum as footPx.
const rowsPx = (n: number, touch: number) => (n === 0 ? 0 : 16 + n * touch + (touch > 32 ? 0 : (n - 1) * 8));

// The width the controls get: at L they stand beside the picture, at XL in the left
// one of two cells.
function controlsPx(box: PaneBox): number {
  const { cls } = paneSizeFor(box.w, box.h);
  if (cls === 'W') return box.w - 24 - LEAD_MIN - COL_GAP;
  return cls === 'L' ? LEAD_L : cls === 'XL' ? cellOf(box) : box.w - 24;
}
// Two buttons, the number between them, and the gaps.
const stepperWidth = (touch: number) => 2 * (touch > 32 ? 40 : 32) + 16 + 56;

const GLYPHS = { heat: mdiFire, cool: mdiSnowflake } as const;
// The one place a mode has a color (spec 6.1): amber for heat, sky for cool.
const WorkGlyph: FC<{ work: ClimateWork; size?: number }> = ({ work, size = 14 }) =>
  work && (
    <span className={`climate-glyph climate-glyph--${work}`}>
      <Icon path={GLYPHS[work]} size={size} />
    </span>
  );

const wordOf = (mode: string) => stateText('climate', mode);
const options = (values: readonly string[]) => values.map((value) => ({ value, label: wordOf(value) }));

// A thermostat (spec 7.6): the room is the hero, the setpoint between its two
// buttons is the control, mode and fan are a button each. Presets are set once a
// week and are in the details. SetpointTile and ClimateThermostatTile are both
// this, one of them with fewer controls.
export const ClimatePane: FC<ClimatePaneProps> = ({
  entityId,
  label,
  icon,
  step,
  showMode = true,
  showFan = true,
  showPreset = true,
  showHumidity = true,
  showAction = true,
  historyId = '',
}) => {
  const display = useEntityDisplay(entityId);
  const env = useHassEnv();
  const { locale } = env;
  const command = useCommand(entityId);
  const { cls } = usePaneSize();
  const touch = useTouchPx();
  const [open, setOpen] = useState(false);

  const c = display.missing ? NOTHING : readClimate(display.entity, step);
  const degrees = (key: string, value: number, ...others: Array<number | null>) =>
    formatNumber(value, decimalsOf(`${entityId}|${key}`, value, ...others), locale);
  const pending = isPending(command, SETPOINT);

  const single = useSetpoint({
    value: c.target ?? 0,
    requested: askedNumber(command, SETPOINT),
    min: c.min,
    max: c.max,
    step: c.step,
    onCommit: (value) => command.send(setpointCommand(value, c.step)),
  });
  const [askedLow, askedHigh] = askedRange(askedText(command, SETPOINT));
  const low = useSetpoint({
    value: c.range?.low ?? 0,
    requested: askedLow,
    min: c.min,
    // They may not cross. One step is the least the two ever stand apart.
    max: (askedHigh ?? c.range?.high ?? 0) - c.step,
    step: c.step,
    onCommit: (value) => command.send(rangeCommand(value, askedHigh ?? c.range!.high, c.step)),
  });
  const high = useSetpoint({
    value: c.range?.high ?? 0,
    requested: askedHigh,
    min: (askedLow ?? c.range?.low ?? 0) + c.step,
    max: c.max,
    step: c.step,
    onCommit: (value) => command.send(rangeCommand(askedLow ?? c.range!.low, value, c.step)),
  });

  const sensor = useEntity(historyId);
  const points = useHistoryPoints(historyId, BUCKETS, DAY_MS);
  const day = useHistorySummary(historyId);

  // Without a room sensor of its own the setpoint is all there is to show, and
  // then it is the hero.
  const roomText = c.current == null ? null : degrees('room', c.current);
  const targetText = degrees('target', single.value, c.step);
  // With neither (an air conditioner that is off, one with no sensor in Heat/Cool)
  // there is no number at all, and a zero would be a freezing room. The mode is the
  // hero then, and how long it has been in it the line.
  const wordy = roomText == null && c.target == null;
  const word = wordOf(c.mode);
  const heroText = roomText ?? targetText;
  const hero = wordy ? { words: [word, ...c.modes.map(wordOf)] } : { value: heroText, unit: c.unit };
  const changed = wordy ? display.entity : null;
  const modes = useStateWindow(changed?.entity_id ?? '');
  const { line: since } = useHeld(changed, modes, locale);
  const stepperPx = stepperWidth(touch);
  // MODE HEAT and FAN CIRCULATE side by side; two steppers of a range too.
  const halves = usePaneValue(
    (box) => controlsPx(box) >= Math.max(272, cls === 'W' ? 2 * stepperPx + 16 : 0),
  );
  // Where there is no room for the two steppers of a range, one button has both
  // numbers and opens the details, where the steppers are. One of the two alone would
  // not say which it is, and in one row the plus of the heating lay on the minus of the
  // cooling.
  const roomForBoth = useRoomFor(0, 2);
  const split = cls !== 'S' && (halves || (cls !== 'W' && roomForBoth));
  const both = c.range && {
    low: degrees('target', askedLow ?? c.range.low, c.step, c.range.high),
    high: degrees('target', askedHigh ?? c.range.high, c.step),
  };
  const rangeText = both ? `Heat ${both.low}, cool ${both.high}` : '';
  const doing = showAction ? climateLine(c, (v) => degrees('gap', v, c.current, c.target)) : word;
  // The hero has said the mode.
  const line = !wordy ? doing : c.action && showAction && c.mode !== 'off' ? doing : since;
  // The glyph in front of the line is as wide as three digits.
  const beside = useRoomBeside(hero, 0, both ? buttonsWidth([rangeText]) : stepperPx, `${line}000`);
  // Where the buttons have taken the line's place, it moves up beside the number.
  const lineBeside = useRoomBeside(hero, 0, line.length * 6 + 18);
  const roomForScale = useRoomFor(32, 1);
  const roomForPlot = useRoomInRow(PLOT_MIN, stepperPx);
  // The figures of the day beside the trend, or its low and high in its foot.
  const lists = useListsFigures(1);
  // Rows of controls that stand under each other in this pane.
  const down = usePaneValue((box) => footRows(box, 3, touch));
  const hasMode = showMode && c.modes.length > 1;
  const hasFan = showFan && c.fanModes.length > 1;
  // What stands under the dial at T: mode and fan, and the two steppers of a range.
  const each = halves ? 1 : 2;
  const under = (hasMode && hasFan ? each : hasMode || hasFan ? 1 : 0) + (c.range ? each : 0);
  const size = usePaneValue((box) => dialSize(box, rowsPx(under, touch)));

  const friendly = label ?? (display.entity?.attributes.friendly_name as string | undefined) ?? entityId;
  if (display.missing) return <MissingTile label={friendly} icon={icon} state={display.missing} />;

  // ---- controls ----
  const settable = c.target != null;
  const stepperOf = (name: string, setpoint: Setpoint, text: string | undefined) => (
    <Stepper
      key={name}
      label={`${friendly} ${name}`}
      setpoint={setpoint}
      text={text}
      unit={c.unit}
      pending={pending}
    />
  );
  const stepper = settable && stepperOf('target', single, roomText == null ? undefined : targetText);
  // The lower one of the two first: left, or on top.
  const steppers = [
    { name: 'heat to', setpoint: low },
    { name: 'cool to', setpoint: high },
  ].map(({ name, setpoint }) => stepperOf(name, setpoint, degrees('target', setpoint.value, c.step)));
  const setters: ReactNode[] = !both
    ? [stepper]
    : !split
      ? [
          <Button
            label={rangeText}
            name={`${friendly}, heat to ${both.low}, cool to ${both.high}, change`}
            asked={askedLow != null}
            pending={pending}
            onPress={() => setOpen(true)}
          />,
        ]
      : halves
        ? [<div className="climate-range">{steppers}</div>]
        : [...steppers].reverse();

  const choice = (
    topic: 'mode' | 'fan' | 'preset',
    name: string,
    values: readonly string[],
    value: string,
    send: (value: string) => void,
    showName = false,
  ) => {
    return (
      <Segmented
        key={topic}
        label={name}
        options={options(values)}
        value={value}
        requested={askedText(command, topic)}
        pending={isPending(command, topic)}
        showName={showName}
        onSelect={send}
      />
    );
  };
  const mode = (named = false) =>
    c.modes.length > 1 && choice('mode', 'Mode', c.modes, c.mode, (v) => command.send(modeCommand(v)), named);
  const fan = (named = false) =>
    c.fanModes.length > 1 &&
    choice('fan', 'Fan', c.fanModes, c.fanMode, (v) => command.send(fanModeCommand(v)), named);
  const preset = (named = false) =>
    c.presets.length > 1 &&
    choice('preset', 'Preset', c.presets, c.preset, (v) => command.send(presetCommand(v)), named);

  const modeHere = hasMode && mode();
  const fanHere = hasFan && fan();
  const pair = modeHere && fanHere && halves ? [<>{[modeHere, fanHere]}</>] : [modeHere, fanHere];

  // ---- what stands beside or over them ----
  const reading = sensor && readingOf(sensor, env);
  const stats = reading ? dayStats(day, reading, locale, false) : [];
  // At T the trend needs the height the figures would take.
  const listed = stats.length > 0 && lists && cls !== 'T';
  const trend = reading && hasTrend(points) && roomForPlot && (
    <TrendSlot
      points={points}
      buckets={BUCKETS}
      windowMs={DAY_MS}
      format={reading.format}
      formatLimit={reading.formatLimit}
      minSpan={minSpanFor(reading.unit, reading.value)}
      setpoint={c.mode === 'off' ? undefined : c.target}
      range={listed ? undefined : rangeOf(day, reading)}
    />
  );
  const plain = (v: number) => formatNumber(v, Number.isInteger(v) ? 0 : 1, locale);
  const known = settable || c.range != null;
  // With no history to draw, the thermostat itself is the picture. Its number is
  // the setpoint, so the buttons move in under it.
  const wide = cls === 'L' || cls === 'XL';
  const tall = wide || cls === 'T';
  const dialed = !trend && known && tall && size >= DIAL_LEAST;
  const tight = cls === 'S' && !beside && (settable || both != null);

  let rows: ReactNode[];
  if (cls === 'S' || cls === 'W') rows = [setters[0]];
  else
    rows = [...(dialed && settable ? [] : setters), ...pair, wide && !trend && showPreset ? preset() : null];
  const footer = rows.filter(Boolean);

  let flex: ReactNode = trend || undefined;
  if (!trend && cls === 'W' && !c.range && (modeHere || roomForPlot)) {
    flex = <div className="flex-control">{modeHere || <ClimateScale climate={c} format={plain} />}</div>;
  }
  if (dialed) {
    flex = (
      <ClimateDial
        climate={c}
        format={plain}
        target={settable ? targetText : undefined}
        asked={single.asked}
        controls={settable && stepperOf('target', single, undefined)}
        size={size}
      />
    );
  } else if (!trend && known && (tall || (cls === 'M' && footer.length < 2 && roomForScale))) {
    flex = <ClimateScale climate={c} format={plain} />;
  }

  // With a finger one row of controls stands under the hero of an L pane, and the other
  // column has a scale and 150px of nothing. The rows that did not fit go there.
  const spare =
    footer.length > down
      ? [...(down < setters.length + 1 ? [modeHere, fanHere] : []), showPreset && preset()]
      : [];
  const spill = cls === 'L' && flex && !dialed ? spare.filter(Boolean).slice(0, trend ? 1 : 2) : [];
  if (spill.length > 0) {
    flex = (
      <div className={`climate-side${both ? '' : ' climate-side--even'}`}>
        {flex}
        <div className="climate-side__rows" onClick={(e) => e.stopPropagation()}>
          {spill.map((row, i) => (
            <div key={i} className="tile__foot-row">
              {row}
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Nothing to set and nothing to read: when it ran is what there is to show.
  const historic = !flex && wordy && !known && cls !== 'M' && modes.length > 1 && hasStateHistory(modes);
  if (historic) {
    const running = (state: string) => state !== 'off';
    flex = (
      <StateHistory
        segments={modes}
        tone={(state) => (!isKnownState(state) ? 'gap' : running(state) ? 'active' : 'rest')}
        word={wordOf}
        stats={[]}
      />
    );
  }

  const work = showAction ? workOf(c) : null;
  return (
    <>
      <BaseTile
        entityId={entityId}
        label={friendly}
        icon={icon}
        status={work ? 'info' : 'idle'}
        meta={showHumidity && c.humidity != null ? `Humidity ${Math.round(c.humidity)}%` : undefined}
        command={command}
        onClick={() => setOpen(true)}
        primary={
          <>
            {wordy ? (
              <StateWord text={word} words={hero.words} active={c.mode !== 'off'} />
            ) : (
              <Hero value={heroText} unit={c.unit} requested={roomText == null && single.asked} />
            )}
            {/* The line below has given its place to the buttons. */}
            {tight && lineBeside ? (
              <span className="climate-aside climate-line">
                <WorkGlyph work={work} />
                <ContextLine>{line}</ContextLine>
              </span>
            ) : (
              tight &&
              work && (
                <span className="climate-aside">
                  <span className="sr-only">{line}</span>
                  <WorkGlyph work={work} size={20} />
                </span>
              )
            )}
          </>
        }
        context={
          <div className="climate-line">
            <WorkGlyph work={work} />
            <ContextLine>{line}</ContextLine>
          </div>
        }
        flex={flex}
        // A week beside the list of its changes wants the whole width.
        flexAtXL={historic ? 'under' : 'side'}
        attrs={trend && listed ? <Stats items={stats} as={cls === 'W' ? 'cells' : 'rows'} /> : undefined}
        footerAtS={tight ? 'under' : 'beside'}
        footerRows={3}
        footer={footer.length > 0 ? footer : undefined}
      />
      {open && (
        <EntityDetailModal
          entityId={entityId}
          title={friendly}
          pill={c.action ? actionWord(c.action) : word}
          command={command}
          onClose={() => setOpen(false)}
          controls={
            <>
              <Stats items={figures(c, roomText)} as="cells" />
              {stepper && <Named name="Target">{stepper}</Named>}
              {both && (
                <Named name="Heat to, cool to">
                  <div className="climate-range">{steppers}</div>
                </Named>
              )}
              {mode(true)}
              {fan(true)}
              {preset(true)}
            </>
          }
        >
          {historyId ? <SensorPlots sensors={[{ entityId: historyId }]} /> : undefined}
        </EntityDetailModal>
      )}
    </>
  );
};

// The readings, for the top of the details.
function figures(c: Climate, room: string | null): Stat[] {
  const out: Stat[] = [];
  if (room != null) out.push({ label: 'Room', value: room, unit: c.unit });
  if (c.humidity != null) out.push({ label: 'Humidity', value: String(Math.round(c.humidity)), unit: '%' });
  return out;
}
