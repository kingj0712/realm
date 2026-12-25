// What goes with a reading: the ends of its scale, the limits everybody agrees on, and an
// icon. Pure.
//
// Notes to self: there is a limit for two kinds of things and no more. An invented one is
// a false alarm at three in the morning, and nobody finds out where it came from.
import type { Thresholds } from '../../components/pane/thresholds';
import { parseNumber } from '../../format/value';
import type { House, Thing } from '../../house';
import { ICON_LIBRARY } from '../iconLookup';
import {
  all,
  classIs,
  has,
  isA,
  isChangedBattery,
  isDiskUse,
  isFreezer,
  isTankLevel,
  isTemperature,
  own,
} from './about';

export interface Scale {
  min: number;
  max: number;
}

const FAHRENHEIT = /F$/;

// For a number that has no known range: the next round one that leaves room above it.
function roundAbove(value: number): number {
  const target = Math.max(1, Math.abs(value) * 1.25);
  const ten = 10 ** Math.floor(Math.log10(target));
  return ([1, 2, 5, 10].find((step) => step * ten >= target) ?? 10) * ten;
}

// The scales that are known, narrow before wide: the first one the reading is on.
function scalesOf(thing: Thing, house: House): Scale[] {
  const { unit = '', deviceClass } = thing;
  const s = (min: number, max: number): Scale => ({ min, max });
  if (isTemperature(thing)) {
    const cold = isFreezer(thing, house);
    const isBelow = (least: number) => (parseNumber(thing.seen.state) ?? least) < least;
    const outside = all(thing, /\b(outdoor|outside|feels|dew ?point|garden|terrace|au(ß|ss)en\w*)\b/);
    if (FAHRENHEIT.test(unit)) {
      return cold
        ? [s(-20, 40)]
        : outside
          ? [s(-20, 120)]
          : [isBelow(40) ? s(-20, 60) : s(40, 100), s(0, 200), s(-40, 500)];
    }
    return cold
      ? [s(-30, 10)]
      : outside
        ? [s(-20, 50)]
        : [isBelow(0) ? s(-30, 20) : s(0, 40), s(0, 100), s(-40, 300)];
  }
  if (unit === '%') return [s(0, 100)];
  switch (deviceClass) {
    case 'carbon_dioxide':
      return [s(400, 2000), s(400, 5000)];
    case 'pm25':
    case 'pm10':
    case 'pm1':
      return [s(0, 100), s(0, 500)];
    case 'atmospheric_pressure':
      return unit === 'inHg' ? [s(28, 31)] : [s(960, 1060)];
    case 'ph':
      return [s(0, 14)];
    case 'signal_strength':
      return [s(-100, 0)];
    case 'sound_pressure':
      return [s(0, 120)];
    case 'wind_direction':
      return [s(0, 360)];
    case 'voltage':
      return [s(0, 5), s(0, 15), s(0, 60), s(90, 140), s(200, 260), s(360, 440)];
    case 'current':
      return [s(0, 16), s(0, 32), s(0, 100)];
    case 'pressure':
      if (unit === 'bar') return [s(0, 4), s(0, 10)];
      if (unit === 'psi') return [s(0, 30), s(0, 100), s(0, 200)];
      break;
    case 'illuminance':
      return [s(0, 1000), s(0, 10_000), s(0, 100_000)];
  }
  return [];
}

export function scaleOf(thing: Thing, house: House): Scale {
  const value = parseNumber(thing.seen.state) ?? 0;
  const known = scalesOf(thing, house).find(({ min, max }) => value >= min && value <= max);
  if (known) return known;
  // A slider in Home Assistant knows its own ends.
  const { min, max } = thing.seen.attributes;
  if (typeof min === 'number' && typeof max === 'number' && min < max) return { min, max };
  const top = roundAbove(value);
  return value < 0 ? { min: -top, max: top } : { min: 0, max: top };
}

// Empty for nearly everything.
export function limitsFor(thing: Thing, house: House): Thresholds | undefined {
  if (isChangedBattery(thing, house)) return { warn: { lt: 20 }, alarm: { lt: 10 } };
  if (isFreezer(thing, house)) return { alarm: { gt: FAHRENHEIT.test(thing.unit ?? '') ? 15 : -9 } };
  return undefined;
}

