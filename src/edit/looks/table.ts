// Every type of pane as a look: what it needs, what it can take, and for what it is the
// first guess. docs/design/editor.md section 4.
//
// Notes to self:
// - A new type goes in here too. looks.test.ts fails for one that is missing, for a prop
//   that its schema does not have, and for a look without a size that is 12 columns wide.
// - The order in the file is the order in the gallery.
// - The scores in `fits` are only compared with each other. For one entity: 90 is a pane
//   made for its domain, 80 the control or the picture made for its kind, 50 the plain
//   number, 40 and less another way to draw it. For a device: 100 and up for a pane that
//   is about the whole machine, and ten more for every place that is filled.
// - Read the list that looks.report.test.ts writes after every change. The mistakes are
//   never where one looks for them.
import type { House, Thing } from '../../house';
import {
  all,
  classIs,
  deviceOf,
  has,
  interestOf,
  isA,
  isAhead,
  isBattery,
  isCar,
  isCharging,
  isCpu,
  isDate,
  isDiskUse,
  isDownload,
  isDryer,
  isFillLevel,
  isFinish,
  isHazard,
  isMachineState,
  isMemory,
  isMeter,
  isOdometer,
  isOpening,
  isPercent,
  isPing,
  isPower,
  isPresence,
  isRange,
  isRoomTemperature,
  isSupply,
  isTankLevel,
  isTemperature,
  isTires,
  isUpload,
  isWasher,
  isWayIn,
  own,
} from './about';
import { limitsFor, scaleOf } from './scales';
import type { Look, Match, Props, Slot } from './types';
import { energyProps, hostsOf, powerFlowProps, roomsProps } from './whole';

const yes = (answer: boolean, score = 1): number => (answer ? score : 0);
const slot = (
  prop: string,
  role: string,
  name: string,
  match: Match,
  from: Slot['from'] = 'device',
): Slot => ({
  prop,
  role,
  name,
  match,
  from,
});

// ---- places several panes have ------------------------------------------------------

const DOWNLOAD = slot('downloadEntityId', 'download', 'Download speed', (t) => yes(isDownload(t)));
const UPLOAD = slot('uploadEntityId', 'upload', 'Upload speed', (t) => yes(isUpload(t)));
const PING = slot('pingEntityId', 'ping', 'Ping', (t) => yes(isPing(t)));
const CPU = slot('cpuEntityId', 'cpu', 'Processor', (t) =>
  yes(isCpu(t), own(t, /total|usage|use\b/) ? 2 : 1),
);
const MEMORY = slot('memoryEntityId', 'memory', 'Memory', (t) =>
  yes(isMemory(t), own(t, /real|usage|percent/) ? 2 : 1),
);

const LIMITS = (t: Thing, house: House): Props => {
  const thresholds = limitsFor(t, house);
  return thresholds ? { thresholds } : {};
};
// The ring and the tank keep theirs in two props, and take the marks of a tank when
// nobody says otherwise. Null says that there are none.
const LOW_MARKS = (t: Thing, house: House): Props => {
  if (isTankLevel(t) && isSupply(t)) return {};
  const limits = limitsFor(t, house);
  return { warnBelow: limits?.warn?.lt ?? null, alarmBelow: limits?.alarm?.lt ?? null };
};

const STRIP = ['S', 'M', 'W', 'BAND'] as const;
const CHART = ['L', 'M', 'XL', 'BANNER', 'W', 'S', 'BAND'] as const;
const PANE = ['M', 'S', 'L', 'W', 'BAND'] as const;

const isUpDown = (t: Thing): boolean =>
  (isA(t, 'binary_sensor') && classIs(t, 'connectivity')) ||
  (isA(t, 'sensor') &&
    !t.numeric &&
    !isDate(t) &&
    (own(t, /\b(state|status|connection|internet|wan|online|link)\b/) || t.itself) &&
    !own(t, /\b(ip|type|ssid|display|phase|version|charging|backup|print|disk|volume)\b/));

const NETWORK_BOX = /^(unifi|omada|tplink_omada|mikrotik|asuswrt|openwrt|ruckus\w*)$/;

const numbers = (props: Props, prop: string): number => (Array.isArray(props[prop]) ? props[prop].length : 0);

// How a reading competes when a whole device was dropped: by how much somebody cares.
const reading = (score: number, t: Thing, whole: boolean) => (whole ? score + 4 * interestOf(t) : score);

