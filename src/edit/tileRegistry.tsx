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

// Helper for cells inside AreaListTile rows: resolve icon strings to JSX.
function resolveAreaCells(cells: unknown): AreaCell[] {
  if (!Array.isArray(cells)) return [];
  return cells.map((c) => {
    const cell = { ...(c as Record<string, unknown>) };
    if (typeof cell.icon === 'string') {
      const path = resolveIcon(cell.icon as string);
      cell.icon = path ? <Icon path={path} size={14} /> : undefined;
    }
    return cell as unknown as AreaCell;
  });
}

function resolveAreaRows(rows: unknown): AreaRow[] {
  if (!Array.isArray(rows)) return [];
  return rows.map((r) => {
    const row = r as Record<string, unknown>;
    return { label: row.label as string, cells: resolveAreaCells(row.cells) };
  });
}

// Left empty it asks where a press is hard to take back (pane/guard.ts).
const ASK: PropDescriptor = {
  kind: 'select',
  label: 'Ask before it acts (none: only to unlock, to open a garage or a gate, to start)',
  optional: true,
  options: ['always', 'never'],
};

type Renderer = (props: Record<string, unknown>) => ReactNode;

export interface TileRegistryEntry extends TileMeta {
  render: Renderer;
}

// All registered tile types. defaultProps fills new instances; schema drives Inspector.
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
    category: 'Info',
    description: 'Single numeric value with unit and optional thresholds.',
    defaultColSpan: SIZE.S.w,
    defaultRowSpan: SIZE.S.h,
    defaultProps: { entityId: 'sensor.outdoor_temperature', icon: 'mdiThermometer' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity' },
      label: { kind: 'string', label: 'Label override', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      precision: { kind: 'number', label: 'Precision', optional: true },
      thresholds: {
        kind: 'json',
        label: 'Thresholds',
        optional: true,
        hint: '{ "warn": { "gt": 70 }, "alarm": { "gt": 85 } }',
      },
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
    category: 'Info',
    description: 'Binary entity rendered as a labeled state (e.g. OPEN / CLOSED).',
    defaultColSpan: SIZE.S.w,
    defaultRowSpan: SIZE.S.h,
    defaultProps: { entityId: 'binary_sensor.garage_door', icon: 'mdiDoor' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity', domains: ['binary_sensor'] },
      label: { kind: 'string', label: 'Label override', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      states: {
        kind: 'json',
        label: 'State map',
        optional: true,
        hint: '{ "on": {"text":"Open","status":"warn"}, "off": {"text":"Closed","status":"ok"} }',
      },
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
    category: 'Info',
    description: 'Active/clear binary alarm with pulsing accent.',
    defaultColSpan: SIZE.S.w,
    defaultRowSpan: SIZE.S.h,
    defaultProps: { entityId: 'binary_sensor.smoke_basement', icon: 'mdiSmokeDetectorVariant' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity', domains: ['binary_sensor'] },
      label: { kind: 'string', label: 'Label', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      alarmWhen: { kind: 'select', label: 'Alarm state', optional: true, options: ['on', 'off'] },
      activeText: { kind: 'string', label: 'Alarm words (e.g. High water)', optional: true },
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
    category: 'Control',
    description: 'A light or a switch: the lamp turns it on and off.',
    defaultColSpan: SIZE.S.w,
    defaultRowSpan: SIZE.S.h,
    defaultProps: { entityId: 'switch.porch_light', icon: 'mdiPowerPlug' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity', domains: ['switch', 'light', 'fan', 'input_boolean'] },
      label: { kind: 'string', label: 'Label', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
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
    category: 'Control',
    description: 'A state and the one thing to do about it: open, lock, run, press.',
    defaultColSpan: SIZE.S.w,
    defaultRowSpan: SIZE.S.h,
    defaultProps: { entityId: 'cover.garage_door', icon: 'mdiGarage' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity' },
      label: { kind: 'string', label: 'Label', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      buttonText: { kind: 'string', label: 'Button text (left out, it follows the state)', optional: true },
      service: {
        kind: 'json',
        label: 'Service override',
        optional: true,
        hint: '{ "domain":"cover", "service":"toggle" }',
      },
      states: { kind: 'json', label: 'States map', optional: true },
      ask: ASK,
      confirmMessage: {
        kind: 'string',
        label: 'Question (left out, the button and the name)',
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
    category: 'Control',
    description: 'A small thermostat: the room, its target, and the mode where there is height for it.',
    defaultColSpan: SIZE.S.w,
    defaultRowSpan: SIZE.S.h,
    defaultProps: { entityId: 'climate.living_room', icon: 'mdiHomeThermometer' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity', domains: ['climate'] },
      label: { kind: 'string', label: 'Label', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      step: { kind: 'number', label: 'Step', optional: true },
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
    category: 'Control',
    description: 'A dimmable light: on, off and how bright.',
    defaultColSpan: SIZE.S.w,
    defaultRowSpan: SIZE.S.h,
    defaultProps: { entityId: 'light.living_room_dimmer', icon: 'mdiBrightness6' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity', domains: ['light'] },
      label: { kind: 'string', label: 'Label', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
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
    category: 'Control',
    description: 'A light with colors: how bright, and a card of colors and whites to pick from.',
    defaultColSpan: SIZE.M.w,
    defaultRowSpan: SIZE.M.h,
    defaultProps: { entityId: 'light.living_room_accent', icon: 'mdiPalette' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity', domains: ['light'] },
      label: { kind: 'string', label: 'Label', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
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
    category: 'Visualization',
    description: 'Vertical tank visual that fills with liquid based on entity %.',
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
      label: { kind: 'string', label: 'Label', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      capacity: { kind: 'string', label: 'Capacity hint', optional: true },
      warnBelow: { kind: 'number', label: 'Warn below %', optional: true },
      alarmBelow: { kind: 'number', label: 'Alarm below %', optional: true },
    },
    render: (p) => (
      <TankTile
        entityId={p.entityId as string}
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
        capacity={p.capacity as string | undefined}
        warnBelow={p.warnBelow as number | undefined}
        alarmBelow={p.alarmBelow as number | undefined}
      />
    ),
  },
  {
    type: 'GaugeTile',
    name: 'Gauge',
    category: 'Visualization',
    description: '270° arc gauge for continuous values.',
    defaultColSpan: SIZE.M.w,
    defaultRowSpan: SIZE.M.h,
    defaultProps: { entityId: 'sensor.boiler_pressure', icon: 'mdiGauge', min: 0, max: 30 },
    schema: {
      entityId: { kind: 'entity', label: 'Entity' },
      label: { kind: 'string', label: 'Label', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      min: { kind: 'number', label: 'Min', optional: true },
      max: { kind: 'number', label: 'Max', optional: true },
      precision: { kind: 'number', label: 'Precision', optional: true },
      thresholds: { kind: 'json', label: 'Thresholds', optional: true },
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
    category: 'Visualization',
    description: 'Full radial percentage with center label.',
    defaultColSpan: SIZE.M.w,
    defaultRowSpan: SIZE.M.h,
    defaultProps: { entityId: 'sensor.ups_battery', icon: 'mdiBatteryHigh' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity' },
      label: { kind: 'string', label: 'Label', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      precision: { kind: 'number', label: 'Precision', optional: true },
      warnBelow: { kind: 'number', label: 'Warn below %', optional: true },
      alarmBelow: { kind: 'number', label: 'Alarm below %', optional: true },
    },
    render: (p) => (
      <DonutTile
        entityId={p.entityId as string}
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
        precision={p.precision as number | undefined}
        warnBelow={p.warnBelow as number | undefined}
        alarmBelow={p.alarmBelow as number | undefined}
      />
    ),
  },
  {
    type: 'BarTile',
    name: 'Bar',
    category: 'Visualization',
    description: 'Horizontal level meter with scale labels.',
    defaultColSpan: SIZE.S.w,
    defaultRowSpan: SIZE.S.h,
    defaultProps: { entityId: 'sensor.sump_pit_level', icon: 'mdiWater', min: 0, max: 20 },
    schema: {
      entityId: { kind: 'entity', label: 'Entity' },
      label: { kind: 'string', label: 'Label', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      min: { kind: 'number', label: 'Min', optional: true },
      max: { kind: 'number', label: 'Max', optional: true },
      precision: { kind: 'number', label: 'Precision', optional: true },
      thresholds: { kind: 'json', label: 'Thresholds', optional: true },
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
    category: 'Visualization',
    description: 'Current value with mini trend line under it.',
    defaultColSpan: SIZE.S.w,
    defaultRowSpan: SIZE.S.h,
    defaultProps: { entityId: 'sensor.outdoor_temperature', icon: 'mdiTrendingUp', points: 30 },
    schema: {
      entityId: { kind: 'entity', label: 'Entity' },
      label: { kind: 'string', label: 'Label', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      precision: { kind: 'number', label: 'Precision', optional: true },
      points: { kind: 'number', label: 'Points', optional: true },
      thresholds: { kind: 'json', label: 'Thresholds', optional: true },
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
    category: 'Visualization',
    description: 'Interactive ECharts line plot with hover crosshair + value tooltip.',
    defaultColSpan: SIZE.L.w,
    defaultRowSpan: SIZE.L.h,
    defaultProps: {
      entityId: 'sensor.power_consumption',
      icon: 'mdiChartLine',
      points: 96,
    },
    schema: {
      entityId: { kind: 'entity', label: 'Entity' },
      label: { kind: 'string', label: 'Label', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      precision: { kind: 'number', label: 'Precision', optional: true },
      points: { kind: 'number', label: 'Points', optional: true },
      hours: { kind: 'number', label: 'Hours shown (24)', optional: true },
      thresholds: { kind: 'json', label: 'Thresholds', optional: true },
    },
    render: (p) => (
      <PlotTile
        entityId={p.entityId as string}
        label={p.label as string | undefined}
        icon={iconEl(p.icon)}
        precision={p.precision as number | undefined}
        points={p.points as number | undefined}
        hours={p.hours as number | undefined}
        timeRange={p.timeRange as string | undefined}
        thresholds={p.thresholds as never}
      />
    ),
  },
  {
    type: 'HistoryBarsTile',
    name: 'History Bars',
    category: 'Visualization',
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
      label: { kind: 'string', label: 'Label', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      bars: { kind: 'number', label: 'Bar count', optional: true },
      precision: { kind: 'number', label: 'Precision', optional: true },
      attributeKey: { kind: 'string', label: 'Attribute key', optional: true },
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
    category: 'Visualization',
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
      label: { kind: 'string', label: 'Label', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      cols: { kind: 'number', label: 'Columns', optional: true },
      historyAttribute: { kind: 'string', label: 'Attribute key', optional: true },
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
    category: 'Info',
    description: 'Time and date, the day from sunrise to sunset, and the month where there is room.',
    defaultColSpan: SIZE.S.w,
    defaultRowSpan: SIZE.S.h,
    // No hour12: a new clock follows the dashboard's clock format.
    defaultProps: { icon: 'mdiClock', showSeconds: false },
    schema: {
      label: { kind: 'string', label: 'Label', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      showSeconds: { kind: 'boolean', label: 'Show seconds', optional: true },
      hour12: { kind: 'boolean', label: '12-hour format', optional: true },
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
    category: 'Info',
    description: 'Current conditions and as many forecast days as the pane has room for.',
    defaultColSpan: SIZE.L.w,
    defaultRowSpan: SIZE.L.h,
    defaultProps: { entityId: 'weather.home', icon: 'mdiWeatherPartlyCloudy' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity', domains: ['weather'] },
      label: { kind: 'string', label: 'Label', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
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
    category: 'Info',
    description: 'Camera snapshot, never cropped, with its state and the time of the picture.',
    defaultColSpan: SIZE.XL.w,
    defaultRowSpan: SIZE.XL.h,
    defaultProps: { entityId: 'camera.front_porch', icon: 'mdiCamera' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity', domains: ['camera'] },
      label: { kind: 'string', label: 'Label', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      snapshotUrl: { kind: 'string', label: 'Snapshot URL', optional: true },
      refreshSeconds: { kind: 'number', label: 'Refresh (s)', optional: true, hint: '10 when empty' },
      placeholderLabel: { kind: 'string', label: 'Placeholder label (when no image)', optional: true },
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
    category: 'Control',
    description: 'What is playing, how far in it is, and the buttons for it.',
    defaultColSpan: SIZE.M.w,
    defaultRowSpan: SIZE.M.h,
    defaultProps: { entityId: 'media_player.living_room', icon: 'mdiMusic' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity', domains: ['media_player'] },
      label: { kind: 'string', label: 'Label', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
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
    category: 'Info',
    description: 'Internet status with throughput and ping.',
    defaultColSpan: SIZE.M.w,
    defaultRowSpan: SIZE.M.h,
    // No speed sensors here: they win over the connection's own attributes, so a
    // new pane pointed at a real router would go on showing the demo's 940 down.
    // The templates set them (sampleLayouts.ts).
    defaultProps: { entityId: 'sensor.internet_status', icon: 'mdiWifi' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity' },
      label: { kind: 'string', label: 'Label', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      downloadEntityId: { kind: 'entity', label: 'Download sensor', optional: true },
      uploadEntityId: { kind: 'entity', label: 'Upload sensor', optional: true },
      pingEntityId: { kind: 'entity', label: 'Ping sensor', optional: true },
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
    category: 'Info',
    description: 'CPU / RAM / Disk bars for a host.',
    defaultColSpan: SIZE.S.w,
    defaultRowSpan: SIZE.S.h,
    defaultProps: {
      icon: 'mdiServerNetwork',
      cpuEntityId: 'sensor.ha_cpu',
      memoryEntityId: 'sensor.ha_memory',
      diskEntityId: 'sensor.ha_disk',
    },
    schema: {
      label: { kind: 'string', label: 'Label', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      cpuEntityId: { kind: 'entity', label: 'CPU entity' },
      memoryEntityId: { kind: 'entity', label: 'Memory entity' },
      diskEntityId: { kind: 'entity', label: 'Disk entity' },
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
    category: 'Visualization',
    description: 'Compass with wind speed, direction and gusts.',
    defaultColSpan: SIZE.M.w,
    defaultRowSpan: SIZE.M.h,
    defaultProps: {
      icon: 'mdiCompass',
      speedEntityId: 'sensor.wind_speed',
      directionEntityId: 'sensor.wind_direction',
    },
    schema: {
      label: { kind: 'string', label: 'Label', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      speedEntityId: { kind: 'entity', label: 'Speed entity' },
      directionEntityId: { kind: 'entity', label: 'Direction entity' },
      gustEntityId: { kind: 'entity', label: 'Gust entity', optional: true },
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
    category: 'Visualization',
    description: 'The sun on its way over the horizon, daylight left, and the moon phase.',
    defaultColSpan: SIZE.M.w,
    defaultRowSpan: SIZE.M.h,
    defaultProps: { icon: 'mdiWeatherSunny', sunEntityId: 'sun.sun', moonEntityId: 'sensor.moon_phase' },
    schema: {
      label: { kind: 'string', label: 'Label', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      sunEntityId: { kind: 'entity', label: 'Sun entity' },
      moonEntityId: { kind: 'entity', label: 'Moon entity', optional: true },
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
    category: 'Visualization',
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
      label: { kind: 'string', label: 'Label', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      gridEntityId: { kind: 'entity', label: 'Grid entity' },
      solarEntityId: { kind: 'entity', label: 'Solar entity', optional: true },
      batteryEntityId: { kind: 'entity', label: 'Battery entity', optional: true },
      homeEntityId: { kind: 'entity', label: 'Home entity' },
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
    category: 'Group',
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
      label: { kind: 'string', label: 'Label' },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      rows: { kind: 'rows', label: 'Rows', rowKind: 'area' },
    },
    render: (p) => (
      <AreaListTile label={p.label as string} icon={iconEl(p.icon)} rows={resolveAreaRows(p.rows)} />
    ),
  },
  {
    type: 'MultiMetricTile',
    name: 'Multi-Metric',
    category: 'Group',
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
      label: { kind: 'string', label: 'Label' },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      pill: { kind: 'string', label: 'Pill text', optional: true },
      columns: { kind: 'number', label: 'Columns, at most', optional: true },
      metrics: { kind: 'rows', label: 'Metrics', rowKind: 'multi-metric' },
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
    category: 'Group',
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
      label: { kind: 'string', label: 'Label' },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      pill: { kind: 'string', label: 'Pill', optional: true },
      entries: { kind: 'rows', label: 'Entries', rowKind: 'status-list' },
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
    category: 'Group',
    description: 'Who is home, where the others are, and since when.',
    defaultColSpan: SIZE.S.w,
    defaultRowSpan: SIZE.S.h,
    defaultProps: {
      label: 'Presence',
      icon: 'mdiAccountGroup',
      personIds: ['person.user_1', 'person.user_2'],
    },
    schema: {
      label: { kind: 'string', label: 'Label' },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      personIds: { kind: 'rows', label: 'People', rowKind: 'presence' },
    },
    render: (p) => (
      <PresenceListTile label={p.label as string} icon={iconEl(p.icon)} personIds={p.personIds as string[]} />
    ),
  },
  {
    type: 'IrrigationTile',
    name: 'Irrigation',
    category: 'Homestead',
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
      label: { kind: 'string', label: 'Label' },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      zones: { kind: 'rows', label: 'Zones', rowKind: 'irrigation' },
      timerEntityId: {
        kind: 'entity',
        label: 'Time left (timer or sensor)',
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
    category: 'Info',
    description: 'One person: home, away or in a zone, since when, and their week.',
    defaultColSpan: SIZE.S.w,
    defaultRowSpan: SIZE.S.h,
    defaultProps: { entityId: 'person.user_1', icon: 'mdiAccount' },
    schema: {
      entityId: { kind: 'entity', label: 'Person entity', domains: ['person'] },
      label: { kind: 'string', label: 'Label override', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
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
    category: 'Control',
    description: 'Runs a scene. From medium size up it lists what the scene sets.',
    defaultColSpan: SIZE.S.w,
    defaultRowSpan: SIZE.S.h,
    defaultProps: { entityId: 'scene.movie_night', icon: 'mdiAutoFix' },
    schema: {
      entityId: { kind: 'entity', label: 'Scene entity', domains: ['scene'] },
      label: { kind: 'string', label: 'Label override', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      status: {
        kind: 'select',
        label: 'Status color',
        optional: true,
        options: ['info', 'ok', 'warn', 'alarm', 'idle'],
      },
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
    category: 'Info',
    description: 'The next event, and the ones after it grouped by day.',
    defaultColSpan: SIZE.M.w,
    defaultRowSpan: SIZE.M.h,
    defaultProps: { entityId: 'calendar.home', icon: 'mdiCalendarMonth' },
    schema: {
      entityId: { kind: 'entity', label: 'Calendar entity', domains: ['calendar'] },
      label: { kind: 'string', label: 'Label', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      max: { kind: 'number', label: 'Max events', optional: true, hint: 'Leave empty to fill the pane' },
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
    category: 'Info',
    description: 'What is left to do, to tick off.',
    defaultColSpan: SIZE.M.w,
    defaultRowSpan: SIZE.M.h,
    defaultProps: { entityId: 'todo.house_chores', icon: 'mdiCheckboxMultipleMarked', showCompleted: true },
    schema: {
      entityId: { kind: 'entity', label: 'Todo entity', domains: ['todo'] },
      label: { kind: 'string', label: 'Label', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      showCompleted: { kind: 'boolean', label: 'Show completed', optional: true },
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
    category: 'Info',
    description: 'What happened in the house, and what Home Assistant has to say. The serious ones marked.',
    defaultColSpan: SIZE.M.w,
    defaultRowSpan: SIZE.M.h,
    // No entity: the pane finds the doors, locks and detectors of the house by itself.
    defaultProps: { icon: 'mdiBell' },
    schema: {
      entityIds: {
        kind: 'rows',
        label: 'Watch only these (none: doors, locks, alarms and detectors)',
        rowKind: 'simple-entities',
        optional: true,
      },
      label: { kind: 'string', label: 'Label', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      max: { kind: 'number', label: 'Max items', optional: true },
      entityId: { kind: 'entity', label: 'Or a sensor with a list of its own', optional: true },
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
    category: 'Control',
    description: 'What the robot is doing, its battery, when it cleaned, and what to tell it.',
    defaultColSpan: SIZE.S.w,
    defaultRowSpan: SIZE.S.h,
    defaultProps: {
      entityId: 'vacuum.living_room',
      icon: 'mdiRobotVacuum',
      batteryEntityId: 'sensor.living_room_vacuum_battery',
    },
    schema: {
      entityId: { kind: 'entity', label: 'Vacuum entity', domains: ['vacuum'] },
      label: { kind: 'string', label: 'Label', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      batteryEntityId: {
        kind: 'entity',
        label: 'Battery sensor (found by itself for most)',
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
    category: 'Homestead',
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
      label: { kind: 'string', label: 'Label' },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      weightEntityId: { kind: 'entity', label: 'Weight entity' },
      tempEntityId: { kind: 'entity', label: 'Temp entity', optional: true },
      humidityEntityId: { kind: 'entity', label: 'Humidity entity', optional: true },
      brood: {
        kind: 'json',
        label: 'Brood temperature',
        optional: true,
        hint: '{ "idealMin":90, "idealMax":96 }, or {} to check nothing (winter)',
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
    category: 'Homestead',
    description: 'Days until the next pickup, and which bin.',
    defaultColSpan: SIZE.S.w,
    defaultRowSpan: SIZE.S.h,
    defaultProps: { entityId: 'sensor.trash_pickup', icon: 'mdiTrashCan' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity' },
      label: { kind: 'string', label: 'Label', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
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
    category: 'Homestead',
    description: 'Generator state, fuel level, last run, engine hours and its weekly test.',
    defaultColSpan: SIZE.S.w,
    defaultRowSpan: SIZE.S.h,
    defaultProps: { entityId: 'sensor.generator', icon: 'mdiEngine' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity' },
      label: { kind: 'string', label: 'Label', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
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
    category: 'Homestead',
    description: 'Packages and letters waiting, and the deliveries of the week.',
    defaultColSpan: SIZE.S.w,
    defaultRowSpan: SIZE.S.h,
    defaultProps: { entityId: 'sensor.mailbox', icon: 'mdiMailbox' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity' },
      label: { kind: 'string', label: 'Label', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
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
    category: 'Info',
    description: 'A kitchen timer: the time left, a dial, start, pause and cancel.',
    defaultColSpan: SIZE.M.w,
    defaultRowSpan: SIZE.M.h,
    defaultProps: { entityId: 'timer.oven', icon: 'mdiTimerOutline' },
    schema: {
      entityId: { kind: 'entity', label: 'Timer entity', domains: ['timer'] },
      label: { kind: 'string', label: 'Label', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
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
    category: 'Info',
    description: '24-hour setpoint visualization.',
    defaultColSpan: SIZE.L.w,
    defaultRowSpan: SIZE.L.h,
    defaultProps: { entityId: 'sensor.hvac_schedule_living_room', icon: 'mdiCalendarClock' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity' },
      label: { kind: 'string', label: 'Label', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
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
    category: 'Control',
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
      entityId: { kind: 'entity', label: 'Climate entity', domains: ['climate'] },
      label: { kind: 'string', label: 'Label', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      showModeButtons: { kind: 'boolean', label: 'Show mode buttons', optional: true },
      showFanButtons: { kind: 'boolean', label: 'Show fan buttons', optional: true },
      showPresetButtons: { kind: 'boolean', label: 'Show preset (wide panes)', optional: true },
      showHumidity: { kind: 'boolean', label: 'Show humidity', optional: true },
      showAction: { kind: 'boolean', label: 'Show what it is doing', optional: true },
      temperatureHistoryEntityId: {
        kind: 'entity',
        label: 'Room temperature sensor (draws the trend)',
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
    category: 'Control',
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
      label: { kind: 'string', label: 'Label' },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      fanEntityId: { kind: 'entity', label: 'Fan entity', domains: ['fan'] },
      pm1EntityId: { kind: 'entity', label: 'PM1 entity', optional: true },
      pm25EntityId: { kind: 'entity', label: 'PM2.5 entity' },
      pm10EntityId: { kind: 'entity', label: 'PM10 entity', optional: true },
      filterLifeEntityId: { kind: 'entity', label: 'Filter life entity', optional: true },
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
    category: 'Control',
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
      label: { kind: 'string', label: 'Label' },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      lightEntityId: { kind: 'entity', label: 'Light entity', domains: ['light'] },
      fanEntityId: { kind: 'entity', label: 'Fan entity', domains: ['fan'] },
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
    category: 'Control',
    description: 'A window whose curtains stand where the real ones do, with position and open, stop, close.',
    defaultColSpan: SIZE.M.w,
    defaultRowSpan: SIZE.M.h,
    defaultProps: { entityId: 'cover.living_room_curtains', icon: 'mdiCurtains' },
    schema: {
      entityId: { kind: 'entity', label: 'Cover entity', domains: ['cover'] },
      label: { kind: 'string', label: 'Label', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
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
    category: 'Info',
    description: 'How full the NAS is, what is free, throughput and users.',
    defaultColSpan: SIZE.M.w,
    defaultRowSpan: SIZE.M.h,
    defaultProps: { entityId: 'sensor.nas_storage', icon: 'mdiNas' },
    schema: {
      entityId: { kind: 'entity', label: 'Storage entity' },
      label: { kind: 'string', label: 'Label', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
    },
    render: (p) => (
      <NASTile entityId={p.entityId as string} label={p.label as string | undefined} icon={iconEl(p.icon)} />
    ),
  },
  {
    type: 'SpeedTestTile',
    name: 'Speed Test',
    category: 'Info',
    description: 'The last speed test, the results of a week, and a button to run one.',
    defaultColSpan: SIZE.M.w,
    defaultRowSpan: SIZE.M.h,
    defaultProps: { entityId: 'sensor.speedtest', icon: 'mdiSpeedometer' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity' },
      label: { kind: 'string', label: 'Label', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      runService: {
        kind: 'json',
        label: 'Run-test service',
        optional: true,
        hint: '{ "domain":"homeassistant", "service":"update_entity" }',
      },
      downloadEntityId: { kind: 'entity', label: 'Download sensor', optional: true },
      uploadEntityId: { kind: 'entity', label: 'Upload sensor', optional: true },
      pingEntityId: { kind: 'entity', label: 'Ping sensor', optional: true },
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
    category: 'Info',
    description: 'Starlink throughput, ping, uptime and how much of the sky is blocked.',
    defaultColSpan: SIZE.M.w,
    defaultRowSpan: SIZE.M.h,
    defaultProps: { entityId: 'sensor.starlink', icon: 'mdiSatelliteUplink' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity' },
      label: { kind: 'string', label: 'Label', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      downloadEntityId: { kind: 'entity', label: 'Download sensor', optional: true },
      uploadEntityId: { kind: 'entity', label: 'Upload sensor', optional: true },
      pingEntityId: { kind: 'entity', label: 'Ping sensor', optional: true },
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
    category: 'Info',
    description: 'UniFi gateway: throughput, WAN state, clients, uptime and load.',
    defaultColSpan: SIZE.S.w,
    defaultRowSpan: SIZE.S.h,
    defaultProps: { entityId: 'sensor.udm', icon: 'mdiRouterNetwork' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity' },
      label: { kind: 'string', label: 'Label', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      downloadEntityId: { kind: 'entity', label: 'Download sensor', optional: true },
      uploadEntityId: { kind: 'entity', label: 'Upload sensor', optional: true },
      cpuEntityId: { kind: 'entity', label: 'CPU sensor', optional: true },
      memoryEntityId: { kind: 'entity', label: 'Memory sensor', optional: true },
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
    category: 'Control',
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
      entityId: { kind: 'entity', label: 'Vehicle status entity' },
      label: { kind: 'string', label: 'Label', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      lockEntityId: { kind: 'entity', label: 'Lock entity', optional: true, domains: ['lock'] },
      climateEntityId: { kind: 'entity', label: 'Climate entity', optional: true, domains: ['climate'] },
      rangeEntityId: { kind: 'entity', label: 'Range sensor', optional: true, domains: ['sensor'] },
      chargingEntityId: {
        kind: 'entity',
        label: 'Charging sensor',
        optional: true,
        domains: ['binary_sensor', 'sensor'],
      },
      odometerEntityId: { kind: 'entity', label: 'Odometer sensor', optional: true, domains: ['sensor'] },
      tiresEntityId: { kind: 'entity', label: 'Tire pressure sensor', optional: true, domains: ['sensor'] },
      startEntityId: {
        kind: 'entity',
        label: 'Remote start entity',
        optional: true,
        domains: ['button', 'input_button', 'script', 'switch'],
      },
      startService: {
        kind: 'json',
        label: 'Remote start service (override)',
        optional: true,
        hint: '{ "domain":"button", "service":"press" }',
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
    category: 'Info',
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
      label: { kind: 'string', label: 'Label' },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      washerEntityId: { kind: 'entity', label: 'Washer entity' },
      dryerEntityId: { kind: 'entity', label: 'Dryer entity' },
      washerFinishEntityId: { kind: 'entity', label: 'Washer done-at sensor', optional: true },
      dryerFinishEntityId: { kind: 'entity', label: 'Dryer done-at sensor', optional: true },
      washerExtras: {
        kind: 'json',
        label: 'Washer extras',
        optional: true,
        hint: '[{ "label":"Door", "entityId":"binary_sensor.washer_door" }]',
      },
      dryerExtras: {
        kind: 'json',
        label: 'Dryer extras',
        optional: true,
        hint: '[{ "label":"Door", "entityId":"binary_sensor.dryer_door" }]',
      },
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
    category: 'Visualization',
    description: 'Source → consumer flow ribbons with proportional widths.',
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
      label: { kind: 'string', label: 'Label' },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      sources: {
        kind: 'json',
        label: 'Sources',
        hint: '[{ "entityId":"sensor.grid_power", "label":"Grid" }, ...]. A role of solar, grid or battery sets the color when the name does not.',
      },
      consumers: {
        kind: 'json',
        label: 'Consumers',
        hint: '[{ "entityId":"sensor.home_consumption", "label":"Home" }, ...]',
      },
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
    category: 'Info',
    description: 'Days, or hours and minutes, until a date, with optional repeat.',
    defaultColSpan: SIZE.S.w,
    defaultRowSpan: SIZE.S.h,
    defaultProps: { entityId: 'sensor.vacation_countdown', icon: 'mdiTimerOutline' },
    schema: {
      entityId: { kind: 'entity', label: 'Entity', optional: true },
      label: { kind: 'string', label: 'Label', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      targetIso: {
        kind: 'string',
        label: 'Target ISO',
        optional: true,
        hint: '2026-06-06, or with a time 2026-06-06T15:00:00',
      },
      repeat: {
        kind: 'select',
        label: 'Repeat',
        optional: true,
        options: ['none', 'daily', 'weekly', 'monthly', 'yearly'],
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
    category: 'Visualization',
    description:
      'A radar map from another site (Windy, RainViewer, NOAA). Paste its embed link in the inspector.',
    defaultColSpan: SIZE.XL.w,
    defaultRowSpan: SIZE.XL.h,
    defaultProps: {
      label: 'Radar',
      icon: 'mdiWeatherPouring',
      iframeUrl: '',
    },
    schema: {
      label: { kind: 'string', label: 'Label' },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      iframeUrl: {
        kind: 'string',
        label: 'Iframe URL',
        optional: true,
        hint: 'e.g. https://embed.windy.com/embed.html?...',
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
    category: 'Info',
    description:
      'One machine: the time left with its progress, temperatures, or since when it has been idle.',
    defaultColSpan: SIZE.S.w,
    defaultRowSpan: SIZE.S.h,
    defaultProps: { entityId: 'sensor.dishwasher', icon: 'mdiDishwasher' },
    schema: {
      entityId: { kind: 'entity', label: 'Appliance entity' },
      label: { kind: 'string', label: 'Label', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      showCycle: { kind: 'boolean', label: 'Show cycle', optional: true },
      showTimeRemaining: { kind: 'boolean', label: 'Show time remaining', optional: true },
      showPower: { kind: 'boolean', label: 'Show power', optional: true },
      showTemps: { kind: 'boolean', label: 'Show temps', optional: true },
      showDoor: { kind: 'boolean', label: 'Show door', optional: true },
      finishEntityId: { kind: 'entity', label: 'Done-at sensor', optional: true },
      powerEntityId: { kind: 'entity', label: 'Power sensor', optional: true },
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
    category: 'Info',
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
      label: { kind: 'string', label: 'Label' },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      hosts: {
        kind: 'json',
        label: 'Hosts',
        hint: '[{ "name":"HA", "cpuEntityId":"sensor.ha_cpu", "memoryEntityId":"sensor.ha_memory", "diskEntityId":"sensor.ha_disk", "uptimeEntityId":"sensor.ha_uptime", "statusEntityId":"binary_sensor.ha_up" }]',
      },
    },
    render: (p) => <HomelabTile label={p.label as string} icon={iconEl(p.icon)} hosts={p.hosts as never} />,
  },
  // ---- round-6 additions ------------------------------------------------
  {
    type: 'BlindsTile',
    name: 'Blinds',
    category: 'Control',
    description: 'A window whose blind hangs where the real one does, with position and open, stop, close.',
    defaultColSpan: SIZE.M.w,
    defaultRowSpan: SIZE.M.h,
    defaultProps: { entityId: 'cover.bedroom_blinds', icon: 'mdiBlinds' },
    schema: {
      entityId: { kind: 'entity', label: 'Cover entity', domains: ['cover'] },
      label: { kind: 'string', label: 'Label', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      slatCount: { kind: 'number', label: 'Slats (left out, by height)', optional: true },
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
    category: 'Info',
    description:
      'Pulls weekly digest text from a custom endpoint. Default URL is empty so a SAMPLE digest renders out of the box; set your own URL in the inspector. Server must allow CORS from the HA origin.',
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
      label: { kind: 'string', label: 'Label', optional: true },
      icon: { kind: 'icon', label: 'Icon', optional: true },
      url: {
        kind: 'string',
        label: 'URL',
        optional: true,
        hint: 'e.g. http://my-host.local:3000/api/digest/weekly (leave blank to show SAMPLE)',
      },
      refreshMinutes: { kind: 'number', label: 'Refresh (min)', optional: true },
      demo: { kind: 'boolean', label: 'Demo mode (skip fetch, show sample)', optional: true },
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
    name: 'Section Header',
    category: 'Misc',
    description: 'Plain text header for organizing tiles into named groups on a page.',
    defaultColSpan: SIZE.HEADER.w,
    defaultRowSpan: SIZE.HEADER.h,
    defaultProps: { text: 'Section', accent: 'default' },
    // No field for `accent`: section rules are neutral now, so it does nothing
    // you can see. The prop stays because saved layouts carry it.
    schema: {
      text: { kind: 'string', label: 'Text' },
      subtitle: { kind: 'string', label: 'Subtitle', optional: true },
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
  TILE_REGISTRY.map((t) => [t.type, t]),
);

export const TILE_CATEGORIES = ['Visualization', 'Control', 'Info', 'Group', 'Homestead'] as const;