// "mdi:water-pump" is mdiWaterPump here, if the library has it. Home Assistant has 7,000
// of them and Realm carries the ones a house needs.
export const ourIcon = (icon: unknown): string | undefined => {
  if (typeof icon !== 'string' || !icon.startsWith('mdi:')) return undefined;
  const name = icon.slice(4).replace(/(^|-)([a-z0-9])/g, (_, __, letter: string) => letter.toUpperCase());
  return `mdi${name}` in ICON_LIBRARY ? `mdi${name}` : undefined;
};

const BY_CLASS: Record<string, string> = {
  temperature: 'mdiThermometer',
  humidity: 'mdiWaterPercent',
  moisture: 'mdiWaterPercent',
  battery: 'mdiBatteryHigh',
  battery_charging: 'mdiBatteryHigh',
  power: 'mdiFlash',
  energy: 'mdiFlash',
  energy_storage: 'mdiBatteryHigh',
  current: 'mdiFlash',
  voltage: 'mdiFlash',
  gas: 'mdiFire',
  water: 'mdiWater',
  volume_storage: 'mdiBarrel',
  volume_flow_rate: 'mdiWater',
  pressure: 'mdiGauge',
  atmospheric_pressure: 'mdiGauge',
  carbon_dioxide: 'mdiMoleculeCo2',
  carbon_monoxide: 'mdiMoleculeCo',
  pm1: 'mdiAirFilter',
  pm25: 'mdiAirFilter',
  pm10: 'mdiAirFilter',
  aqi: 'mdiAirFilter',
  illuminance: 'mdiWeatherSunny',
  irradiance: 'mdiWeatherSunny',
  wind_speed: 'mdiWeatherWindy',
  wind_direction: 'mdiCompass',
  precipitation: 'mdiWeatherPouring',
  precipitation_intensity: 'mdiWeatherPouring',
  data_rate: 'mdiSpeedometer',
  data_size: 'mdiHarddisk',
  signal_strength: 'mdiWifi',
  speed: 'mdiSpeedometer',
  weight: 'mdiScale',
  distance: 'mdiRuler',
  duration: 'mdiTimerOutline',
  timestamp: 'mdiClock',
  date: 'mdiCalendarMonth',
  monetary: 'mdiCash',
  door: 'mdiDoor',
  window: 'mdiWindowClosed',
  garage_door: 'mdiGarage',
  opening: 'mdiDoor',
  motion: 'mdiMotionSensor',
  occupancy: 'mdiMotionSensor',
  presence: 'mdiMotionSensor',
  smoke: 'mdiSmokeDetectorVariant',
  connectivity: 'mdiWifi',
  running: 'mdiCog',
  problem: 'mdiAlertOutline',
  safety: 'mdiShieldHome',
  tamper: 'mdiShieldHome',
  lock: 'mdiLockOutline',
  plug: 'mdiPowerPlug',
  outlet: 'mdiPowerPlug',
  heat: 'mdiFire',
  cold: 'mdiWeatherSnowy',
  vibration: 'mdiMotionSensor',
  sound: 'mdiMusic',
  update: 'mdiPackageUp',
};
const BY_DOMAIN: Record<string, string> = {
  light: 'mdiLightbulbOn',
  switch: 'mdiPowerPlug',
  input_boolean: 'mdiToggleSwitch',
  automation: 'mdiRobot',
  script: 'mdiScriptText',
  scene: 'mdiAutoFix',
  button: 'mdiGestureTapButton',
  input_button: 'mdiGestureTapButton',
  fan: 'mdiFan',
  climate: 'mdiHomeThermometer',
  water_heater: 'mdiWaterBoiler',
  humidifier: 'mdiAirHumidifier',
  lock: 'mdiLockOutline',
  cover: 'mdiWindowOpen',
  valve: 'mdiPipeValve',
  siren: 'mdiAlarmLight',
  alarm_control_panel: 'mdiShieldHome',
  person: 'mdiAccount',
  device_tracker: 'mdiMapMarker',
  media_player: 'mdiMusic',
  remote: 'mdiRemote',
  camera: 'mdiCamera',
  image: 'mdiCamera',
  vacuum: 'mdiRobotVacuum',
  lawn_mower: 'mdiRobotMower',
  weather: 'mdiWeatherPartlyCloudy',
  sun: 'mdiWeatherSunny',
  calendar: 'mdiCalendarMonth',
  todo: 'mdiCheckboxMultipleMarked',
  timer: 'mdiTimerOutline',
  schedule: 'mdiCalendarClock',
  counter: 'mdiCounter',
  update: 'mdiPackageUp',
  select: 'mdiFormatListBulleted',
  input_select: 'mdiFormatListBulleted',
  number: 'mdiTune',
  input_number: 'mdiTune',
  date: 'mdiCalendarMonth',
  time: 'mdiClock',
  datetime: 'mdiCalendarClock',
  input_datetime: 'mdiCalendarClock',
  event: 'mdiBell',
};