export const LOOKS: readonly Look[] = [
  // ---- readings ------------------------------------------------------------------------
  {
    id: 'number',
    type: 'ValueTile',
    name: 'Number',
    purpose: 'readings',
    main: (t) => yes(t.numeric || isDate(t)),
    mainProp: 'entityId',
    slots: [],
    takes: ['limits', 'precision'],
    sizes: ['S', 'W', 'M', 'L', 'BAND', 'BANNER'],
    props: LIMITS,
    fits: (t, _, whole) => (isDate(t) ? reading(45, t, whole) : reading(isMeter(t) ? 46 : 50, t, whole)),
  },
  {
    id: 'dial',
    type: 'GaugeTile',
    name: 'Dial',
    purpose: 'readings',
    main: (t) => yes(t.numeric && !isMeter(t)),
    mainProp: 'entityId',
    slots: [],
    takes: ['limits', 'scale', 'precision'],
    sizes: ['M', 'S', 'L', 'BANNER', 'W', 'BAND'],
    props: (t, house) => ({ ...scaleOf(t), ...LIMITS(t, house) }),
    fits: (t) => (classIs(t, 'pressure') ? 42 : 36),
  },
  {
    id: 'ring',
    type: 'DonutTile',
    name: 'Ring',
    purpose: 'readings',
    main: (t) => yes(isPercent(t)),
    mainProp: 'entityId',
    slots: [],
    takes: ['low', 'precision'],
    sizes: ['M', 'S', 'L', 'BANNER', 'W', 'BAND'],
    props: LOW_MARKS,
    fits: (t) => (isBattery(t) ? 46 : 38),
  },
  {
    id: 'bar',
    type: 'BarTile',
    name: 'Bar',
    purpose: 'readings',
    main: (t) => yes(t.numeric && !isMeter(t)),
    mainProp: 'entityId',
    slots: [],
    takes: ['limits', 'scale', 'precision'],
    sizes: ['S', 'W', 'M', 'BAND', 'L', 'BANNER'],
    props: (t, house) => ({ ...scaleOf(t), ...LIMITS(t, house) }),
    fits: (t) => (isPercent(t) || isTankLevel(t) ? 40 : 33),
  },
  {
    id: 'tank',
    type: 'TankTile',
    name: 'Tank',
    purpose: 'readings',
    main: (t) => yes(isTankLevel(t), 2) || yes(isFillLevel(t)),
    mainProp: 'entityId',
    slots: [],
    takes: ['low'],
    sizes: ['M', 'S', 'L', 'W', 'BAND'],
    props: LOW_MARKS,
    fits: (t, _, whole) => (isTankLevel(t) ? (whole ? 100 : 80) : 24),
  },
  {
    id: 'trend',
    type: 'SparklineTile',
    name: 'Trend',
    purpose: 'readings',
    main: (t) => yes(t.numeric && !isMeter(t)),
    mainProp: 'entityId',
    slots: [],
    takes: ['limits', 'precision'],
    sizes: ['S', 'W', 'M', 'L', 'BAND', 'BANNER'],
    props: LIMITS,
    fits: () => 43,
  },
  {
    id: 'chart',
    type: 'PlotTile',
    name: 'Chart',
    purpose: 'readings',
    main: (t) => yes(t.numeric && !isMeter(t)),
    mainProp: 'entityId',
    slots: [],
    takes: ['limits', 'precision'],
    sizes: ['L', 'BANNER', 'XL', 'M', 'W', 'BAND', 'S'],
    props: LIMITS,
    fits: () => 35,
  },
  {
    id: 'days',
    type: 'HistoryBarsTile',
    name: 'Daily bars',
    purpose: 'readings',
    // Every number has an average per day, but that is not what somebody means by it.
    main: (t) => yes(isMeter(t), 2) || yes(t.numeric && t.stateClass != null && !t.category),
    mainProp: 'entityId',
    slots: [],
    takes: ['precision'],
    sizes: ['M', 'L', 'BANNER', 'XL', 'S', 'W', 'BAND'],
    props: (t): Props => ({ bars: 14, ...(has(t, 'history_28d') && { attributeKey: 'history_28d' }) }),
    fits: (t, _, whole) => (isMeter(t) ? reading(whole ? 54 : 78, t, whole) : 0),
  },
  {
    id: 'calendar-map',
    type: 'HeatmapTile',
    name: 'Calendar map',
    purpose: 'readings',
    main: (t) => yes(isMeter(t), 2) || yes(t.numeric && t.stateClass != null && !t.category),
    mainProp: 'entityId',
    slots: [],
    sizes: ['M', 'L', 'BANNER', 'XL', 'S', 'W', 'BAND'],
    props: (t): Props => (has(t, 'history_28d') ? { historyAttribute: 'history_28d' } : {}),
    fits: (t) => (isMeter(t) ? 44 : 0),
  },
  {
    id: 'readings',
    type: 'MultiMetricTile',
    name: 'Readings',
    purpose: 'lists',
    slots: [],
    members: {
      prop: 'metrics',
      most: 4,
      // A phone has a dozen, and only its battery is news.
      match: (t) =>
        yes(
          t.numeric &&
            isA(t, 'sensor', 'number', 'input_number', 'counter') &&
            t.platform !== 'mobile_app' &&
            !NETWORK_BOX.test(t.platform ?? ''),
        ),
      entry: (t, label, house) => ({ entityId: t.id, label, ...LIMITS(t, house) }),
    },
    sizes: ['W', 'S', 'M', 'BAND', 'L', 'BANNER'],
    // Three fill a small pane or a strip, four a regular one.
    sizesFor: (props) =>
      numbers(props, 'metrics') > 4
        ? ['L', 'M', 'BANNER', 'XL', 'BAND']
        : numbers(props, 'metrics') < 3
          ? ['S', 'W', 'BAND', 'M']
          : ['W', 'M', 'BAND', 'S', 'L', 'BANNER'],
    fits: (_, filled) => (filled < 2 ? 0 : 48 + 8 * Math.min(filled, 4)),
  },

  // ---- states ----------------------------------------------------------------------------
  {
    id: 'status',
    type: 'StatusTile',
    name: 'Status',
    purpose: 'states',
    main: (t) =>
      yes(
        !t.numeric &&
          !isDate(t) &&
          !isA(
            t,
            'button',
            'input_button',
            'scene',
            'event',
            'image',
            'sun',
            'calendar',
            'todo',
            'weather',
            'camera',
          ),
      ),
    mainProp: 'entityId',
    slots: [],
    sizes: STRIP,
    fits: (t, _, whole) => {
      if (isA(t, 'binary_sensor')) {
        if (isHazard(t)) return 60;
        const eye = isOpening(t) || isPresence(t) || classIs(t, 'plug', 'lock', 'running');
        return eye ? 72 : 55;
      }
      if (isA(t, 'sensor', 'select', 'input_select', 'device_tracker', 'input_text', 'text')) {
        // "Connected" says more about an access point than its load does.
        return (
          (t.itself || own(t, /\b(state|status)\b/) ? 58 : 50) - (whole && t.domain !== 'sensor' ? 8 : 0)
        );
      }
      return isA(t, 'light', 'switch', 'climate', 'fan', 'media_player') ? 12 : 30;
    },
  },
  {
    id: 'alarm',
    type: 'AlarmTile',
    name: 'Alarm',
    purpose: 'states',
    main: (t) =>
      // Of a detector for both, the smoke.
      yes(isHazard(t), classIs(t, 'smoke') ? 3 : 2) ||
      yes(isA(t, 'binary_sensor') && classIs(t, 'problem', 'tamper', 'heat', 'cold')),
    mainProp: 'entityId',
    slots: [],
    sizes: ['S', 'W', 'BAND'],
    // A sensor that is called high water knows better than "Leak detected" what it means.
    props: (t): Props => (own(t, /\bhigh water\b/) ? { activeText: 'High water' } : {}),
    fits: (t, _, whole) => (isHazard(t) ? (whole ? 85 : 80) : 40),
  },
  {
    id: 'status-list',
    type: 'StatusListTile',
    name: 'Status list',
    purpose: 'lists',
    slots: [],
    members: {
      prop: 'entries',
      most: 8,
      match: (t) =>
        yes(isA(t, 'binary_sensor', 'lock', 'cover', 'light', 'switch', 'valve', 'fan', 'input_boolean')),
      entry: (t, label) => ({
        entityId: t.id,
        label,
        // A window that is open is a state, a front door that stands open is worth a mark.
        ...(isHazard(t)
          ? { activeStatus: 'alarm' }
          : isWayIn(t) || isA(t, 'lock') || classIs(t, 'door', 'garage_door', 'problem')
            ? { activeStatus: 'warn' }
            : {}),
      }),
    },
    sizes: ['M', 'L', 'BAND', 'S', 'W', 'BANNER'],
    sizesFor: (props) => {
      const rows = numbers(props, 'entries');
      if (rows < 3) return ['S', 'W', 'M', 'BAND'];
      if (rows <= 4) return ['M', 'S', 'BAND', 'W', 'L', 'BANNER'];
      return ['M', 'L', 'T', 'BANNER', 'BAND', 'S'];
    },
    fits: (_, filled) => (filled < 2 ? 0 : 40 + 4 * Math.min(filled, 6)),
  },

  // ---- controls ------------------------------------------------------------------------------
  {
    id: 'toggle',
    type: 'ToggleTile',
    name: 'Toggle',
    purpose: 'controls',
    main: (t) =>
      yes(
        isA(t, 'light', 'switch', 'fan', 'input_boolean', 'automation', 'siren', 'humidifier', 'remote') ||
          (isA(t, 'group') && /^(on|off)$/.test(t.seen.state)),
      ),
    mainProp: 'entityId',
    slots: [],
    sizes: STRIP,
    // A switch with a name of its own does something to the device it is on. The device is
    // rather what it measures or says.
    fits: (t, _, whole) =>
      !whole ? (t.category ? 60 : 80) : t.itself ? 90 : t.category ? 5 : isA(t, 'light') ? 60 : 46,
  },
  {
    id: 'slider',
    type: 'SliderTile',
    name: 'Slider',
    purpose: 'controls',
    main: (t) => yes(isA(t, 'light') && dims(t)),
    mainProp: 'entityId',
    slots: [],
    sizes: STRIP,
    fits: (t, _, whole) => (whole && t.itself ? 93 : t.category ? 30 : 82),
  },
  {
    id: 'color',
    type: 'ColorPickerTile',
    name: 'Color',
    purpose: 'controls',
    main: (t) => yes(isA(t, 'light') && paints(t)),
    mainProp: 'entityId',
    slots: [],
    sizes: ['M', 'S', 'L', 'W', 'BAND'],
    fits: (t, _, whole) => (hasColors(t) ? (whole && t.itself ? 95 : 84) : 64),
  },
  {
    id: 'button',
    type: 'ButtonTile',
    name: 'Button',
    purpose: 'controls',
    main: (t) =>
      yes(
        isA(t, 'lock', 'cover', 'valve', 'button', 'input_button', 'script', 'lawn_mower') ||
          isA(t, 'alarm_control_panel', 'update', 'water_heater'),
        2,
      ) || yes(isA(t, 'vacuum', 'scene', 'switch', 'siren')),
    mainProp: 'entityId',
    slots: [],
    sizes: STRIP,
    fits: (t, _, whole) => {
      // A window that opens is not a blind.
      if (isA(t, 'cover') && classIs(t, 'window')) return whole ? 90 : 80;
      if (isA(t, 'cover') && !isWayIn(t)) return 45;
      if (isA(t, 'vacuum', 'scene', 'switch', 'siren')) return 20;
      if (isA(t, 'update')) return whole ? 40 : 70;
      // What a device can be told to do, next to what it is.
      if (whole && !t.itself) return isWayIn(t) ? 60 : isA(t, 'lock', 'valve') && !t.category ? 58 : 14;
      return whole ? 95 : t.category ? 55 : 80;
    },
  },
  {
    id: 'scene',
    type: 'SceneButtonTile',
    name: 'Scene',
    purpose: 'controls',
    main: (t) => yes(isA(t, 'scene')),
    mainProp: 'entityId',
    slots: [],
    sizes: STRIP,
    fits: (_, __, whole) => (whole ? 30 : 90),
  },
  {
    id: 'light-and-fan',
    type: 'LightFanTile',
    name: 'Light and fan',
    icon: 'mdiFan',
    purpose: 'controls',
    main: (t) => yes(isA(t, 'fan') && !t.category),
    mainProp: 'fanEntityId',
    mainRole: 'fan',
    slots: [slot('lightEntityId', 'light', 'Light', (t) => yes(isA(t, 'light') && !t.category))],
    needs: ['lightEntityId'],
    named: true,
    sizes: ['M', 'S', 'W', 'L', 'BAND', 'BANNER'],
    // The second fan of a 3D printer is not a ceiling fan.
    fits: (t, _, whole) => (!t.itself ? (whole ? 40 : 60) : whole ? 110 : 84),
  },
  {
    id: 'blinds',
    type: 'BlindsTile',
    name: 'Blinds',
    purpose: 'controls',
    main: (t) => yes(isA(t, 'cover') && !classIs(t, 'garage', 'gate', 'door')),
    mainProp: 'entityId',
    slots: [],
    sizes: PANE,
    fits: (t, _, whole) =>
      classIs(t, 'curtain') ? 60 : (whole && t.itself ? 95 : 85) - (classIs(t, 'window') ? 30 : 0),
  },
  {
    id: 'curtain',
    type: 'CurtainTile',
    name: 'Curtain',
    purpose: 'controls',
    main: (t) => yes(isA(t, 'cover') && !classIs(t, 'garage', 'gate', 'door')),
    mainProp: 'entityId',
    slots: [],
    sizes: PANE,
    fits: (t, _, whole) => (classIs(t, 'curtain') ? (whole && t.itself ? 95 : 85) : 50),
  },
  {
    id: 'thermostat',
    type: 'ClimateThermostatTile',
    name: 'Thermostat',
    purpose: 'controls',
    main: (t) => yes(isA(t, 'climate')),
    mainProp: 'entityId',
    mainRole: 'climate',
    slots: [
      slot(
        'temperatureHistoryEntityId',
        'temperature',
        'Room temperature',
        (t, house) => {
          if (!isRoomTemperature(t)) return 0;
          const chosen = house.areas.some((area) => area.temperatureId === t.id);
          return chosen ? 3 : own(t, /\b(inside|indoor|room)\b/) ? 2 : 1;
        },
        'area',
      ),
    ],
    sizes: ['M', 'S', 'L', 'XL', 'W', 'BAND'],
    fits: (t, _, whole) => (whole && t.itself ? 110 : 90),
  },
  {
    id: 'setpoint',
    type: 'SetpointTile',
    name: 'Setpoint',
    purpose: 'controls',
    main: (t) => yes(isA(t, 'climate')),
    mainProp: 'entityId',
    mainRole: 'climate',
    slots: [],
    sizes: ['S', 'W', 'M', 'L', 'BAND'],
    fits: () => 70,
  },
  {
    id: 'player',
    type: 'MediaPlayerTile',
    name: 'Player',
    purpose: 'controls',
    main: (t) => yes(isA(t, 'media_player')),
    mainProp: 'entityId',
    slots: [],
    // Across the page the low one: at twice the height it is a volume slider a meter wide.
    sizes: ['M', 'S', 'L', 'W', 'BAND', 'BANNER'],
    fits: (t, _, whole) => (whole && !t.itself ? 40 : 92),
  },
  {
    id: 'timer',
    type: 'TimerTile',
    name: 'Timer',
    purpose: 'controls',
    main: (t) => yes(isA(t, 'timer')),
    mainProp: 'entityId',
    slots: [],
    sizes: ['M', 'S', 'W', 'BAND', 'L'],
    fits: (_, __, whole) => (whole ? 40 : 90),
  },

  // ---- devices --------------------------------------------------------------------------------
  {
    id: 'camera',
    type: 'CameraTile',
    name: 'Camera',
    purpose: 'devices',
    main: (t) => yes(isA(t, 'camera'), 2) || yes(isA(t, 'image')),
    mainProp: 'entityId',
    slots: [],
    // At M the picture is 16:9 to the pixel, without a black edge.
    sizes: ['M', 'XL', 'L', 'S', 'W', 'BANNER', 'BAND'],
    fits: (t, _, whole) => (isA(t, 'image') ? (whole ? 5 : 40) : whole && !t.itself ? 44 : 120),
  },
  {
    id: 'vacuum',
    type: 'VacuumTile',
    name: 'Robot',
    purpose: 'devices',
    main: (t) => yes(isA(t, 'vacuum')),
    mainProp: 'entityId',
    slots: [slot('batteryEntityId', 'battery', 'Battery', (t) => yes(isA(t, 'sensor') && isBattery(t)))],
    sizes: PANE,
    fits: (_, filled) => 100 + 10 * filled,
  },
  {
    id: 'purifier',
    type: 'AirPurifierTile',
    name: 'Air purifier',
    icon: 'mdiAirPurifier',
    purpose: 'devices',
    main: (t) => yes(isA(t, 'fan') && !t.category),
    mainProp: 'fanEntityId',
    mainRole: 'fan',
    slots: [
      slot('pm25EntityId', 'pm25', 'Fine dust, PM2.5', (t) =>
        yes(t.numeric && (classIs(t, 'pm25') || own(t, /\bpm ?2 ?5\b/))),
      ),
      slot('pm1EntityId', 'pm1', 'PM1', (t) =>
        yes(t.numeric && (classIs(t, 'pm1') || own(t, /\bpm ?1( 0)?\b/))),
      ),
      slot('pm10EntityId', 'pm10', 'PM10', (t) =>
        yes(t.numeric && (classIs(t, 'pm10') || own(t, /\bpm ?10\b/))),
      ),
      slot('filterLifeEntityId', 'filter', 'Filter life', (t) => yes(isPercent(t) && own(t, /\bfilter\b/))),
    ],
    needs: ['pm25EntityId'],
    named: true,
    sizes: ['M', 'S', 'L', 'W', 'BANNER', 'BAND'],
    fits: (_, filled, whole) => (whole ? 100 : 80) + 10 * filled,
  },
  {
    id: 'car',
    type: 'VehicleTile',
    name: 'Vehicle',
    icon: 'mdiCar',
    purpose: 'devices',
    // How full it is, which is the number of the pane. The battery before the tank.
    main: (t, house) => {
      if (!isCar(t, house)) return 0;
      if (has(t, 'range_miles')) return 4;
      if (!isPercent(t) || !isA(t, 'sensor') || own(t, /\b(usable|limit|health)\b/)) return 0;
      return isBattery(t) ? 3 : own(t, /\b(fuel|tank)\b/) ? 2 : 0;
    },
    mainProp: 'entityId',
    mainRole: 'charge',
    slots: [
      slot('rangeEntityId', 'range', 'Range', (t) =>
        yes(isRange(t), own(t, /\btotal\b/) ? 3 : own(t, /\belectric\b/) ? 1 : 2),
      ),
      slot('chargingEntityId', 'charging', 'Charging', (t) => yes(isCharging(t), isA(t, 'sensor') ? 2 : 1)),
      slot('lockEntityId', 'lock', 'Doors', (t) => yes(isA(t, 'lock') && !own(t, /\b(charge|port|cable)\b/))),
      slot('climateEntityId', 'climate', 'Climate', (t) => yes(isA(t, 'climate') && !own(t, /\boverheat\b/))),
      slot('odometerEntityId', 'odometer', 'Odometer', (t) => yes(isOdometer(t))),
      slot('tiresEntityId', 'tires', 'Tire pressure', (t) => yes(isTires(t) && !t.category)),
      slot('startEntityId', 'start', 'Remote start', (t) =>
        yes(isA(t, 'button', 'switch', 'script') && own(t, /\b(remote|engine|keyless) (start|driving)\b/)),
      ),
    ],
    named: true,
    sizes: PANE,
    // Somebody who drops the battery of a car means the battery.
    fits: (t, filled, whole) => (whole || has(t, 'range_miles') ? 100 + 10 * filled : 48),
  },
  {
    id: 'laundry',
    type: 'LaundryTile',
    name: 'Laundry',
    icon: 'mdiWashingMachine',
    purpose: 'devices',
    main: (t, house) => yes(isWasher(t, house)),
    mainProp: 'washerEntityId',
    mainRole: 'machine',
    slots: [
      slot('washerFinishEntityId', 'finish', 'Washer done at', (t) =>
        yes(isFinish(t), classIs(t, 'timestamp') ? 2 : 1),
      ),
      slot('dryerEntityId', 'dryer', 'Dryer', (t, house) => yes(isDryer(t, house)), 'area'),
    ],
    needs: ['dryerEntityId'],
    // Both machines are in it, so it is not called after the washer.
    props: (): Props => ({ label: 'Laundry' }),
    sizes: ['M', 'S', 'L', 'W', 'BAND'],
    fits: () => 70,
  },
  {
    id: 'appliance',
    type: 'ApplianceTile',
    name: 'Appliance',
    purpose: 'devices',
    main: (t, house) =>
      yes(isMachineState(t, house), t.itself ? 3 : own(t, /\b(operation|print) (state|status)\b/) ? 2 : 1),
    mainProp: 'entityId',
    mainRole: 'machine',
    slots: [
      slot('finishEntityId', 'finish', 'Done at', (t) => yes(isFinish(t), classIs(t, 'timestamp') ? 2 : 1)),
      slot('powerEntityId', 'power', 'Power', (t) => yes(isPower(t))),
    ],
    sizes: ['M', 'S', 'W', 'L', 'BAND'],
    fits: (_, filled) => 88 + 10 * filled,
  },
  {
    id: 'hive',
    type: 'BeehiveTile',
    name: 'Beehive',
    icon: 'mdiBeehiveOutline',
    purpose: 'devices',
    main: (t) =>
      yes(
        t.numeric &&
          (classIs(t, 'weight') || own(t, /\bweight\b/)) &&
          all(t, /\b(hive|beehive|bees?|colony|ruche|bienen\w*)\b/),
      ),
    mainProp: 'weightEntityId',
    mainRole: 'weight',
    slots: [
      slot('tempEntityId', 'temperature', 'Brood temperature', (t) =>
        yes(isTemperature(t) || (t.numeric && own(t, /\btemp/)), own(t, /\b(brood|inside)\b/) ? 2 : 1),
      ),
      slot('humidityEntityId', 'humidity', 'Humidity', (t) =>
        yes(t.numeric && (classIs(t, 'humidity') || own(t, /\bhumidity\b/))),
      ),
    ],
    named: true,
    // The brood temperature of the pane is in Fahrenheit until somebody says otherwise.
    props: (t, house): Props =>
      deviceOf(t, house)?.things.some((other) => isTemperature(other) && other.unit === '°C')
        ? { brood: { idealMin: 32, idealMax: 36 } }
        : {},
    sizes: ['M', 'S', 'W', 'L', 'BANNER', 'BAND'],
    fits: (_, filled, whole) => (whole ? 100 : 76) + 10 * filled,
  },
  {
    id: 'generator',
    type: 'GeneratorTile',
    name: 'Generator',
    icon: 'mdiEngine',
    purpose: 'devices',
    main: (t) =>
      yes(
        isA(t, 'sensor') &&
          !t.numeric &&
          !isDate(t) &&
          all(t, /\b(generator|generac|genset|genmon|stromerzeuger|notstrom)\b/) &&
          (t.itself || !t.deviceId || own(t, /\b(engine|status|state)\b/)) &&
          !own(t, /\bswitch\b/),
      ),
    mainProp: 'entityId',
    slots: [],
    sizes: ['S', 'M', 'W', 'L', 'BANNER', 'BAND'],
    fits: () => 105,
  },
  {
    id: 'irrigation',
    type: 'IrrigationTile',
    name: 'Irrigation',
    icon: 'mdiSprinkler',
    purpose: 'devices',
    slots: [
      slot(
        'timerEntityId',
        'left',
        'Time left',
        (t) =>
          yes(isA(t, 'timer'), 2) ||
          yes(isFinish(t) || (isA(t, 'sensor') && own(t, /\b(time left|remaining|ends?)\b/))),
      ),
    ],
    members: {
      prop: 'zones',
      most: 8,
      match: (t, house) => yes(isZone(t, house)),
      entry: ({ id }, label) => ({ entityId: id, label }),
    },
    sizes: ['M', 'S', 'L', 'T', 'W', 'BAND'],
    sizesFor: (props) =>
      numbers(props, 'zones') > 4 ? ['L', 'T', 'M', 'BANNER', 'BAND'] : ['M', 'S', 'L', 'W', 'BAND'],
    fits: (_, filled) => (filled < 2 ? 0 : 100 + 4 * Math.min(filled, 8)),
  },
  {
    id: 'trash',
    type: 'TrashScheduleTile',
    name: 'Trash pickup',
    icon: 'mdiTrashCan',
    purpose: 'devices',
    main: (t) =>
      yes(
        isA(t, 'sensor') &&
          all(
            t,
            /\b(trash|waste|garbage|recycling|refuse|bin|compost|m(ü|u)ll\w*|restabfall|abfall|biotonne|papiertonne|poubelle|afval)\b/,
          ) &&
          (isDate(t) || has(t, 'days_until') || has(t, 'next_date') || has(t, 'daysTo')),
      ),
    mainProp: 'entityId',
    slots: [],
    sizes: STRIP,
    fits: () => 95,
  },
  {
    id: 'mail',
    type: 'MailboxTile',
    name: 'Mail',
    icon: 'mdiMailbox',
    purpose: 'devices',
    main: (t) =>
      yes(
        isA(t, 'sensor') &&
          t.numeric &&
          all(t, /\b(mail(box)?|packages?|parcels?|post|briefkasten|pakete?)\b/) &&
          !classIs(t, 'battery'),
      ),
    mainProp: 'entityId',
    slots: [],
    sizes: STRIP,
    fits: (t, _, whole) => 85 + (whole && own(t, /\bdelivered\b/) ? 5 : 0) + (has(t, 'packages') ? 10 : 0),
  },

  // ---- network and computers -------------------------------------------------------------------
  {
    id: 'network',
    type: 'NetworkTile',
    name: 'Internet',
    icon: 'mdiWifi',
    purpose: 'devices',
    main: (t) => yes(isUpDown(t), own(t, /\b(connection|internet|wan)\b/) ? 3 : t.itself ? 2 : 1),
    mainProp: 'entityId',
    mainRole: 'link',
    slots: [DOWNLOAD, UPLOAD, PING],
    needs: ['downloadEntityId'],
    named: true,
    sizes: ['M', 'S', 'L', 'W', 'BANNER', 'BAND'],
    fits: (t, filled, whole) => (whole || t.itself ? 80 : 52) + 10 * filled,
  },
  {
    id: 'gateway',
    type: 'UDMTile',
    name: 'Gateway',
    icon: 'mdiRouterNetwork',
    purpose: 'devices',
    main: (t, house) =>
      yes(isUpDown(t) && deviceOf(t, house)!.things.some(isCpu), own(t, /\bstate\b/) || t.itself ? 2 : 1),
    mainProp: 'entityId',
    mainRole: 'link',
    slots: [DOWNLOAD, UPLOAD, CPU, MEMORY],
    needs: ['downloadEntityId', 'cpuEntityId'],
    named: true,
    sizes: ['M', 'S', 'L', 'W', 'BANNER', 'BAND'],
    fits: (t, filled, whole) => (whole || t.itself ? 85 : 52) + 10 * filled,
  },
  {
    id: 'starlink',
    type: 'StarlinkTile',
    name: 'Starlink',
    icon: 'mdiSatelliteUplink',
    purpose: 'devices',
    main: (t) => yes(isUpDown(t) && all(t, /\bstarlink\b/), own(t, /\bconnection\b/) || t.itself ? 2 : 1),
    mainProp: 'entityId',
    mainRole: 'link',
    slots: [
      {
        ...DOWNLOAD,
        match: (t) => yes(isDownload(t) || (t.numeric && own(t, /\bdownlink\b/) && classIs(t, 'data_rate'))),
      },
      {
        ...UPLOAD,
        match: (t) => yes(isUpload(t) || (t.numeric && own(t, /\buplink\b/) && classIs(t, 'data_rate'))),
      },
      PING,
    ],
    named: true,
    sizes: ['M', 'S', 'L', 'W', 'BANNER', 'BAND'],
    fits: (_, filled, whole) => (whole ? 90 : 80) + 10 * filled,
  },
  {
    id: 'speedtest',
    type: 'SpeedTestTile',
    name: 'Speed test',
    icon: 'mdiSpeedometer',
    purpose: 'devices',
    main: (t) =>
      yes(
        all(t, /\b(speed ?test\w*|fast com)\b/) && isA(t, 'sensor') && (has(t, 'last_run') || isDownload(t)),
        has(t, 'last_run') ? 2 : 1,
      ),
    mainProp: 'entityId',
    mainRole: 'download',
    slots: [DOWNLOAD, UPLOAD, PING],
    named: true,
    sizes: ['M', 'S', 'L', 'W', 'BAND'],
    fits: (t, filled, whole) => (whole || has(t, 'last_run') ? 90 + 10 * filled : 46),
  },
  {
    id: 'server',
    type: 'ServerStatsTile',
    name: 'Server',
    icon: 'mdiServerNetwork',
    purpose: 'devices',
    main: (t) => CPU.match(t, EMPTY),
    mainProp: 'cpuEntityId',
    mainRole: 'cpu',
    slots: [MEMORY, slot('diskEntityId', 'disk', 'Disk', (t) => yes(isDiskUse(t)))],
    needs: ['memoryEntityId'],
    named: true,
    sizes: ['S', 'M', 'W', 'L', 'BAND', 'BANNER'],
    // An access point has a load too. What somebody asks it is whether it is there.
    fits: (t, filled, whole) => (!whole ? 48 : NETWORK_BOX.test(t.platform ?? '') ? 40 : 86 + 10 * filled),
  },
  {
    id: 'nas',
    type: 'NASTile',
    name: 'NAS',
    icon: 'mdiNas',
    purpose: 'devices',
    main: (t) => yes(isDiskUse(t) && !t.category),
    mainProp: 'entityId',
    mainRole: 'disk',
    slots: [],
    named: true,
    sizes: ['M', 'S', 'L', 'W', 'BANNER', 'BAND'],
    fits: (t, _, whole) =>
      (all(t, /\b(nas|diskstation|synology|qnap|truenas|unraid|pool|raid)\b/) ||
      /^(synology|qnap|truenas|unraid|openmediavault)/.test(t.platform ?? '')
        ? 74
        : 45) + (whole ? 6 : 0),
  },
  {
    id: 'homelab',
    type: 'HomelabTile',
    name: 'Homelab',
    icon: 'mdiServerNetwork',
    purpose: 'lists',
    slots: [],
    compose: (_, house) => {
      const hosts = hostsOf(house);
      return hosts.length >= 2 ? { hosts: hosts.slice(0, 6) } : null;
    },
    sizes: ['M', 'L', 'BANNER', 'BAND', 'XL', 'W', 'S', 'T'],
    fits: () => 0,
  },

  // ---- outside ------------------------------------------------------------------------------------
  {
    id: 'weather',
    type: 'WeatherTile',
    name: 'Weather',
    purpose: 'house',
    main: (t) => yes(isA(t, 'weather')),
    mainProp: 'entityId',
    slots: [],
    sizes: ['L', 'M', 'BANNER', 'XL', 'BAND', 'W', 'S'],
    fits: () => 100,
  },
  {
    id: 'wind',
    type: 'WindCompassTile',
    name: 'Wind',
    icon: 'mdiCompass',
    purpose: 'devices',
    main: (t) =>
      yes(
        t.numeric &&
          (classIs(t, 'wind_speed') || own(t, /\bwind speed\b/)) &&
          !own(t, /\b(gust|max|average)\b/),
      ),
    mainProp: 'speedEntityId',
    mainRole: 'wind',
    slots: [
      slot('directionEntityId', 'direction', 'Direction', (t) =>
        yes(t.numeric && (classIs(t, 'wind_direction') || own(t, /\bwind (direction|bearing)\b/))),
      ),
      slot('gustEntityId', 'gust', 'Gusts', (t) =>
        yes(t.numeric && own(t, /\bgust\b/) && !own(t, /\bmax\b/)),
      ),
    ],
    needs: ['directionEntityId'],
    sizes: ['M', 'S', 'L', 'W', 'BANNER', 'BAND'],
    fits: (_, filled, whole) => (whole ? 60 : 64) + 5 * filled,
  },
  {
    id: 'sun',
    type: 'SunMoonTile',
    name: 'Sun and moon',
    purpose: 'house',
    main: (t) => yes(isA(t, 'sun')),
    mainProp: 'sunEntityId',
    slots: [
      slot(
        'moonEntityId',
        'moon',
        'Moon',
        (t) => yes(isA(t, 'sensor') && !t.numeric && all(t, /\bmoon\b/)),
        'house',
      ),
    ],
    sizes: ['M', 'S', 'L', 'BANNER', 'W', 'BAND'],
    fits: () => 90,
  },
  {
    id: 'radar',
    type: 'WeatherRadarTile',
    name: 'Radar',
    icon: 'mdiWeatherPouring',
    purpose: 'page',
    slots: [],
    sizes: ['XL', 'L', 'M', 'BANNER'],
    fits: () => 0,
  },

  // ---- energy ----------------------------------------------------------------------------------------
  {
    id: 'energy',
    type: 'EnergyFlowTile',
    name: 'Energy',
    icon: 'mdiHomeLightningBolt',
    purpose: 'house',
    slots: [],
    named: true,
    compose: (things) => energyProps(things),
    sizes: ['L', 'XL', 'M', 'BANNER', 'W', 'BAND', 'S'],
    fits: () => 125,
  },
  {
    id: 'power-flow',
    type: 'SankeyTile',
    name: 'Where power goes',
    icon: 'mdiTransmissionTower',
    purpose: 'house',
    slots: [],
    compose: (_, house) => powerFlowProps(house),
    sizes: ['L', 'XL', 'BANNER', 'M', 'W', 'BAND', 'S'],
    fits: () => 0,
  },

  // ---- people, plans and the day ----------------------------------------------------------------------
  {
    id: 'person',
    type: 'PersonTile',
    name: 'Person',
    purpose: 'house',
    main: (t) => yes(isA(t, 'person')),
    mainProp: 'entityId',
    slots: [],
    sizes: STRIP,
    fits: () => 90,
  },
  {
    id: 'people',
    type: 'PresenceListTile',
    name: 'Who is home',
    icon: 'mdiAccountGroup',
    purpose: 'house',
    slots: [],
    members: {
      prop: 'personIds',
      most: 8,
      match: (t) => yes(isA(t, 'person')),
      entry: ({ id }) => id,
    },
    sizes: ['M', 'S', 'W', 'BAND', 'L'],
    sizesFor: (props) =>
      numbers(props, 'personIds') <= 2 ? ['S', 'M', 'W', 'BAND'] : ['M', 'W', 'BAND', 'L', 'S', 'BANNER'],
    fits: (_, filled) => (filled < 2 ? 0 : 50),
  },
  {
    id: 'calendar',
    type: 'CalendarTile',
    name: 'Calendar',
    purpose: 'house',
    main: (t) => yes(isA(t, 'calendar')),
    mainProp: 'entityId',
    slots: [],
    sizes: ['M', 'L', 'T', 'XL', 'S', 'W', 'BANNER', 'BAND'],
    fits: () => 90,
  },
  {
    id: 'todo',
    type: 'TodoListTile',
    name: 'To-do list',
    purpose: 'house',
    main: (t) => yes(isA(t, 'todo')),
    mainProp: 'entityId',
    slots: [],
    sizes: ['M', 'T', 'L', 'S', 'W', 'BAND'],
    fits: () => 90,
  },
  {
    id: 'countdown',
    type: 'CountdownTile',
    name: 'Countdown',
    icon: 'mdiTimerOutline',
    purpose: 'house',
    main: (t) => yes(isDate(t) && !isA(t, 'event')),
    mainProp: 'entityId',
    slots: [],
    sizes: STRIP,
    fits: (t, _, whole) => (isAhead(t) ? (whole ? 44 : 66) : 25),
  },
  {
    id: 'schedule',
    type: 'HVACScheduleTile',
    name: 'Day schedule',
    icon: 'mdiCalendarClock',
    purpose: 'house',
    main: (t) => yes(Array.isArray(t.seen.attributes.schedule)),
    mainProp: 'entityId',
    slots: [],
    sizes: CHART,
    fits: () => 95,
  },
  {
    id: 'notifications',
    type: 'NotificationFeedTile',
    name: 'Notifications',
    icon: 'mdiBell',
    purpose: 'house',
    // A sensor with a list of its own. Without one the pane finds the doors, locks and
    // detectors by itself.
    main: (t) => yes(isA(t, 'sensor') && Array.isArray(t.seen.attributes.items)),
    mainProp: 'entityId',
    slots: [],
    compose: () => ({}),
    sizes: ['M', 'L', 'T', 'XL', 'S', 'W', 'BANNER', 'BAND'],
    fits: () => 95,
  },
  {
    id: 'clock',
    type: 'ClockTile',
    name: 'Clock',
    icon: 'mdiClock',
    purpose: 'house',
    slots: [],
    compose: () => ({}),
    sizes: ['S', 'M', 'W', 'BAND', 'L', 'XL', 'BANNER'],
    fits: () => 0,
  },

  // ---- tables --------------------------------------------------------------------------------------------
  {
    id: 'table',
    type: 'AreaListTile',
    name: 'Table',
    purpose: 'lists',
    slots: [],
    // One row per thing here, with its switch. Rooms with several cells come from
    // roomsProps in whole.ts.
    members: {
      prop: 'rows',
      most: 8,
      match: (t) =>
        yes(isA(t, 'light', 'switch', 'fan', 'input_boolean', 'siren', 'humidifier', 'valve') && !t.category),
      entry: ({ id }, label) => ({ label, cells: [{ type: 'toggle', entityId: id }] }),
    },
    compose: (_, house) => roomsProps(house.areas, house),
    sizes: ['M', 'L', 'BANNER', 'S', 'W', 'BAND', 'XL'],
    sizesFor: (props) => {
      const rows = numbers(props, 'rows');
      // In a strip the switch is far from its name, so that comes last.
      if (rows <= 3) return ['M', 'S', 'L', 'BAND', 'W'];
      // A switch is a high row: five of them do not fit a regular pane.
      return rows <= 4 ? ['M', 'L', 'BAND', 'BANNER'] : ['L', 'BANNER', 'BAND', 'M', 'XL'];
    },
    fits: (_, filled) => (filled < 2 ? 0 : 60 + 4 * Math.min(filled, 6)),
  },

  // ---- the page -----------------------------------------------------------------------------------------
  {
    id: 'digest',
    type: 'WeeklyDigestTile',
    name: 'Digest',
    icon: 'mdiViewDashboard',
    purpose: 'page',
    slots: [],
    sizes: ['L', 'M', 'XL', 'BANNER', 'BAND'],
    fits: () => 0,
  },
  {
    id: 'header',
    type: 'HeaderTile',
    name: 'Section header',
    purpose: 'page',
    slots: [],
    sizes: ['HEADER'],
    fits: () => 0,
  },
];

