import type { ReactNode } from 'react';
import {
  StatusTile,
  ValueTile,
  ToggleTile,
  SetpointTile,
  AlarmTile,
  TankTile,
  BarTile,
  ButtonTile,
  GaugeTile,
  DonutTile,
  SparklineTile,
  MultiMetricTile,
  StatusListTile,
  AreaListTile,
  SliderTile,
  ClockTile,
  PlotTile,
  WeatherTile,
  CameraTile,
  EnergyFlowTile,
  MediaPlayerTile,
  ColorPickerTile,
  CalendarTile,
  TodoListTile,
  PersonTile,
  PresenceListTile,
  SceneButtonTile,
  NotificationFeedTile,
  WindCompassTile,
  SunMoonTile,
  HeatmapTile,
  NetworkTile,
  ServerStatsTile,
  VacuumTile,
  BeehiveTile,
  IrrigationTile,
  TrashScheduleTile,
  GeneratorTile,
  MailboxTile,
  TimerTile,
  HVACScheduleTile,
  HistoryBarsTile,
  ClimateThermostatTile,
  AirPurifierTile,
  LightFanTile,
  CurtainTile,
  NASTile,
  SpeedTestTile,
  StarlinkTile,
  UDMTile,
  VehicleTile,
  LaundryTile,
  SankeyTile,
  CountdownTile,
  WeatherRadarTile,
  ApplianceTile,
  HomelabTile,
  BlindsTile,
  WeeklyDigestTile,
  HeaderTile,
  type AreaCell,
  type AreaRow,
} from '../components/tiles';
import { Icon } from '../components/Icon';
import type { Ask } from '../components/pane';
import { SIZE, type PropDescriptor, type TileMeta } from './types';
import { resolveIcon } from './iconLookup';

// Wrap icon name → React element (the only non-serializable prop on tiles).
function iconEl(name: unknown): ReactNode {
  if (typeof name !== 'string') return undefined;
  const path = resolveIcon(name);
  return path ? <Icon path={path} /> : undefined;
}

const isRecord = (row: unknown): row is Record<string, unknown> =>
  typeof row === 'object' && row !== null && !Array.isArray(row);

// The props with nothing but rows in their lists. In a file that somebody has edited by hand
// there can be an empty one, and a list has no use for it. The same object when all is well.
function withSoundRows({ schema }: TileMeta, props: Record<string, unknown>): Record<string, unknown> {
  let sound = props;
  for (const [prop, { kind, rowKind }] of Object.entries(schema)) {
    const rows = props[prop];
    if (kind !== 'rows' || !Array.isArray(rows)) continue;
    // A person, or something to watch, is an id and nothing else.
    const isRow =
      rowKind === 'people' || rowKind === 'watched' ? (r: unknown) => typeof r === 'string' : isRecord;
    if (!rows.every(isRow)) sound = { ...sound, [prop]: rows.filter(isRow) };
  }
  return sound;
}

// Helper for cells inside AreaListTile rows: resolve icon strings to JSX.
function resolveAreaCells(cells: unknown): AreaCell[] {
  if (!Array.isArray(cells)) return [];
  return cells.filter(isRecord).map((c) => {
    const cell = { ...c };
    if (typeof cell.icon === 'string') {
      const path = resolveIcon(cell.icon as string);
      cell.icon = path ? <Icon path={path} size={14} /> : undefined;
    }
    return cell as unknown as AreaCell;
  });
}

function resolveAreaRows(rows: unknown): AreaRow[] {
  if (!Array.isArray(rows)) return [];
  return rows
    .filter(isRecord)
    .map((row) => ({ label: row.label as string | undefined, cells: resolveAreaCells(row.cells) }));
}

// Fields that many types have. A field that says how it is when nobody says anything saves
// somebody from filling it in.
const NAME: PropDescriptor = { kind: 'string', label: 'Name', optional: true };
const ICON: PropDescriptor = { kind: 'icon', label: 'Icon', optional: true };
const DECIMALS: PropDescriptor = {
  kind: 'number',
  label: 'Decimals',
  empty: 'As Home Assistant',
  optional: true,
};
const LIMITS: PropDescriptor = { kind: 'limits', label: 'Limits', optional: true };
const LOWEST: PropDescriptor = { kind: 'number', label: 'Lowest', optional: true };
const HIGHEST: PropDescriptor = { kind: 'number', label: 'Highest', optional: true };
const WARN_BELOW: PropDescriptor = { kind: 'number', label: 'Warn below', unit: '%', optional: true };
const ALARM_BELOW: PropDescriptor = { kind: 'number', label: 'Alarm below', unit: '%', optional: true };
const POINTS: PropDescriptor = {
  kind: 'number',
  label: 'Points in the line',
  empty: 'Automatic',
  optional: true,
};
const DOWNLOAD: PropDescriptor = { kind: 'entity', label: 'Download speed', optional: true };
const UPLOAD: PropDescriptor = { kind: 'entity', label: 'Upload speed', optional: true };
const PING: PropDescriptor = { kind: 'entity', label: 'Ping', optional: true };
const shown = (label: string): PropDescriptor => ({ kind: 'boolean', label, on: true, optional: true });
// Left empty it asks where a press is hard to take back (pane/guard.ts).
const ASK: PropDescriptor = {
  kind: 'select',
  label: 'Ask before it acts',
  empty: 'When it is hard to take back',
  note: 'By itself it asks before it unlocks, opens a garage or a gate, or starts something.',
  optional: true,
  options: [
    { value: 'always', label: 'Always' },
    { value: 'never', label: 'Never' },
  ],
};

type Renderer = (props: Record<string, unknown>) => ReactNode;

export interface TileRegistryEntry extends TileMeta {
  render: Renderer;
}