// A machine is recognized by its name, and so is its picture.
const MACHINES: ReadonlyArray<readonly [RegExp, string]> = [
  [/\b(dish ?washer|geschirrsp(ü|u)ler|lave vaisselle|lavavajillas)\b/, 'mdiDishwasher'],
  [/\b(dryer|tumble|trockner|s(è|e)che linge|secadora)\b/, 'mdiTumbleDryer'],
  [/\b(washer|washing machine|waschmaschine|lave linge|lavadora)\b/, 'mdiWashingMachine'],
  [/\b(oven|stove\w*|hob|cooker|backofen)\b/, 'mdiStove'],
  [/\bmicrowave\b/, 'mdiMicrowave'],
  [/\b(fridge|refrigerator|freezer|k(ü|u)hlschrank)\b/, 'mdiFridge'],
  [/\b(3d|bambu|prusa|octoprint)\b.*\bprint|\bprint\w*\b.*\b(3d|nozzle|status)\b/, 'mdiPrinter3d'],
  [/\bprinter\b/, 'mdiPrinter'],
  [/\b(wallbox|charger|ev)\b/, 'mdiEvStation'],
];

export function iconFor(thing: Thing): string {
  const set = ourIcon(thing.seen.attributes.icon);
  if (set) return set;
  const { deviceClass = '', domain } = thing;
  if (isTankLevel(thing)) return all(thing, /\bsalt|softener\b/) ? 'mdiShakerOutline' : 'mdiBarrel';
  if (isDiskUse(thing)) return 'mdiHarddisk';
  if (deviceClass === 'moisture' && isA(thing, 'binary_sensor')) return 'mdiWaterAlert';
  if (deviceClass === 'gas' && isA(thing, 'binary_sensor')) return 'mdiAlertOutline';
  if (deviceClass === 'running' && all(thing, /\bpump\b/)) return 'mdiWaterPump';
  if (domain === 'cover') {
    if (classIs(thing, 'garage')) return 'mdiGarage';
    if (classIs(thing, 'gate')) return 'mdiGate';
    if (classIs(thing, 'door')) return 'mdiDoor';
    if (classIs(thing, 'curtain')) return 'mdiCurtains';
    return 'mdiBlinds';
  }
  if (domain === 'switch') {
    if (all(thing, /\b(light|lamp|licht|lampe|lumi(è|e)re|luz)\b/)) return 'mdiLightbulbOn';
    if (all(thing, /\b(pump|fountain|pumpe)\b/)) return 'mdiWaterPump';
    if (all(thing, /\b(fan|ventilator)\b/)) return 'mdiFan';
  }
  if (has(thing, 'percentage') && own(thing, /purif/)) return 'mdiAirPurifier';
  if (domain === 'sensor' && !thing.numeric && deviceClass !== 'timestamp' && deviceClass !== 'date') {
    const machine = MACHINES.find(([name]) => all(thing, name));
    if (machine) return machine[1];
  }
  if (deviceClass === 'tv') return 'mdiTelevision';
  return BY_CLASS[deviceClass] ?? BY_DOMAIN[domain] ?? (thing.numeric ? 'mdiGauge' : 'mdiInformationOutline');
}
