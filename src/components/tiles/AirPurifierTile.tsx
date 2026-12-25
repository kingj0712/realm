import { useState, type FC, type ReactNode } from 'react';
import { mdiFan, mdiFanOff } from '@mdi/js';
import { BaseTile } from './BaseTile';
import { MissingTile } from './MissingTile';
import { Named } from './Named';
import { FILTER_DUE, GRADE_WORDS, PM25_LIMITS, gradeOf } from './airQuality';
import { SPEED, fanPresetCommand, fanSpeedOf, hasSpeeds, turnSeconds } from './fan';
import { FanSlider } from './FanSlider';
import {
  DAY_MS,
  useEntity,
  useEntityDisplay,
  useHassEnv,
  useHistoryPoints,
  useHistorySummary,
} from '../../hass';
import { sentenceCase } from '../../format/stateText';
import type { HassEntity } from '../../types';
import { EntityDetailModal } from '../EntityDetailModal';
import {
  ContextLine,
  Hero,
  Lamp,
  Meter,
  PLOT_MIN,
  POWER,
  Segmented,
  StateWord,
  Stats,
  Switch,
  TrendSlot,
  askedText,
  evaluateThresholds,
  hasTrend,
  isPending,
  minSpanFor,
  rangeOf,
  readingOf,
  switchCommand,
  useCommand,
  useHeld,
  useLampLead,
  usePaneSize,
  usePaneValue,
  useRoomAfter,
  useRoomBeside,
  useRoomInRow,
  wantsOn,
  type Stat,
} from '../pane';

interface AirPurifierTileProps {
  label?: string;
  icon?: ReactNode;
  fanEntityId: string;
  pm1EntityId?: string;
  pm25EntityId: string;
  pm10EntityId?: string;
  filterLifeEntityId?: string;
}

const BUCKETS = 96;
const NONE: readonly never[] = [];
const percent = (v: number) => `${v}%`;

// "Auto at 50%", "Fan at 50%", "Purifier off".
function fanText(fan: HassEntity): string {
  if (fan.state === 'off') return 'Purifier off';
  const preset = fan.attributes.preset_mode;
  const mode = typeof preset === 'string' && preset ? sentenceCase(preset) : 'Fan';
  const speed = hasSpeeds(fan) ? fanSpeedOf(fan) : null;
  return speed == null ? mode : `${mode} at ${speed}%`;
}