// ---- lights ---------------------------------------------------------------------------------------------

const EMPTY = { things: new Map(), devices: [], areas: [] } as unknown as House;

const modesOf = (t: Thing): readonly string[] => t.colorModes ?? [];
// One that says nothing about it and has a brightness is an old integration that dims.
function dims(t: Thing): boolean {
  const modes = modesOf(t);
  return modes.length > 0 ? modes.some((m) => m !== 'onoff') : has(t, 'brightness') || (t.features & 1) === 1;
}
const COLORS = /^(hs|xy|rgb|rgbw|rgbww)$/;
const hasColors = (t: Thing): boolean => modesOf(t).some((m) => COLORS.test(m));
const paints = (t: Thing): boolean => hasColors(t) || modesOf(t).includes('color_temp');

// ---- irrigation -------------------------------------------------------------------------------------------

const WATERING =
  /^(opensprinkler|rachio|hydrawise|rainbird|rainmachine|orbit_bhyve|bhyve|netro|irrigation_unlimited|gardena\w*|melnor|lawn_genius)$/;
const WATERS = /\b(irrigation|sprinklers?|watering|drip|bew(ä|a)sser\w*|arrosage|riego)\b/;
function isZone(t: Thing, house: House): boolean {
  if (t.category || !isA(t, 'switch', 'valve')) return false;
  if (own(t, /\b(enabled?|rain|delay|master|pump|program)\b/)) return false;
  if (WATERING.test(t.platform ?? '') || all(t, WATERS)) return true;
  const device = deviceOf(t, house);
  return isA(t, 'valve') && classIs(t, 'water') && device != null && WATERS.test(device.name.toLowerCase());
}

const BY_TYPE = new Map(LOOKS.map((look) => [look.type, look]));
const BY_ID = new Map(LOOKS.map((look) => [look.id, look]));

// The look a pane has. Undefined for a type that is gone.
export const lookOfType = (type: string): Look | undefined => BY_TYPE.get(type);
export const lookById = (id: string): Look | undefined => BY_ID.get(id);
