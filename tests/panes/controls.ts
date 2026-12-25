import type { PaneCase } from './cases';

// Panes you operate: switches, buttons, sliders, covers, climate, media, vehicle.
// Each entry is rendered at every size in panes.spec.ts. Add the variants that
// look different: on and off, a long name, nothing to show.
const garage = { entityId: 'cover.garage_door', icon: 'mdiGarage' };

export const controls: PaneCase[] = [
  ['toggle-on', 'ToggleTile', { entityId: 'light.kitchen_main', icon: 'mdiLightbulbOn' }],
  ['toggle-off', 'ToggleTile', { entityId: 'switch.porch_light', icon: 'mdiPowerPlug' }],
  // A light with a color of its own, and a name longer than a phone pane.
  [
    'toggle-long',
    'ToggleTile',
    { entityId: 'light.living_room_accent', label: 'Living room accent light behind the sofa' },
  ],
  [
    'toggle-gone',
    'ToggleTile',
    { entityId: 'switch.no_such_pump', label: 'Pond pump', icon: 'mdiWaterPump' },
  ],
  [
    'button-garage',
    'ButtonTile',
    {
      ...garage,
      buttonText: 'OPERATE',
      states: {
        open: { pill: 'OPEN', status: 'warn', buttonText: 'CLOSE' },
        closed: { pill: 'CLOSED', status: 'ok', buttonText: 'OPEN' },
      },
      confirmBeforeAction: true,
    },
  ],
  // Half open: two things to do about it.
  ['button-blinds', 'ButtonTile', { entityId: 'cover.bedroom_blinds', icon: 'mdiWindowOpen' }],
  ['button-lock', 'ButtonTile', { entityId: 'lock.tesla_model3_lock', icon: 'mdiLockOutline' }],
  // Never pressed, so its state is 'unknown'.
  ['button-press', 'ButtonTile', { entityId: 'button.tesla_model3_remote_start', icon: 'mdiEngine' }],
  ['slider-on', 'SliderTile', { entityId: 'light.living_room_dimmer', icon: 'mdiBrightness6' }],
  ['slider-off', 'SliderTile', { entityId: 'light.basement_workshop', icon: 'mdiLightbulbOn' }],
  ['slider-gone', 'SliderTile', { entityId: 'light.no_such_light', label: 'Attic', icon: 'mdiBrightness6' }],
  ['setpoint-heat', 'SetpointTile', { entityId: 'climate.living_room', icon: 'mdiHomeThermometer' }],
  ['setpoint-cool', 'SetpointTile', { entityId: 'climate.bedroom', icon: 'mdiHomeThermometer' }],
  // Two setpoints.
  ['setpoint-range', 'SetpointTile', { entityId: 'climate.sunroom', icon: 'mdiHomeThermometer' }],
  // No temperature at all: off, and without a room sensor.
  ['setpoint-off', 'SetpointTile', { entityId: 'climate.guest_ac', icon: 'mdiHomeThermometer' }],
  ['thermostat-off', 'ClimateThermostatTile', { entityId: 'climate.guest_ac' }],
  // With a room sensor there is a trend to draw, without one a scale.
  [
    'thermostat',
    'ClimateThermostatTile',
    {
      entityId: 'climate.thermostat_main',
      icon: 'mdiHomeThermometer',
      temperatureHistoryEntityId: 'sensor.main_floor_temperature',
    },
  ],
  ['thermostat-plain', 'ClimateThermostatTile', { entityId: 'climate.thermostat_main', label: 'Main floor' }],
  [
    'thermostat-few',
    'ClimateThermostatTile',
    {
      entityId: 'climate.thermostat_main',
      label: 'Setpoint only',
      showModeButtons: false,
      showFanButtons: false,
    },
  ],
  // Part of the way, shut, and one that only opens and closes.
  ['blinds', 'BlindsTile', { entityId: 'cover.bedroom_blinds', icon: 'mdiWindowOpen' }],
  ['blinds-few', 'BlindsTile', { entityId: 'cover.office_blinds', icon: 'mdiWindowOpen', slatCount: 6 }],
  ['blinds-plain', 'BlindsTile', { entityId: 'cover.garage_door', icon: 'mdiGarage' }],
  ['blinds-gone', 'BlindsTile', { entityId: 'cover.no_such', label: 'Nursery', icon: 'mdiWindowOpen' }],
  ['curtain', 'CurtainTile', { entityId: 'cover.living_room_curtains', icon: 'mdiWindowOpen' }],
  ['curtain-shut', 'CurtainTile', { entityId: 'cover.bedroom_curtains', icon: 'mdiWindowOpen' }],
  ['color', 'ColorPickerTile', { entityId: 'light.living_room_accent', icon: 'mdiPalette' }],
  // Showing white, and able to do both.
  ['color-white', 'ColorPickerTile', { entityId: 'light.reading_lamp', icon: 'mdiPalette' }],
  ['color-off', 'ColorPickerTile', { entityId: 'light.shelf_strip', icon: 'mdiPalette' }],
  // White only, warm to cool.
  ['color-warm', 'ColorPickerTile', { entityId: 'light.pantry', icon: 'mdiLightbulbOn' }],
  ['color-gone', 'ColorPickerTile', { entityId: 'light.no_such', label: 'Porch strip', icon: 'mdiPalette' }],
  [
    'ceiling',
    'LightFanTile',
    { label: 'Ceiling', lightEntityId: 'light.living_room_dimmer', fanEntityId: 'fan.ceiling_fan' },
  ],
  [
    'ceiling-off',
    'LightFanTile',
    { label: 'Porch ceiling', lightEntityId: 'light.basement_workshop', fanEntityId: 'fan.porch_fan' },
  ],
  // One of the two is not there.
  [
    'ceiling-half',
    'LightFanTile',
    { label: 'Den', lightEntityId: 'light.kitchen_main', fanEntityId: 'fan.no_such' },
  ],
  [
    'ceiling-gone',
    'LightFanTile',
    { label: 'Attic', icon: 'mdiFan', lightEntityId: 'light.no_such', fanEntityId: 'fan.no_such' },
  ],
  [
    'vacuum',
    'VacuumTile',
    {
      entityId: 'vacuum.living_room',
      icon: 'mdiRobotVacuum',
      batteryEntityId: 'sensor.living_room_vacuum_battery',
    },
  ],
  [
    'vacuum-busy',
    'VacuumTile',
    {
      entityId: 'vacuum.upstairs',
      icon: 'mdiRobotVacuum',
      batteryEntityId: 'sensor.upstairs_vacuum_battery',
    },
  ],
  [
    'vacuum-stuck',
    'VacuumTile',
    {
      entityId: 'vacuum.workshop',
      icon: 'mdiRobotVacuum',
      batteryEntityId: 'sensor.workshop_vacuum_battery',
    },
  ],
  ['vacuum-gone', 'VacuumTile', { entityId: 'vacuum.no_such', label: 'Attic', icon: 'mdiRobotVacuum' }],
  ['media', 'MediaPlayerTile', { entityId: 'media_player.living_room', icon: 'mdiMusic' }],
  ['media-cover', 'MediaPlayerTile', { entityId: 'media_player.den', icon: 'mdiMusic' }],
  // Paused, with a title longer than any pane.
  ['media-long', 'MediaPlayerTile', { entityId: 'media_player.tv', icon: 'mdiMusic' }],
  ['media-off', 'MediaPlayerTile', { entityId: 'media_player.kitchen', icon: 'mdiMusic' }],
  ['media-idle', 'MediaPlayerTile', { entityId: 'media_player.office', icon: 'mdiMusic' }],
  ['media-gone', 'MediaPlayerTile', { entityId: 'media_player.no_such', label: 'Patio', icon: 'mdiMusic' }],
  [
    'purifier',
    'AirPurifierTile',
    {
      fanEntityId: 'fan.living_room_purifier',
      pm1EntityId: 'sensor.air_pm1',
      pm25EntityId: 'sensor.air_pm25',
      pm10EntityId: 'sensor.air_pm10',
      filterLifeEntityId: 'sensor.air_filter_life',
    },
  ],
  // Smoke outside, the machine is off and its filter is done.
  [
    'purifier-bad',
    'AirPurifierTile',
    {
      label: 'Workshop air',
      fanEntityId: 'fan.workshop_purifier',
      pm25EntityId: 'sensor.workshop_pm25',
      filterLifeEntityId: 'sensor.workshop_filter_life',
    },
  ],
  // Only the machine.
  [
    'purifier-plain',
    'AirPurifierTile',
    { label: 'Nursery', fanEntityId: 'fan.living_room_purifier', pm25EntityId: 'sensor.no_such' },
  ],
  [
    'purifier-gone',
    'AirPurifierTile',
    { label: 'Attic air', fanEntityId: 'fan.no_such', pm25EntityId: 'sensor.no_such', icon: 'mdiFan' },
  ],
  [
    'vehicle',
    'VehicleTile',
    {
      entityId: 'sensor.tesla_model3',
      icon: 'mdiCarElectric',
      lockEntityId: 'lock.tesla_model3_lock',
      climateEntityId: 'climate.tesla_model3_climate',
      startEntityId: 'button.tesla_model3_remote_start',
    },
  ],
  // On the cable, with more to say. And one that runs on fuel, is low, and has nothing
  // to press.
  ['vehicle-charging', 'VehicleTile', { entityId: 'sensor.family_van', icon: 'mdiCarElectric' }],
  ['vehicle-fuel', 'VehicleTile', { entityId: 'sensor.farm_truck', icon: 'mdiCar' }],
  ['vehicle-gone', 'VehicleTile', { entityId: 'sensor.no_such', label: 'Tractor', icon: 'mdiCar' }],
  ['timer', 'TimerTile', { entityId: 'timer.oven', icon: 'mdiTimerOutline' }],
  ['timer-paused', 'TimerTile', { entityId: 'timer.tea', icon: 'mdiTimerOutline' }],
  ['timer-idle', 'TimerTile', { entityId: 'timer.irrigation', icon: 'mdiTimerOutline' }],
  ['timer-gone', 'TimerTile', { entityId: 'timer.no_such', label: 'Eggs', icon: 'mdiTimerOutline' }],
  ['scene', 'SceneButtonTile', { entityId: 'scene.movie_night', icon: 'mdiAutoFix' }],
  ['scene-long', 'SceneButtonTile', { entityId: 'scene.good_morning', icon: 'mdiWeatherSunny' }],
  // Never run, and with nothing to list.
  ['scene-bare', 'SceneButtonTile', { entityId: 'scene.away_mode', icon: 'mdiLockOutline' }],
  ['scene-gone', 'SceneButtonTile', { entityId: 'scene.no_such', label: 'Party', icon: 'mdiAutoFix' }],
  ['thermostat-gone', 'ClimateThermostatTile', { entityId: 'climate.no_such', label: 'Attic' }],
];