// The air, and the machine that cleans it. The number and its word are the air; the
// lamp, the speed and the presets are the machine.
export const AirPurifierTile: FC<AirPurifierTileProps> = ({
  label = 'Air purifier',
  icon,
  fanEntityId,
  pm1EntityId,
  pm25EntityId,
  pm10EntityId,
  filterLifeEntityId,
}) => {
  const air = useEntityDisplay(pm25EntityId);
  const machine = useEntityDisplay(fanEntityId);
  const env = useHassEnv();
  const command = useCommand(fanEntityId);
  const lead = useLampLead();
  const { cls, w } = usePaneSize();
  const [draft, setDraft] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const extra = {
    pm1: useEntity(pm1EntityId ?? ''),
    pm10: useEntity(pm10EntityId ?? ''),
    filter: useEntity(filterLifeEntityId ?? ''),
  };
  const reading = air.missing ? null : readingOf(air.entity, env, 0);
  const points = useHistoryPoints(reading ? pm25EntityId : '', BUCKETS, DAY_MS);
  const day = useHistorySummary(reading ? pm25EntityId : '');
  const unit = reading?.unit ?? '';
  const roomForWord = useRoomAfter({ value: reading?.text ?? '', unit }, lead, GRADE_WORDS, hasTrend(points));

  const fan = machine.missing ? null : machine.entity;
  const grade = reading && gradeOf(reading.value);
  // With no number for the air the hero is its Off, and the line says since when.
  const { line: since } = useHeld(fan, NONE, env.locale);
  const resting = !reading && fan?.state === 'off' && since;
  const machineText =
    draft != null ? `Fan to ${percent(draft)}` : resting || (fan ? fanText(fan) : 'Purifier offline');
  const wordHere = cls !== 'S' && roomForWord;
  const line = wordHere || !grade ? machineText : `${grade}, ${lower(machineText)}`;
  const roomForTrend = useRoomBeside({ value: reading?.text ?? '', unit }, lead, 132, line);
  // The slider of a short wide pane takes 200px of its row.
  const roomForPlot = useRoomInRow(PLOT_MIN, 200);
  const wideEnough = usePaneValue((box) => box.w >= 264);

  if (!fan && !reading)
    return <MissingTile label={label} icon={icon} state={air.missing ?? machine.missing!} />;

  const on = fan != null && fan.state !== 'off';
  const status = reading ? evaluateThresholds(reading.value, PM25_LIMITS) : 'idle';

  // ---- the machine ----
  const toggle = () => command.send(switchCommand(fanEntityId, !wantsOn(command, on)));
  const slider = (named = false) =>
    fan &&
    hasSpeeds(fan) && (
      <FanSlider
        label={`${label} speed`}
        name={named ? undefined : 'Speed'}
        entity={fan}
        command={command}
        onDraft={setDraft}
      />
    );
  const presets =
    fan && Array.isArray(fan.attributes.preset_modes) ? fan.attributes.preset_modes.map(String) : [];
  const askedPreset = askedText(command, SPEED);
  const modes = (named = false) =>
    presets.length > 0 && (
      <Segmented
        label="Mode"
        options={presets.map((p) => ({ value: p, label: sentenceCase(p) }))}
        value={on && typeof fan?.attributes.preset_mode === 'string' ? fan.attributes.preset_mode : ''}
        requested={askedPreset}
        pending={askedPreset != null && isPending(command, SPEED)}
        showName={named}
        onSelect={(p) => command.send(fanPresetCommand(p))}
      />
    );

  // ---- the rest of the figures ----
  const number = (entity: HassEntity | null) => entity && readingOf(entity, env, 0);
  const figure = (name: string, entity: HassEntity | null): Stat[] => {
    const r = number(entity);
    return r ? [{ label: name, value: r.text, unit: r.unit }] : [];
  };
  const dust = [...figure('PM1', extra.pm1), ...figure('PM10', extra.pm10)];
  const filter = number(extra.filter);
  const due = filter != null && filter.value < FILTER_DUE;
  const meter = filter && (
    <Meter
      label="Filter"
      value={filter.value}
      text={filter.text}
      unit="%"
      thresholds={{ warn: { lt: FILTER_DUE } }}
    />
  );
  // Tall panes have a line for the filter, the others say it in the header.
  const tall = cls === 'T' || cls === 'XL';

  const rows = (cls === 'S' ? [] : cls === 'W' ? [slider()] : [slider(), modes()]).filter(Boolean);
  const trend = reading &&
    hasTrend(points) && {
      points,
      buckets: BUCKETS,
      windowMs: DAY_MS,
      format: reading.format,
      formatLimit: reading.formatLimit,
      thresholds: PM25_LIMITS,
      minSpan: minSpanFor(unit, reading.value),
      range: rangeOf(day, reading),
      zero: true,
    };
  return (
    <>
      <BaseTile
        entityId={pm25EntityId}
        label={label}
        status={status === 'warn' ? 'warn' : on ? 'info' : 'idle'}
        meta={!tall && filter ? `Filter ${filter.text}%` : undefined}
        advisory={due}
        command={command}
        onClick={() => setOpen(true)}
        primary={
          <>
            {fan && (
              <Lamp
                state={on ? 'on' : 'off'}
                pending={isPending(command, POWER)}
                icon={mdiFanOff}
                iconOn={mdiFan}
                turns={turnSeconds(fan && fanSpeedOf(fan))}
                label={label}
                onPress={toggle}
              />
            )}
            {reading ? (
              <Hero
                value={reading.text}
                shorter={reading.shorter}
                unit={w === 'narrow' ? '' : unit}
                lead={fan ? lead : 0}
              />
            ) : (
              <StateWord text={on ? 'On' : 'Off'} words={['On', 'Off']} active={on} lead={lead} />
            )}
            {wordHere && grade && <span className="grade">{grade}</span>}
          </>
        }
        context={<ContextLine>{line}</ContextLine>}
        micro={trend && roomForTrend && wideEnough ? <TrendSlot {...trend} micro /> : undefined}
        flex={trend && roomForPlot ? <TrendSlot {...trend} /> : undefined}
        flexAtXL="side"
        attrs={
          cls === 'XL' ? (
            <div className="purifier-figures">
              {dust.length > 0 && <Stats items={dust} as="rows" />}
              {meter}
            </div>
          ) : cls === 'T' ? (
            meter || undefined
          ) : cls === 'W' && dust.length > 0 ? (
            <Stats items={dust} />
          ) : undefined
        }
        footerRows={2}
        footer={rows.length === 0 ? undefined : rows}
      />
      {open && (
        <EntityDetailModal
          entityId={reading ? pm25EntityId : fanEntityId}
          title={label}
          pill={grade ?? undefined}
          command={command}
          onClose={() => setOpen(false)}
          controls={
            <>
              {fan && (
                <Named
                  name="Speed"
                  aside={
                    <Switch
                      on={on}
                      requested={wantsOn(command, on)}
                      word={on ? 'On' : 'Off'}
                      label={label}
                      onChange={toggle}
                      pending={isPending(command, POWER)}
                    />
                  }
                >
                  {slider(true)}
                </Named>
              )}
              {modes(true)}
              {dust.length > 0 && <Stats items={dust} as="cells" />}
              {meter}
            </>
          }
        />
      )}
    </>
  );
};

const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