// All registered tile types. defaultProps fills new instances; schema drives the panel.
//
// Default sizes. Notes to self:
//   - Every type's defaultColSpan / defaultRowSpan is a size class from SIZE in
//     types.ts (S 3x4, M 3x8, T 3x12, W 6x4, L 6x8, XL 6x12, HEADER 12x2).
//     Always set both from the SAME class.
//   - The class is the smallest one the type's default content fills, and the
//     chart or the drawing counts as content where it is the point of the pane
//     (Network, SpeedTest, HistoryBars are M though they work at S). The list is
//     the last column of the table in docs/design/pane-evaluation.md 7.10.
//   - A list starts at the class its default rows fill, and the user grows it when
//     adding rows: PresenceList is S (two faces), StatusList M (four doors),
//     Irrigation M (two zones and their switches).
//   - Only new panes use these. Saved layouts and the templates in
//     sampleLayouts.ts carry their own sizes.
export const TILE_REGISTRY: TileRegistryEntry[] = [
  // ---- single-entity value tiles -----------------------------------------
  {
    type: 'ValueTile',
    name: 'Value',
    description: 'One number, big, and how its day went.',
    defaultColSpan: SIZE.S.w,
    defaultRowSpan: SIZE.S.h,
    defaultProps: { entityId: 'sensor.outdoor_temperature', icon: 'mdiThermometer' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity' },
      label: NAME,
      icon: ICON,
      precision: DECIMALS,
      thresholds: LIMITS,
    },
    render: (p) => (
      <ValueTile
        entityId={p.entityId as string}
        label={p.label as string | undefined}
        precision={p.precision as number | undefined}
        thresholds={p.thresholds as never}
        icon={iconEl(p.icon)}
      />
    ),
  },
  {
    type: 'StatusTile',
    name: 'Status',
    description: 'How something is, in a word: open, running, at home. And since when.',
    defaultColSpan: SIZE.S.w,
    defaultRowSpan: SIZE.S.h,
    defaultProps: { entityId: 'binary_sensor.garage_door', icon: 'mdiDoor' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity', domains: ['binary_sensor'] },
      label: NAME,
      icon: ICON,
      states: { kind: 'words', label: 'What it says', optional: true },
    },
    render: (p) => (
      <StatusTile
        entityId={p.entityId as string}
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
        states={p.states as never}
      />
    ),
  },
  {
    type: 'AlarmTile',
    name: 'Alarm',
    description: 'Quiet until there is smoke, water or gas. Then it cannot be missed.',
    defaultColSpan: SIZE.S.w,
    defaultRowSpan: SIZE.S.h,
    defaultProps: { entityId: 'binary_sensor.smoke_basement', icon: 'mdiSmokeDetectorVariant' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity', domains: ['binary_sensor'] },
      label: NAME,
      icon: ICON,
      alarmWhen: {
        kind: 'select',
        label: 'It is an alarm when the sensor is',
        empty: 'On',
        optional: true,
        options: [{ value: 'off', label: 'Off' }],
      },
      activeText: {
        kind: 'string',
        label: 'What it says in an alarm',
        empty: 'By the kind of sensor',
        optional: true,
      },
    },
    render: (p) => (
      <AlarmTile
        entityId={p.entityId as string}
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
        alarmWhen={p.alarmWhen as 'on' | 'off' | undefined}
        activeText={p.activeText as string | undefined}
      />
    ),
  },
  {
    type: 'ToggleTile',
    name: 'Toggle',
    description: 'A light or a switch: the lamp turns it on and off.',
    defaultColSpan: SIZE.S.w,
    defaultRowSpan: SIZE.S.h,
    defaultProps: { entityId: 'switch.porch_light', icon: 'mdiPowerPlug' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity', domains: ['switch', 'light', 'fan', 'input_boolean'] },
      label: NAME,
      icon: ICON,
    },
    render: (p) => (
      <ToggleTile
        entityId={p.entityId as string}
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
      />
    ),
  },
  {
    type: 'ButtonTile',
    name: 'Button',
    description: 'A state and the one thing to do about it: open, lock, run, press.',
    defaultColSpan: SIZE.S.w,
    defaultRowSpan: SIZE.S.h,
    defaultProps: { entityId: 'cover.garage_door', icon: 'mdiGarage' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity' },
      label: NAME,
      icon: ICON,
      buttonText: { kind: 'string', label: 'On the button', empty: 'By its state', optional: true },
      service: {
        kind: 'action',
        label: 'What the button does',
        empty: 'By its state',
        optional: true,
      },
      states: { kind: 'words', label: 'What it says', optional: true },
      ask: { ...ASK, older: { prop: 'confirmBeforeAction', means: 'always' } },
      confirmMessage: {
        kind: 'string',
        label: 'The question it asks',
        empty: 'The button and the name',
        optional: true,
      },
    },
    render: (p) => (
      <ButtonTile
        entityId={p.entityId as string}
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
        buttonText={p.buttonText as string | undefined}
        service={p.service as never}
        states={p.states as never}
        ask={p.ask as Ask | undefined}
        confirmBeforeAction={p.confirmBeforeAction as boolean | undefined}
        confirmMessage={p.confirmMessage as string | undefined}
      />
    ),
  },
  {
    type: 'SetpointTile',
    name: 'Setpoint',
    description: 'A small thermostat: the room, its target, and the mode where there is height for it.',
    defaultColSpan: SIZE.S.w,
    defaultRowSpan: SIZE.S.h,
    defaultProps: { entityId: 'climate.living_room', icon: 'mdiHomeThermometer' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity', domains: ['climate'] },
      label: NAME,
      icon: ICON,
      step: {
        kind: 'number',
        label: 'One press changes it by',
        empty: 'As the thermostat',
        unit: '\u00b0',
        optional: true,
      },
    },
    render: (p) => (
      <SetpointTile
        entityId={p.entityId as string}
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
        step={p.step as number | undefined}
      />
    ),
  },
  {
    type: 'SliderTile',
    name: 'Slider',
    description: 'A dimmable light: on, off and how bright.',
    defaultColSpan: SIZE.S.w,
    defaultRowSpan: SIZE.S.h,
    defaultProps: { entityId: 'light.living_room_dimmer', icon: 'mdiBrightness6' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity', domains: ['light'] },
      label: NAME,
      icon: ICON,
    },
    render: (p) => (
      <SliderTile
        entityId={p.entityId as string}
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
      />
    ),
  },
  {
    type: 'ColorPickerTile',
    name: 'Color Picker',
    description: 'A light with colors: how bright, and a card of colors and whites to pick from.',
    defaultColSpan: SIZE.M.w,
    defaultRowSpan: SIZE.M.h,
    defaultProps: { entityId: 'light.living_room_accent', icon: 'mdiPalette' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity', domains: ['light'] },
      label: NAME,
      icon: ICON,
    },
    render: (p) => (
      <ColorPickerTile
        entityId={p.entityId as string}
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
      />
    ),
  },
  // ---- visualization tiles -----------------------------------------------
  {
    type: 'TankTile',
    name: 'Tank',
    description: 'A tank as full as the real one, and how long that will last.',
    defaultColSpan: SIZE.M.w,
    defaultRowSpan: SIZE.M.h,
    defaultProps: {
      entityId: 'sensor.fuel_oil_level',
      icon: 'mdiBarrel',
      capacity: '275 GAL',
      warnBelow: 25,
      alarmBelow: 10,
    },
    schema: {
      entityId: { kind: 'entity', label: 'Entity' },
      label: NAME,
      icon: ICON,
      capacity: {
        kind: 'string',
        label: 'How much a full one holds',
        empty: '275 gal',
        note: 'Then the pane also says how much is left.',
        optional: true,
      },
      warnBelow: WARN_BELOW,
      alarmBelow: ALARM_BELOW,
    },
    render: (p) => (
      <TankTile
        entityId={p.entityId as string}
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
        capacity={p.capacity as string | undefined}
        warnBelow={p.warnBelow as number | null | undefined}
        alarmBelow={p.alarmBelow as number | null | undefined}
      />
    ),
  },
  {
    type: 'GaugeTile',
    name: 'Gauge',
    description: 'A number on an arc, between its lowest and its highest.',
    defaultColSpan: SIZE.M.w,
    defaultRowSpan: SIZE.M.h,
    defaultProps: { entityId: 'sensor.boiler_pressure', icon: 'mdiGauge', min: 0, max: 30 },
    schema: {
      entityId: { kind: 'entity', label: 'Entity' },
      label: NAME,
      icon: ICON,
      min: LOWEST,
      max: HIGHEST,
      precision: DECIMALS,
      thresholds: LIMITS,
    },
    render: (p) => (
      <GaugeTile
        entityId={p.entityId as string}
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
        min={p.min as number | undefined}
        max={p.max as number | undefined}
        precision={p.precision as number | undefined}
        thresholds={p.thresholds as never}
      />
    ),
  },
  {
    type: 'DonutTile',
    name: 'Donut',
    description: 'A share of a hundred as a ring: a battery, a disk, humidity.',
    defaultColSpan: SIZE.M.w,
    defaultRowSpan: SIZE.M.h,
    defaultProps: { entityId: 'sensor.ups_battery', icon: 'mdiBatteryHigh' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity' },
      label: NAME,
      icon: ICON,
      precision: DECIMALS,
      warnBelow: WARN_BELOW,
      alarmBelow: ALARM_BELOW,
    },
    render: (p) => (
      <DonutTile
        entityId={p.entityId as string}
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
        precision={p.precision as number | undefined}
        warnBelow={p.warnBelow as number | null | undefined}
        alarmBelow={p.alarmBelow as number | null | undefined}
      />
    ),
  },
  {
    type: 'BarTile',
    name: 'Bar',
    description: 'A number as a bar on its scale.',
    defaultColSpan: SIZE.S.w,
    defaultRowSpan: SIZE.S.h,
    defaultProps: { entityId: 'sensor.sump_pit_level', icon: 'mdiWater', min: 0, max: 20 },
    schema: {
      entityId: { kind: 'entity', label: 'Entity' },
      label: NAME,
      icon: ICON,
      min: LOWEST,
      max: HIGHEST,
      precision: DECIMALS,
      thresholds: LIMITS,
    },
    render: (p) => (
      <BarTile
        entityId={p.entityId as string}
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
        min={p.min as number | undefined}
        max={p.max as number | undefined}
        precision={p.precision as number | undefined}
        thresholds={p.thresholds as never}
      />
    ),
  },
  {
    type: 'SparklineTile',
    name: 'Sparkline',
    description: 'A number with the line of its day under it.',
    defaultColSpan: SIZE.S.w,
    defaultRowSpan: SIZE.S.h,
    defaultProps: { entityId: 'sensor.outdoor_temperature', icon: 'mdiTrendingUp', points: 30 },
    schema: {
      entityId: { kind: 'entity', label: 'Entity' },
      label: NAME,
      icon: ICON,
      precision: DECIMALS,
      points: POINTS,
      thresholds: LIMITS,
    },
    render: (p) => (
      <SparklineTile
        entityId={p.entityId as string}
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
        precision={p.precision as number | undefined}
        points={p.points as number | undefined}
        thresholds={p.thresholds as never}
      />
    ),
  },
  {
    type: 'PlotTile',
    name: 'Plot',
    description: 'A line with hours and numbers beside it, to read a value off.',
    defaultColSpan: SIZE.L.w,
    defaultRowSpan: SIZE.L.h,
    defaultProps: {
      entityId: 'sensor.power_consumption',
      icon: 'mdiChartLine',
      points: 96,
    },
    schema: {
      entityId: { kind: 'entity', label: 'Entity' },
      label: NAME,
      icon: ICON,
      precision: DECIMALS,
      points: POINTS,
      hours: { kind: 'number', label: 'How far back', empty: '24', unit: 'hours', optional: true },
      thresholds: LIMITS,
    },
    render: (p) => (
      <PlotTile
        entityId={p.entityId as string}
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
        precision={p.precision as number | undefined}
        points={p.points as number | undefined}
        hours={p.hours as number | undefined}
        thresholds={p.thresholds as never}
      />
    ),
  },
  {
    type: 'HistoryBarsTile',
    name: 'History Bars',
    description: 'What each day came to, a bar per day, with the average as a line.',
    defaultColSpan: SIZE.M.w,
    defaultRowSpan: SIZE.M.h,
    defaultProps: {
      entityId: 'sensor.daily_energy',
      icon: 'mdiChartBar',
      bars: 14,
      attributeKey: 'history_28d',
    },
    schema: {
      entityId: { kind: 'entity', label: 'Entity' },
      label: NAME,
      icon: ICON,
      bars: { kind: 'number', label: 'How far back', empty: '14', unit: 'days', optional: true },
      precision: DECIMALS,
      attributeKey: {
        kind: 'string',
        label: 'Attribute with the days',
        empty: 'None',
        note: 'For a sensor that keeps a list of its days in an attribute. All others come from the history.',
        optional: true,
      },
    },
    render: (p) => (
      <HistoryBarsTile
        entityId={p.entityId as string}
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
        bars={p.bars as number | undefined}
        precision={p.precision as number | undefined}
        attributeKey={p.attributeKey as string | undefined}
      />
    ),
  },
  {
    type: 'HeatmapTile',
    name: 'Heatmap',
    description: 'Four weeks as a calendar, colored by how much each day came to.',
    defaultColSpan: SIZE.M.w,
    defaultRowSpan: SIZE.M.h,
    defaultProps: {
      entityId: 'sensor.daily_energy',
      icon: 'mdiCalendarMonth',
      cols: 7,
      historyAttribute: 'history_28d',
    },
    schema: {
      entityId: { kind: 'entity', label: 'Entity' },
      label: NAME,
      icon: ICON,
      cols: { kind: 'number', label: 'Days in a row', empty: '7', optional: true },
      historyAttribute: {
        kind: 'string',
        label: 'Attribute with the days',
        empty: 'None',
        note: 'For a sensor that keeps a list of its days in an attribute. All others come from the history.',
        optional: true,
      },
    },
    render: (p) => (
      <HeatmapTile
        entityId={p.entityId as string}
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
        cols={p.cols as number | undefined}
        historyAttribute={p.historyAttribute as string | undefined}
      />
    ),
  },
  // ---- info & data tiles -------------------------------------------------
  {
    type: 'ClockTile',
    name: 'Clock',
    description: 'Time and date, the day from sunrise to sunset, and the month where there is room.',
    defaultColSpan: SIZE.S.w,
    defaultRowSpan: SIZE.S.h,
    // No hour12: a new clock follows the dashboard's clock format.
    defaultProps: { icon: 'mdiClock', showSeconds: false },
    schema: {
      label: NAME,
      icon: ICON,
      showSeconds: { kind: 'boolean', label: 'Seconds', optional: true },
      hour12: {
        kind: 'select',
        label: 'Clock',
        empty: 'As Home Assistant',
        optional: true,
        options: [
          { value: true, label: '12 hours' },
          { value: false, label: '24 hours' },
        ],
      },
    },
    render: (p) => (
      <ClockTile
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
        showSeconds={p.showSeconds as boolean | undefined}
        hour12={p.hour12 as boolean | undefined}
      />
    ),
  },
  {
    type: 'WeatherTile',
    name: 'Weather',
    description: 'Current conditions and as many forecast days as the pane has room for.',
    defaultColSpan: SIZE.L.w,
    defaultRowSpan: SIZE.L.h,
    defaultProps: { entityId: 'weather.home', icon: 'mdiWeatherPartlyCloudy' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity', domains: ['weather'] },
      label: NAME,
      icon: ICON,
    },
    render: (p) => (
      <WeatherTile
        entityId={p.entityId as string}
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
      />
    ),
  },
  {
    type: 'CameraTile',
    name: 'Camera',
    description: 'Camera snapshot, never cropped, with its state and the time of the picture.',
    defaultColSpan: SIZE.XL.w,
    defaultRowSpan: SIZE.XL.h,
    defaultProps: { entityId: 'camera.front_porch', icon: 'mdiCamera' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity', domains: ['camera'] },
      label: NAME,
      icon: ICON,
      snapshotUrl: {
        kind: 'string',
        label: 'Picture from an address',
        empty: 'From the camera',
        optional: true,
      },
      refreshSeconds: {
        kind: 'number',
        label: 'New picture every',
        empty: '10',
        unit: 'seconds',
        optional: true,
      },
      placeholderLabel: {
        kind: 'string',
        label: 'Without a picture it says',
        empty: 'Nothing',
        optional: true,
      },
    },
    render: (p) => (
      <CameraTile
        entityId={p.entityId as string}
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
        snapshotUrl={p.snapshotUrl as string | undefined}
        refreshSeconds={p.refreshSeconds as number | undefined}
        placeholderLabel={p.placeholderLabel as string | undefined}
      />
    ),
  },
  {
    type: 'MediaPlayerTile',
    name: 'Media Player',
    description: 'What is playing, how far in it is, and the buttons for it.',
    defaultColSpan: SIZE.M.w,
    defaultRowSpan: SIZE.M.h,
    defaultProps: { entityId: 'media_player.living_room', icon: 'mdiMusic' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity', domains: ['media_player'] },
      label: NAME,
      icon: ICON,
    },
    render: (p) => (
      <MediaPlayerTile
        entityId={p.entityId as string}
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
      />
    ),
  },
  {
    type: 'NetworkTile',
    name: 'Network',
    description: 'Is the line up, how fast is it, how long does it take to answer.',
    defaultColSpan: SIZE.M.w,
    defaultRowSpan: SIZE.M.h,
    // No speed sensors here: they win over the connection's own attributes, so a
    // new pane pointed at a real router would go on showing the demo's 940 down.
    // The templates set them (sampleLayouts.ts).
    defaultProps: { entityId: 'sensor.internet_status', icon: 'mdiWifi' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity' },
      label: NAME,
      icon: ICON,
      downloadEntityId: DOWNLOAD,
      uploadEntityId: UPLOAD,
      pingEntityId: PING,
    },
    render: (p) => (
      <NetworkTile
        entityId={p.entityId as string}
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
        downloadEntityId={p.downloadEntityId as string | undefined}
        uploadEntityId={p.uploadEntityId as string | undefined}
        pingEntityId={p.pingEntityId as string | undefined}
      />
    ),
  },
  {
    type: 'ServerStatsTile',
    name: 'Server Stats',
    description: 'How busy a computer is: processor, memory and disk.',
    defaultColSpan: SIZE.S.w,
    defaultRowSpan: SIZE.S.h,
    defaultProps: {
      icon: 'mdiServerNetwork',
      cpuEntityId: 'sensor.ha_cpu',
      memoryEntityId: 'sensor.ha_memory',
      diskEntityId: 'sensor.ha_disk',
    },
    schema: {
      label: NAME,
      icon: ICON,
      cpuEntityId: { kind: 'entity', label: 'Processor' },
      memoryEntityId: { kind: 'entity', label: 'Memory' },
      diskEntityId: { kind: 'entity', label: 'Disk' },
    },
    render: (p) => (
      <ServerStatsTile
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
        cpuEntityId={p.cpuEntityId as string}
        memoryEntityId={p.memoryEntityId as string}
        diskEntityId={p.diskEntityId as string}
      />
    ),
  },
  {
    type: 'WindCompassTile',
    name: 'Wind Compass',
    description: 'Compass with wind speed, direction and gusts.',
    defaultColSpan: SIZE.M.w,
    defaultRowSpan: SIZE.M.h,
    defaultProps: {
      icon: 'mdiCompass',
      speedEntityId: 'sensor.wind_speed',
      directionEntityId: 'sensor.wind_direction',
    },
    schema: {
      label: NAME,
      icon: ICON,
      speedEntityId: { kind: 'entity', label: 'Speed' },
      directionEntityId: { kind: 'entity', label: 'Direction' },
      gustEntityId: { kind: 'entity', label: 'Gusts', optional: true },
    },
    render: (p) => (
      <WindCompassTile
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
        speedEntityId={p.speedEntityId as string}
        directionEntityId={p.directionEntityId as string}
        gustEntityId={p.gustEntityId as string | undefined}
      />
    ),
  },
  {
    type: 'SunMoonTile',
    name: 'Sun & Moon',
    description: 'The sun on its way over the horizon, daylight left, and the moon phase.',
    defaultColSpan: SIZE.M.w,
    defaultRowSpan: SIZE.M.h,
    defaultProps: { icon: 'mdiWeatherSunny', sunEntityId: 'sun.sun', moonEntityId: 'sensor.moon_phase' },
    schema: {
      label: NAME,
      icon: ICON,
      sunEntityId: { kind: 'entity', label: 'Sun', domains: ['sun'] },
      moonEntityId: { kind: 'entity', label: 'Moon', domains: ['sensor'], optional: true },
    },
    render: (p) => (
      <SunMoonTile
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
        sunEntityId={p.sunEntityId as string}
        moonEntityId={p.moonEntityId as string | undefined}
      />
    ),
  },
  {
    type: 'EnergyFlowTile',
    name: 'Energy Flow',
    description: 'What the house uses now, and a pipe to every source it comes from.',
    defaultColSpan: SIZE.L.w,
    defaultRowSpan: SIZE.L.h,
    defaultProps: {
      icon: 'mdiHomeLightningBolt',
      gridEntityId: 'sensor.grid_power',
      solarEntityId: 'sensor.solar_power',
      batteryEntityId: 'sensor.battery_power',
      homeEntityId: 'sensor.home_consumption',
    },
    schema: {
      label: NAME,
      icon: ICON,
      gridEntityId: { kind: 'entity', label: 'Grid', domains: ['sensor'] },
      solarEntityId: { kind: 'entity', label: 'Solar', domains: ['sensor'], optional: true },
      batteryEntityId: { kind: 'entity', label: 'Battery', domains: ['sensor'], optional: true },
      homeEntityId: { kind: 'entity', label: 'Home', domains: ['sensor'] },
    },
    render: (p) => (
      <EnergyFlowTile
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
        gridEntityId={p.gridEntityId as string}
        solarEntityId={p.solarEntityId as string | undefined}
        batteryEntityId={p.batteryEntityId as string | undefined}
        homeEntityId={p.homeEntityId as string}
      />
    ),
  },
  // ---- group tiles -------------------------------------------------------
  {
    type: 'AreaListTile',
    name: 'Area List',
    description: 'Rooms as a table: readings, sensors and switches, one row each.',
    defaultColSpan: SIZE.L.w,
    defaultRowSpan: SIZE.L.h,
    defaultProps: {
      label: 'Bedrooms',
      icon: 'mdiBed',
      // The three demo bedrooms.
      rows: ['Master', 'Kids', 'Guest'].map((label) => {
        const id = `${label.toLowerCase()}_bedroom`;
        return {
          label,
          cells: [
            { type: 'value', entityId: `sensor.${id}_temp`, precision: 0 },
            { type: 'value', entityId: `sensor.${id}_humidity`, precision: 0 },
            {
              type: 'binary',
              entityId: `binary_sensor.${id}_occupancy`,
              icon: 'mdiMotionSensor',
              activeStatus: 'info',
            },
            { type: 'toggle', entityId: `light.${id}`, icon: 'mdiLightbulbOn' },
          ],
        };
      }),
    },
    schema: {
      label: NAME,
      icon: ICON,
      rows: { kind: 'rows', label: 'Rows', rowKind: 'table' },
    },
    render: (p) => (
      <AreaListTile label={p.label as string} icon={iconEl(p.icon)} rows={resolveAreaRows(p.rows)} />
    ),
  },
  {
    type: 'MultiMetricTile',
    name: 'Multi-Metric',
    description: 'A few readings that belong together, each with its day.',
    defaultColSpan: SIZE.W.w,
    defaultRowSpan: SIZE.W.h,
    defaultProps: {
      label: 'Boiler',
      icon: 'mdiFire',
      metrics: [
        { entityId: 'sensor.boiler_supply_temp', label: 'Supply', precision: 1 },
        { entityId: 'sensor.boiler_return_temp', label: 'Return', precision: 1 },
        { entityId: 'sensor.boiler_delta_t', label: 'Delta-T', precision: 1 },
        { entityId: 'sensor.boiler_pressure', label: 'Pressure', precision: 1 },
      ],
    },
    schema: {
      label: NAME,
      icon: ICON,
      pill: { kind: 'string', label: 'A word in the corner', empty: 'None', optional: true },
      columns: {
        kind: 'number',
        label: 'Beside each other, at most',
        empty: 'As many as fit',
        optional: true,
      },
      metrics: { kind: 'rows', label: 'Readings', rowKind: 'readings' },
    },
    render: (p) => (
      <MultiMetricTile
        label={p.label as string}
        icon={iconEl(p.icon)}
        pill={p.pill as string | undefined}
        columns={p.columns as number | undefined}
        metrics={p.metrics as never}
      />
    ),
  },
  {
    type: 'StatusListTile',
    name: 'Status List',
    description: 'Doors, lights, pumps: which are open or on, for how long, and how many.',
    defaultColSpan: SIZE.M.w,
    defaultRowSpan: SIZE.M.h,
    defaultProps: {
      label: 'Doors',
      icon: 'mdiDoor',
      entries: [
        { entityId: 'binary_sensor.front_door', label: 'Front', activeStatus: 'warn' },
        { entityId: 'binary_sensor.back_door', label: 'Back', activeStatus: 'warn' },
        { entityId: 'binary_sensor.patio_door', label: 'Patio', activeStatus: 'warn' },
        { entityId: 'binary_sensor.garage_door', label: 'Garage', activeStatus: 'warn' },
      ],
    },
    schema: {
      label: NAME,
      icon: ICON,
      pill: {
        kind: 'string',
        label: 'A word in the corner',
        empty: 'How many are open or on',
        optional: true,
      },
      entries: { kind: 'rows', label: 'What is in the list', rowKind: 'states' },
    },
    render: (p) => (
      <StatusListTile
        label={p.label as string}
        icon={iconEl(p.icon)}
        pill={p.pill as string | undefined}
        entries={p.entries as never}
      />
    ),
  },
  {
    type: 'PresenceListTile',
    name: 'Presence List',
    description: 'Who is home, where the others are, and since when.',
    defaultColSpan: SIZE.S.w,
    defaultRowSpan: SIZE.S.h,
    defaultProps: {
      label: 'Presence',
      icon: 'mdiAccountGroup',
      personIds: ['person.user_1', 'person.user_2'],
    },
    schema: {
      label: NAME,
      icon: ICON,
      personIds: { kind: 'rows', label: 'People', rowKind: 'people' },
    },
    render: (p) => (
      <PresenceListTile label={p.label as string} icon={iconEl(p.icon)} personIds={p.personIds as string[]} />
    ),
  },
  {
    type: 'IrrigationTile',
    name: 'Irrigation',
    description: 'Sprinkler zones: which one runs, for how much longer, and a switch for each.',
    defaultColSpan: SIZE.M.w,
    defaultRowSpan: SIZE.M.h,
    defaultProps: {
      label: 'Irrigation',
      icon: 'mdiSprinkler',
      zones: [
        { entityId: 'switch.irrigation_zone_1', label: 'Lawn' },
        { entityId: 'switch.irrigation_zone_2', label: 'Garden' },
      ],
    },
    schema: {
      label: NAME,
      icon: ICON,
      zones: { kind: 'rows', label: 'Zones', rowKind: 'zones' },
      timerEntityId: {
        kind: 'entity',
        label: 'Time left',
        domains: ['timer', 'sensor'],
        optional: true,
      },
    },
    render: (p) => (
      <IrrigationTile
        label={p.label as string}
        icon={iconEl(p.icon)}
        zones={p.zones as never}
        timerEntityId={p.timerEntityId as string | undefined}
      />
    ),
  },
  // ---- single-purpose tiles ---------------------------------------------
  {
    type: 'PersonTile',
    name: 'Person',
    description: 'One person: home, away or in a zone, since when, and their week.',
    defaultColSpan: SIZE.S.w,
    defaultRowSpan: SIZE.S.h,
    defaultProps: { entityId: 'person.user_1', icon: 'mdiAccount' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity', domains: ['person'] },
      label: NAME,
      icon: ICON,
    },
    render: (p) => (
      <PersonTile
        entityId={p.entityId as string}
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
      />
    ),
  },
  {
    type: 'SceneButtonTile',
    name: 'Scene Button',
    description: 'Runs a scene. From medium size up it lists what the scene sets.',
    defaultColSpan: SIZE.S.w,
    defaultRowSpan: SIZE.S.h,
    defaultProps: { entityId: 'scene.movie_night', icon: 'mdiAutoFix' },
    // No field for `status`: a scene is never abnormal, so it has done nothing for a long
    // time. The prop stays because saved panes carry it.
    schema: {
      entityId: { kind: 'entity', label: 'Entity', domains: ['scene'] },
      label: NAME,
      icon: ICON,
    },
    render: (p) => (
      <SceneButtonTile
        entityId={p.entityId as string}
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
        status={p.status as never}
      />
    ),
  },
  {
    type: 'CalendarTile',
    name: 'Calendar',
    description: 'The next event, and the ones after it grouped by day.',
    defaultColSpan: SIZE.M.w,
    defaultRowSpan: SIZE.M.h,
    defaultProps: { entityId: 'calendar.home', icon: 'mdiCalendarMonth' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity', domains: ['calendar'] },
      label: NAME,
      icon: ICON,
      max: { kind: 'number', label: 'Events, at most', empty: 'As many as fit', optional: true },
    },
    render: (p) => (
      <CalendarTile
        entityId={p.entityId as string}
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
        max={p.max as number | undefined}
      />
    ),
  },
  {
    type: 'TodoListTile',
    name: 'Todo List',
    description: 'What is left to do, to tick off.',
    defaultColSpan: SIZE.M.w,
    defaultRowSpan: SIZE.M.h,
    defaultProps: { entityId: 'todo.house_chores', icon: 'mdiCheckboxMultipleMarked', showCompleted: true },
    schema: {
      entityId: { kind: 'entity', label: 'Entity', domains: ['todo'] },
      label: NAME,
      icon: ICON,
      showCompleted: shown('What is done as well'),
    },
    render: (p) => (
      <TodoListTile
        entityId={p.entityId as string}
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
        showCompleted={p.showCompleted as boolean | undefined}
      />
    ),
  },
  {
    type: 'NotificationFeedTile',
    name: 'Notifications',
    description: 'What happened in the house, and what Home Assistant has to say. The serious ones marked.',
    defaultColSpan: SIZE.M.w,
    defaultRowSpan: SIZE.M.h,
    // No entity: the pane finds the doors, locks and detectors of the house by itself.
    defaultProps: { icon: 'mdiBell' },
    schema: {
      entityIds: {
        kind: 'rows',
        label: 'What it watches',
        note: 'With nothing in the list it is every door, lock, alarm and detector of the house.',
        rowKind: 'watched',
        place: 'first',
        optional: true,
      },
      label: NAME,
      icon: ICON,
      max: { kind: 'number', label: 'Lines, at most', empty: 'As many as fit', optional: true },
      entityId: {
        kind: 'entity',
        label: 'A sensor with a list of its own',
        domains: ['sensor'],
        place: 'more',
        optional: true,
      },
    },
    render: (p) => (
      <NotificationFeedTile
        entityId={p.entityId as string | undefined}
        entityIds={p.entityIds as string[] | undefined}
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
        max={p.max as number | undefined}
      />
    ),
  },
  {
    type: 'VacuumTile',
    name: 'Vacuum',
    description: 'What the robot is doing, its battery, when it cleaned, and what to tell it.',
    defaultColSpan: SIZE.S.w,
    defaultRowSpan: SIZE.S.h,
    defaultProps: {
      entityId: 'vacuum.living_room',
      icon: 'mdiRobotVacuum',
      batteryEntityId: 'sensor.living_room_vacuum_battery',
    },
    schema: {
      entityId: { kind: 'entity', label: 'Entity', domains: ['vacuum'] },
      label: NAME,
      icon: ICON,
      batteryEntityId: {
        kind: 'entity',
        label: 'Battery',
        optional: true,
        domains: ['sensor'],
      },
    },
    render: (p) => (
      <VacuumTile
        entityId={p.entityId as string}
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
        batteryEntityId={p.batteryEntityId as string | undefined}
      />
    ),
  },
  {
    type: 'BeehiveTile',
    name: 'Beehive',
    description: 'A hive on a scale: weight, what it gained in a week, brood temperature, humidity.',
    defaultColSpan: SIZE.M.w,
    defaultRowSpan: SIZE.M.h,
    defaultProps: {
      label: 'Hive',
      icon: 'mdiBeehiveOutline',
      weightEntityId: 'sensor.beehive_weight',
      tempEntityId: 'sensor.beehive_temp',
      humidityEntityId: 'sensor.beehive_humidity',
    },
    schema: {
      label: NAME,
      icon: ICON,
      weightEntityId: { kind: 'entity', label: 'Weight' },
      tempEntityId: { kind: 'entity', label: 'Brood temperature', optional: true },
      humidityEntityId: { kind: 'entity', label: 'Humidity', optional: true },
      brood: {
        kind: 'range',
        label: 'The brood should be between',
        note: 'Off in winter: there is no brood then, and nothing to check.',
        optional: true,
      },
    },
    render: (p) => (
      <BeehiveTile
        label={p.label as string}
        icon={iconEl(p.icon)}
        weightEntityId={p.weightEntityId as string}
        tempEntityId={p.tempEntityId as string | undefined}
        humidityEntityId={p.humidityEntityId as string | undefined}
        brood={p.brood as never}
      />
    ),
  },
  {
    type: 'TrashScheduleTile',
    name: 'Trash Schedule',
    description: 'Days until the next pickup, and which bin.',
    defaultColSpan: SIZE.S.w,
    defaultRowSpan: SIZE.S.h,
    defaultProps: { entityId: 'sensor.trash_pickup', icon: 'mdiTrashCan' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity' },
      label: NAME,
      icon: ICON,
    },
    render: (p) => (
      <TrashScheduleTile
        entityId={p.entityId as string}
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
      />
    ),
  },
  {
    type: 'GeneratorTile',
    name: 'Generator',
    description: 'Generator state, fuel level, last run, engine hours and its weekly test.',
    defaultColSpan: SIZE.S.w,
    defaultRowSpan: SIZE.S.h,
    defaultProps: { entityId: 'sensor.generator', icon: 'mdiEngine' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity' },
      label: NAME,
      icon: ICON,
    },
    render: (p) => (
      <GeneratorTile
        entityId={p.entityId as string}
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
      />
    ),
  },
  {
    type: 'MailboxTile',
    name: 'Mailbox',
    description: 'Packages and letters waiting, and the deliveries of the week.',
    defaultColSpan: SIZE.S.w,
    defaultRowSpan: SIZE.S.h,
    defaultProps: { entityId: 'sensor.mailbox', icon: 'mdiMailbox' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity' },
      label: NAME,
      icon: ICON,
    },
    render: (p) => (
      <MailboxTile
        entityId={p.entityId as string}
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
      />
    ),
  },
  {
    type: 'TimerTile',
    name: 'Timer',
    description: 'A kitchen timer: the time left, a dial, start, pause and cancel.',
    defaultColSpan: SIZE.M.w,
    defaultRowSpan: SIZE.M.h,
    defaultProps: { entityId: 'timer.oven', icon: 'mdiTimerOutline' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity', domains: ['timer'] },
      label: NAME,
      icon: ICON,
    },
    render: (p) => (
      <TimerTile
        entityId={p.entityId as string}
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
      />
    ),
  },
  {
    type: 'HVACScheduleTile',
    name: 'HVAC Schedule',
    description: 'The plan of a day: which temperature when.',
    defaultColSpan: SIZE.L.w,
    defaultRowSpan: SIZE.L.h,
    defaultProps: { entityId: 'sensor.hvac_schedule_living_room', icon: 'mdiCalendarClock' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity' },
      label: NAME,
      icon: ICON,
    },
    render: (p) => (
      <HVACScheduleTile
        entityId={p.entityId as string}
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
      />
    ),
  },
  // ---- round-5 additions -------------------------------------------------
  {
    type: 'ClimateThermostatTile',
    name: 'Thermostat (full)',
    description:
      'The room, its target, mode, fan and humidity. With a room sensor it draws the day, without one a dial. Presets are in the details.',
    defaultColSpan: SIZE.M.w,
    defaultRowSpan: SIZE.M.h,
    defaultProps: {
      entityId: 'climate.thermostat_main',
      icon: 'mdiHomeThermometer',
      showModeButtons: true,
      showFanButtons: true,
      showPresetButtons: true,
      showHumidity: true,
      showAction: true,
    },
    schema: {
      entityId: { kind: 'entity', label: 'Entity', domains: ['climate'] },
      label: NAME,
      icon: ICON,
      showModeButtons: shown('Mode'),
      showFanButtons: shown('Fan'),
      showPresetButtons: shown('Preset, in a wide pane'),
      showHumidity: shown('Humidity'),
      showAction: shown('What it is doing now'),
      temperatureHistoryEntityId: {
        kind: 'entity',
        label: 'Room temperature',
        optional: true,
        domains: ['sensor'],
      },
    },
    render: (p) => (
      <ClimateThermostatTile
        entityId={p.entityId as string}
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
        showModeButtons={p.showModeButtons as boolean | undefined}
        showFanButtons={p.showFanButtons as boolean | undefined}
        showPresetButtons={p.showPresetButtons as boolean | undefined}
        showHumidity={p.showHumidity as boolean | undefined}
        showAction={p.showAction as boolean | undefined}
        temperatureHistoryEntityId={p.temperatureHistoryEntityId as string | undefined}
      />
    ),
  },
  {
    type: 'AirPurifierTile',
    name: 'Air Purifier',
    description: 'Fine dust and what it means, fan speed, presets and what is left of the filter.',
    defaultColSpan: SIZE.M.w,
    defaultRowSpan: SIZE.M.h,
    defaultProps: {
      label: 'Air purifier',
      icon: 'mdiFan',
      fanEntityId: 'fan.living_room_purifier',
      pm1EntityId: 'sensor.air_pm1',
      pm25EntityId: 'sensor.air_pm25',
      pm10EntityId: 'sensor.air_pm10',
      filterLifeEntityId: 'sensor.air_filter_life',
    },
    schema: {
      label: NAME,
      icon: ICON,
      fanEntityId: { kind: 'entity', label: 'Fan', domains: ['fan'] },
      pm1EntityId: { kind: 'entity', label: 'PM1', optional: true },
      pm25EntityId: { kind: 'entity', label: 'Fine dust, PM2.5' },
      pm10EntityId: { kind: 'entity', label: 'PM10', optional: true },
      filterLifeEntityId: { kind: 'entity', label: 'Filter life', optional: true },
    },
    render: (p) => (
      <AirPurifierTile
        label={p.label as string}
        icon={iconEl(p.icon)}
        fanEntityId={p.fanEntityId as string}
        pm1EntityId={p.pm1EntityId as string | undefined}
        pm25EntityId={p.pm25EntityId as string}
        pm10EntityId={p.pm10EntityId as string | undefined}
        filterLifeEntityId={p.filterLifeEntityId as string | undefined}
      />
    ),
  },
  {
    type: 'LightFanTile',
    name: 'Light + Fan',
    description: 'A ceiling fan with a light in it: two lamps, a level and a history for each.',
    defaultColSpan: SIZE.M.w,
    defaultRowSpan: SIZE.M.h,
    defaultProps: {
      label: 'Ceiling',
      icon: 'mdiFan',
      lightEntityId: 'light.living_room_dimmer',
      fanEntityId: 'fan.ceiling_fan',
    },
    schema: {
      label: NAME,
      icon: ICON,
      lightEntityId: { kind: 'entity', label: 'Light', domains: ['light'] },
      fanEntityId: { kind: 'entity', label: 'Fan', domains: ['fan'] },
    },
    render: (p) => (
      <LightFanTile
        label={p.label as string}
        icon={iconEl(p.icon)}
        lightEntityId={p.lightEntityId as string}
        fanEntityId={p.fanEntityId as string}
      />
    ),
  },
  {
    type: 'CurtainTile',
    name: 'Curtain',
    description: 'A window whose curtains stand where the real ones do, with position and open, stop, close.',
    defaultColSpan: SIZE.M.w,
    defaultRowSpan: SIZE.M.h,
    defaultProps: { entityId: 'cover.living_room_curtains', icon: 'mdiCurtains' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity', domains: ['cover'] },
      label: NAME,
      icon: ICON,
      ask: ASK,
    },
    render: (p) => (
      <CurtainTile
        entityId={p.entityId as string}
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
        ask={p.ask as Ask | undefined}
      />
    ),
  },
  {
    type: 'NASTile',
    name: 'NAS',
    description: 'How full the NAS is, what is free, throughput and users.',
    defaultColSpan: SIZE.M.w,
    defaultRowSpan: SIZE.M.h,
    defaultProps: { entityId: 'sensor.nas_storage', icon: 'mdiNas' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity' },
      label: NAME,
      icon: ICON,
    },
    render: (p) => (
      <NASTile entityId={p.entityId as string} label={p.label as string | undefined} icon={iconEl(p.icon)} />
    ),
  },
  {
    type: 'SpeedTestTile',
    name: 'Speed Test',
    description: 'The last speed test, the results of a week, and a button to run one.',
    defaultColSpan: SIZE.M.w,
    defaultRowSpan: SIZE.M.h,
    defaultProps: { entityId: 'sensor.speedtest', icon: 'mdiSpeedometer' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity' },
      label: NAME,
      icon: ICON,
      runService: {
        kind: 'action',
        label: 'What Run test does',
        empty: 'Asks the sensor for a new test',
        optional: true,
      },
      downloadEntityId: DOWNLOAD,
      uploadEntityId: UPLOAD,
      pingEntityId: PING,
    },
    render: (p) => (
      <SpeedTestTile
        entityId={p.entityId as string}
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
        runService={p.runService as never}
        downloadEntityId={p.downloadEntityId as string | undefined}
        uploadEntityId={p.uploadEntityId as string | undefined}
        pingEntityId={p.pingEntityId as string | undefined}
      />
    ),
  },
  {
    type: 'StarlinkTile',
    name: 'Starlink',
    description: 'Starlink throughput, ping, uptime and how much of the sky is blocked.',
    defaultColSpan: SIZE.M.w,
    defaultRowSpan: SIZE.M.h,
    defaultProps: { entityId: 'sensor.starlink', icon: 'mdiSatelliteUplink' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity' },
      label: NAME,
      icon: ICON,
      downloadEntityId: DOWNLOAD,
      uploadEntityId: UPLOAD,
      pingEntityId: PING,
    },
    render: (p) => (
      <StarlinkTile
        entityId={p.entityId as string}
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
        downloadEntityId={p.downloadEntityId as string | undefined}
        uploadEntityId={p.uploadEntityId as string | undefined}
        pingEntityId={p.pingEntityId as string | undefined}
      />
    ),
  },
  {
    type: 'UDMTile',
    name: 'UDM',
    description: 'The router: is the line up, how fast, how many are on it, how busy it is.',
    defaultColSpan: SIZE.S.w,
    defaultRowSpan: SIZE.S.h,
    defaultProps: { entityId: 'sensor.udm', icon: 'mdiRouterNetwork' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity' },
      label: NAME,
      icon: ICON,
      downloadEntityId: DOWNLOAD,
      uploadEntityId: UPLOAD,
      cpuEntityId: { kind: 'entity', label: 'Processor', optional: true },
      memoryEntityId: { kind: 'entity', label: 'Memory', optional: true },
    },
    render: (p) => (
      <UDMTile
        entityId={p.entityId as string}
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
        downloadEntityId={p.downloadEntityId as string | undefined}
        uploadEntityId={p.uploadEntityId as string | undefined}
        cpuEntityId={p.cpuEntityId as string | undefined}
        memoryEntityId={p.memoryEntityId as string | undefined}
      />
    ),
  },
  {
    type: 'VehicleTile',
    name: 'Vehicle',
    description: 'Charge or fuel, range and doors, with buttons to lock, warm up and start.',
    defaultColSpan: SIZE.M.w,
    defaultRowSpan: SIZE.M.h,
    defaultProps: {
      entityId: 'sensor.tesla_model3',
      icon: 'mdiCarElectric',
      lockEntityId: 'lock.tesla_model3_lock',
      climateEntityId: 'climate.tesla_model3_climate',
      // Start needs its own target. The vehicle status sensor cannot be
      // pressed, so with this unset there is no Start button.
      startEntityId: 'button.tesla_model3_remote_start',
    },
    schema: {
      entityId: { kind: 'entity', label: 'Entity' },
      label: NAME,
      icon: ICON,
      lockEntityId: { kind: 'entity', label: 'Doors', optional: true, domains: ['lock'] },
      climateEntityId: { kind: 'entity', label: 'Climate', optional: true, domains: ['climate'] },
      rangeEntityId: { kind: 'entity', label: 'Range', optional: true, domains: ['sensor'] },
      chargingEntityId: {
        kind: 'entity',
        label: 'Charging',
        optional: true,
        domains: ['binary_sensor', 'sensor'],
      },
      odometerEntityId: { kind: 'entity', label: 'Odometer', optional: true, domains: ['sensor'] },
      tiresEntityId: { kind: 'entity', label: 'Tire pressure', optional: true, domains: ['sensor'] },
      startEntityId: {
        kind: 'entity',
        label: 'Remote start',
        optional: true,
        domains: ['button', 'input_button', 'script', 'switch'],
      },
      startService: {
        kind: 'action',
        label: 'What Start does',
        empty: 'Presses remote start',
        optional: true,
      },
    },
    render: (p) => (
      <VehicleTile
        entityId={p.entityId as string}
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
        lockEntityId={p.lockEntityId as string | undefined}
        climateEntityId={p.climateEntityId as string | undefined}
        rangeEntityId={p.rangeEntityId as string | undefined}
        chargingEntityId={p.chargingEntityId as string | undefined}
        odometerEntityId={p.odometerEntityId as string | undefined}
        tiresEntityId={p.tiresEntityId as string | undefined}
        startEntityId={p.startEntityId as string | undefined}
        startService={p.startService as never}
      />
    ),
  },
  {
    type: 'LaundryTile',
    name: 'Laundry',
    description: 'Washer and dryer: the time left, and a drum that turns while they run.',
    defaultColSpan: SIZE.M.w,
    defaultRowSpan: SIZE.M.h,
    defaultProps: {
      label: 'Laundry',
      icon: 'mdiWashingMachine',
      washerEntityId: 'sensor.washing_machine',
      dryerEntityId: 'sensor.dryer',
      washerExtras: [],
      dryerExtras: [],
    },
    schema: {
      label: NAME,
      icon: ICON,
      washerEntityId: { kind: 'entity', label: 'Washer' },
      dryerEntityId: { kind: 'entity', label: 'Dryer' },
      washerFinishEntityId: { kind: 'entity', label: 'Washer done at', optional: true },
      dryerFinishEntityId: { kind: 'entity', label: 'Dryer done at', optional: true },
      washerExtras: { kind: 'rows', label: 'More about the washer', rowKind: 'extras', optional: true },
      dryerExtras: { kind: 'rows', label: 'More about the dryer', rowKind: 'extras', optional: true },
    },
    render: (p) => (
      <LaundryTile
        label={p.label as string}
        icon={iconEl(p.icon)}
        washerEntityId={p.washerEntityId as string}
        dryerEntityId={p.dryerEntityId as string}
        washerFinishEntityId={p.washerFinishEntityId as string | undefined}
        dryerFinishEntityId={p.dryerFinishEntityId as string | undefined}
        washerExtras={p.washerExtras as never}
        dryerExtras={p.dryerExtras as never}
      />
    ),
  },
  {
    type: 'SankeyTile',
    name: 'Power Sankey',
    description: 'Power as ribbons, from where it is made to where it is used.',
    defaultColSpan: SIZE.L.w,
    defaultRowSpan: SIZE.L.h,
    defaultProps: {
      label: 'Power flow',
      icon: 'mdiTransmissionTower',
      // These balance in the demo: 1.8 + 3.2 in, 4.5 to the home and 0.5 into
      // the battery, the same story the Energy Flow pane tells. Battery is
      // listed as a source on purpose: its reading is negative while it
      // charges, which moves it to the consumer column (see sankeyInput.ts).
      // Circuits (sensor.power_consumption) used to be a second consumer. It
      // is a slice of Home, so the load was counted twice and the pane showed
      // 1.9 kW of Unmetered supply.
      sources: [
        { entityId: 'sensor.grid_power', label: 'Grid' },
        { entityId: 'sensor.solar_power', label: 'Solar' },
        { entityId: 'sensor.battery_power', label: 'Battery' },
      ],
      consumers: [{ entityId: 'sensor.home_consumption', label: 'Home' }],
    },
    schema: {
      label: NAME,
      icon: ICON,
      sources: { kind: 'rows', label: 'Where it comes from', rowKind: 'flows' },
      consumers: { kind: 'rows', label: 'Where it goes', rowKind: 'flows' },
    },
    render: (p) => (
      <SankeyTile
        label={p.label as string}
        icon={iconEl(p.icon)}
        sources={p.sources as never}
        consumers={p.consumers as never}
      />
    ),
  },
  {
    type: 'CountdownTile',
    name: 'Countdown',
    description: 'Days, or hours and minutes, until a date, with optional repeat.',
    defaultColSpan: SIZE.S.w,
    defaultRowSpan: SIZE.S.h,
    defaultProps: { entityId: 'sensor.vacation_countdown', icon: 'mdiTimerOutline' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity', optional: true },
      label: NAME,
      icon: ICON,
      targetIso: { kind: 'date', label: 'Counts down to', place: 'first', optional: true },
      repeat: {
        kind: 'select',
        label: 'Again',
        empty: 'No',
        place: 'first',
        optional: true,
        options: [
          { value: 'daily', label: 'Every day' },
          { value: 'weekly', label: 'Every week' },
          { value: 'monthly', label: 'Every month' },
          { value: 'yearly', label: 'Every year' },
        ],
      },
    },
    render: (p) => (
      <CountdownTile
        entityId={p.entityId as string | undefined}
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
        targetIso={p.targetIso as string | undefined}
        repeat={p.repeat as never}
      />
    ),
  },
  {
    type: 'WeatherRadarTile',
    name: 'Weather Radar',
    description: 'A radar map of another site, such as Windy. Its address goes in the settings.',
    defaultColSpan: SIZE.XL.w,
    defaultRowSpan: SIZE.XL.h,
    defaultProps: {
      label: 'Radar',
      icon: 'mdiWeatherPouring',
      iframeUrl: '',
    },
    schema: {
      label: NAME,
      icon: ICON,
      iframeUrl: {
        kind: 'string',
        label: 'Address of the map',
        empty: 'https://embed.windy.com/...',
        note: 'Windy, RainViewer and others give you one behind Embed or Share.',
        place: 'first',
        optional: true,
      },
    },
    render: (p) => (
      <WeatherRadarTile
        label={p.label as string}
        icon={iconEl(p.icon)}
        iframeUrl={p.iframeUrl as string | undefined}
      />
    ),
  },
  {
    type: 'ApplianceTile',
    name: 'Appliance',
    description:
      'One machine: the time left with its progress, temperatures, or since when it has been idle.',
    defaultColSpan: SIZE.S.w,
    defaultRowSpan: SIZE.S.h,
    defaultProps: { entityId: 'sensor.dishwasher', icon: 'mdiDishwasher' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity' },
      label: NAME,
      icon: ICON,
      showCycle: shown('Program'),
      showTimeRemaining: shown('Time left'),
      showPower: shown('Power'),
      showTemps: shown('Temperatures'),
      showDoor: shown('Door'),
      finishEntityId: { kind: 'entity', label: 'Done at', optional: true },
      powerEntityId: { kind: 'entity', label: 'Power', optional: true },
    },
    render: (p) => (
      <ApplianceTile
        entityId={p.entityId as string}
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
        showCycle={p.showCycle as boolean | undefined}
        showTimeRemaining={p.showTimeRemaining as boolean | undefined}
        showPower={p.showPower as boolean | undefined}
        showTemps={p.showTemps as boolean | undefined}
        showDoor={p.showDoor as boolean | undefined}
        finishEntityId={p.finishEntityId as string | undefined}
        powerEntityId={p.powerEntityId as string | undefined}
      />
    ),
  },
  {
    type: 'HomelabTile',
    name: 'Homelab',
    description: 'The computers of the house: load of each one, its day, and which one is down.',
    defaultColSpan: SIZE.M.w,
    defaultRowSpan: SIZE.M.h,
    defaultProps: {
      label: 'Homelab',
      icon: 'mdiServerNetwork',
      hosts: [
        { name: 'HA', cpuEntityId: 'sensor.ha_cpu', memoryEntityId: 'sensor.ha_memory' },
        { name: 'NAS', cpuEntityId: 'sensor.nas_cpu', memoryEntityId: 'sensor.nas_memory' },
        {
          name: 'Docker',
          cpuEntityId: 'sensor.docker_host_cpu',
          memoryEntityId: 'sensor.docker_host_memory',
        },
      ],
    },
    schema: {
      label: NAME,
      icon: ICON,
      hosts: { kind: 'rows', label: 'Computers', rowKind: 'hosts' },
    },
    render: (p) => <HomelabTile label={p.label as string} icon={iconEl(p.icon)} hosts={p.hosts as never} />,
  },
  // ---- round-6 additions ------------------------------------------------
  {
    type: 'BlindsTile',
    name: 'Blinds',
    description: 'A window whose blind hangs where the real one does, with position and open, stop, close.',
    defaultColSpan: SIZE.M.w,
    defaultRowSpan: SIZE.M.h,
    defaultProps: { entityId: 'cover.bedroom_blinds', icon: 'mdiBlinds' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity', domains: ['cover'] },
      label: NAME,
      icon: ICON,
      slatCount: { kind: 'number', label: 'Slats', empty: 'By its height', optional: true },
      ask: ASK,
    },
    render: (p) => (
      <BlindsTile
        entityId={p.entityId as string}
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
        slatCount={p.slatCount as number | undefined}
        ask={p.ask as Ask | undefined}
      />
    ),
  },
  {
    type: 'WeeklyDigestTile',
    name: 'Weekly Digest',
    description: 'A text of your own from a server of yours, asked for again every hour.',
    defaultColSpan: SIZE.L.w,
    defaultRowSpan: SIZE.L.h,
    defaultProps: {
      label: 'Weekly digest',
      icon: 'mdiViewDashboard',
      url: '',
      refreshMinutes: 60,
      demo: true,
    },
    schema: {
      label: NAME,
      icon: ICON,
      url: {
        kind: 'string',
        label: 'Address of the digest',
        empty: 'http://my-server.local/digest',
        note: 'Without one the pane shows a sample. The server has to allow requests from Home Assistant (CORS).',
        place: 'first',
        unsets: 'demo',
        optional: true,
      },
      refreshMinutes: {
        kind: 'number',
        label: 'Asks again every',
        empty: '60',
        unit: 'minutes',
        optional: true,
      },
      demo: { kind: 'boolean', label: 'Show a sample', optional: true },
    },
    render: (p) => (
      <WeeklyDigestTile
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
        url={p.url as string}
        refreshMinutes={p.refreshMinutes as number | undefined}
        demo={p.demo as boolean | undefined}
      />
    ),
  },
  {
    type: 'HeaderTile',
    name: 'Section header',
    description: 'A title over the panes that belong together.',
    defaultColSpan: SIZE.HEADER.w,
    defaultRowSpan: SIZE.HEADER.h,
    defaultProps: { text: 'Section', accent: 'default' },
    // No field for `accent`: section rules are neutral now, so it does nothing
    // you can see. The prop stays because saved layouts carry it.
    schema: {
      text: { kind: 'string', label: 'Title', place: 'first' },
      subtitle: { kind: 'string', label: 'Subtitle', empty: 'None', place: 'first', optional: true },
    },
    render: (p) => (
      <HeaderTile
        text={p.text as string}
        subtitle={p.subtitle as string | undefined}
        accent={p.accent as never}
      />
    ),
  },
];

export const TILE_BY_TYPE: Record<string, TileRegistryEntry> = Object.fromEntries(
  TILE_REGISTRY.map((t) => [t.type, { ...t, render: (props) => t.render(withSoundRows(t, props)) }]),
);
