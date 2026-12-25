import type { PaneCase } from './cases';

// Panes that are a chart or a ring: plot, sparkline, bars, heatmap, donut, schedule, energy.
// Each entry is rendered at every size in panes.spec.ts. Add the variants that
// look different: on and off, a long name, nothing to show.
const GRID = { entityId: 'sensor.grid_power', label: 'GRID' };
const SOLAR = { entityId: 'sensor.solar_power', label: 'SOLAR' };
const BATTERY = { entityId: 'sensor.battery_power', label: 'BATTERY' };
const HOME = { entityId: 'sensor.home_consumption', label: 'HOME' };

const HOME_OFF = { entityId: 'sensor.no_home', label: 'HOME' };

export const charts: PaneCase[] = [
  // Plot: a plain level, limits that are crossed, an amount from zero, a name
  // that is too long, a word instead of a number, no such device.
  [
    'plot-temp',
    'PlotTile',
    { entityId: 'sensor.outdoor_temperature', label: 'Temp trend', precision: 0, points: 96 },
  ],
  [
    'plot-limits',
    'PlotTile',
    {
      entityId: 'sensor.basement_humidity',
      icon: 'mdiWaterPercent',
      precision: 0,
      points: 96,
      thresholds: { warn: { gt: 70 }, alarm: { gt: 85 } },
    },
  ],
  [
    'plot-power',
    'PlotTile',
    {
      entityId: 'sensor.power_consumption',
      icon: 'mdiChartLine',
      precision: 2,
      points: 60,
      timeRange: '60m',
    },
  ],
  ['plot-minutes', 'PlotTile', { entityId: 'sensor.outdoor_temperature', timeRange: '90m' }],
  ['plot-word', 'PlotTile', { entityId: 'sensor.washing_machine', icon: 'mdiChartLine' }],
  ['plot-missing', 'PlotTile', { entityId: '', label: 'No device', icon: 'mdiChartLine' }],

  // Sparkline.
  [
    'spark-temp',
    'SparklineTile',
    { entityId: 'sensor.outdoor_temperature', icon: 'mdiThermometer', precision: 1 },
  ],
  [
    'spark-hive',
    'SparklineTile',
    { entityId: 'sensor.beehive_weight', label: 'Hive weight, barn', precision: 1 },
  ],
  [
    'spark-limits',
    'SparklineTile',
    {
      entityId: 'sensor.basement_humidity',
      icon: 'mdiWaterPercent',
      precision: 0,
      thresholds: { warn: { gt: 70 }, alarm: { gt: 85 } },
    },
  ],

  // Daily figures: from the attribute (14 and 28 days), and from the recorder
  // for a sensor that has no such attribute, which is every real one.
  [
    'bars-14',
    'HistoryBarsTile',
    { entityId: 'sensor.daily_energy', icon: 'mdiChartBar', bars: 14, attributeKey: 'history_28d' },
  ],
  [
    'bars-28',
    'HistoryBarsTile',
    { entityId: 'sensor.daily_energy', icon: 'mdiChartBar', bars: 28, attributeKey: 'history_28d' },
  ],
  [
    'bars-recorder',
    'HistoryBarsTile',
    { entityId: 'sensor.wind_speed', icon: 'mdiChartBar', bars: 10, precision: 1 },
  ],
  // What a real house has: a meter that never starts over, one that counts back, and a
  // reading.
  ['bars-meter', 'HistoryBarsTile', { entityId: 'sensor.house_meter', icon: 'mdiChartBar', bars: 14 }],
  ['bars-meter-28', 'HistoryBarsTile', { entityId: 'sensor.house_meter', bars: 28 }],
  ['bars-net', 'HistoryBarsTile', { entityId: 'sensor.grid_meter', icon: 'mdiChartBar', bars: 14 }],
  ['bars-reading', 'HistoryBarsTile', { entityId: 'sensor.outdoor_temperature', bars: 14 }],
  ['bars-three', 'HistoryBarsTile', { entityId: 'sensor.house_meter', bars: 3 }],
  ['heat-meter', 'HeatmapTile', { entityId: 'sensor.house_meter', icon: 'mdiCalendarMonth' }],
  ['heat-net', 'HeatmapTile', { entityId: 'sensor.grid_meter', icon: 'mdiCalendarMonth' }],
  ['heat-reading', 'HeatmapTile', { entityId: 'sensor.outdoor_temperature' }],
  ['heat', 'HeatmapTile', { entityId: 'sensor.daily_energy', icon: 'mdiChartTimelineVariant' }],
  ['heat-recorder', 'HeatmapTile', { entityId: 'sensor.power_consumption' }],
  [
    'heat-empty',
    'HeatmapTile',
    { entityId: 'sensor.daily_energy', label: 'Heat', historyAttribute: 'friendly_name' },
  ],

  // Ring: fine, low, act now, and not a number.
  ['donut-ups', 'DonutTile', { entityId: 'sensor.ups_battery', icon: 'mdiBatteryHigh' }],
  ['donut-low', 'DonutTile', { entityId: 'sensor.softener_salt', icon: 'mdiShakerOutline' }],
  [
    'donut-alarm',
    'DonutTile',
    { entityId: 'sensor.propane_level', label: 'Freezer battery', warnBelow: 40, alarmBelow: 20 },
  ],

  // Bar: no limits, limits on both sides, a low mark.
  [
    'bar-sump',
    'BarTile',
    { entityId: 'sensor.sump_pit_level', icon: 'mdiWater', min: 0, max: 20, precision: 1 },
  ],
  [
    'bar-limits',
    'BarTile',
    {
      entityId: 'sensor.sump_pit_level',
      label: 'Sump, with limits',
      min: 0,
      max: 20,
      precision: 1,
      thresholds: { warn: { gt: 10 }, alarm: { gt: 16 } },
    },
  ],
  [
    'bar-salt',
    'BarTile',
    {
      entityId: 'sensor.softener_salt',
      label: 'Softener salt',
      icon: 'mdiShakerOutline',
      min: 0,
      max: 100,
      precision: 0,
      thresholds: { warn: { lt: 25 }, alarm: { lt: 10 } },
    },
  ],

  ['sched', 'HVACScheduleTile', { entityId: 'sensor.hvac_schedule_living_room', icon: 'mdiCalendarClock' }],
  ['sched-empty', 'HVACScheduleTile', { entityId: 'sensor.outdoor_temperature', label: 'No schedule' }],

  // Energy: everything, a house with only a meter, and one that exports (the
  // demo battery reads negative, so here it plays the grid meter).
  [
    'flow',
    'EnergyFlowTile',
    {
      label: 'Energy',
      icon: 'mdiFlash',
      gridEntityId: 'sensor.grid_power',
      solarEntityId: 'sensor.solar_power',
      batteryEntityId: 'sensor.battery_power',
      homeEntityId: 'sensor.home_consumption',
    },
  ],
  [
    'flow-grid-only',
    'EnergyFlowTile',
    {
      label: 'Grid only',
      icon: 'mdiFlash',
      gridEntityId: 'sensor.grid_power',
      homeEntityId: 'sensor.grid_power',
    },
  ],
  [
    'flow-export',
    'EnergyFlowTile',
    {
      label: 'Exporting',
      icon: 'mdiFlash',
      gridEntityId: 'sensor.battery_power',
      solarEntityId: 'sensor.solar_power',
      homeEntityId: 'sensor.power_consumption',
    },
  ],
  ['flow-missing', 'EnergyFlowTile', { label: 'Energy', gridEntityId: 'sensor.no_grid', homeEntityId: '' }],
  [
    'sankey',
    'SankeyTile',
    {
      label: 'Power flow',
      icon: 'mdiTransmissionTower',
      sources: [GRID, SOLAR, BATTERY],
      consumers: [HOME],
    },
  ],
  [
    'sankey-circuit',
    'SankeyTile',
    {
      label: 'One circuit',
      icon: 'mdiTransmissionTower',
      sources: [GRID, SOLAR],
      consumers: [{ entityId: 'sensor.power_consumption', label: 'CIRCUITS' }],
    },
  ],
  [
    'sankey-loads',
    'SankeyTile',
    {
      label: 'Loads',
      icon: 'mdiTransmissionTower',
      sources: [SOLAR, GRID, BATTERY],
      consumers: [
        { entityId: 'sensor.kitchen_power', label: 'Kitchen' },
        { entityId: 'sensor.water_heater_power', label: 'Water heater' },
        { entityId: 'sensor.laundry_power', label: 'Laundry' },
        { entityId: 'sensor.lights_power', label: 'Lights' },
      ],
    },
  ],
  [
    'sankey-idle',
    'SankeyTile',
    {
      label: 'No readings',
      sources: [{ entityId: 'sensor.no_solar', label: 'SOLAR' }],
      consumers: [HOME_OFF],
    },
  ],
  ['sankey-none', 'SankeyTile', { label: 'Not set up', sources: [], consumers: [] }],
];
