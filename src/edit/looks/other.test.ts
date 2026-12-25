// Pointing a pane at another device. What was made for the old one may not stay behind:
// an unlock under the word Garage door, a high water under a smoke detector.
import { describe, expect, it } from 'vitest';
import type { House } from '../../house';
import { bigHouse, smallHouse } from '../../house/fixtures';
import { TILE_REGISTRY } from '../tileRegistry';
import type { PropDescriptor } from '../types';
import { aboutOther, carry, dropOn, firstLook, lookById, lookOfType, specOf, type Pane } from '.';

const large = bigHouse();
const look = (id: string) => lookById(id)!;
const put = (pane: Pane, id: string, house: House) => dropOn(pane, house.things.get(id)!, house)!;

// Something in every field that nobody has to fill in.
const SOMETHING: Partial<Record<PropDescriptor['kind'], unknown>> = {
  string: 'of the old one',
  number: 7,
  boolean: true,
  icon: 'mdiPaw',
  limits: { alarm: { gt: 1 } },
  words: { on: { text: 'Unlocked', status: 'alarm' } },
  action: { domain: 'lock', service: 'unlock', data: { entity_id: 'lock.old' } },
  range: { idealMin: 1, idealMax: 2 },
  select: 'off',
  date: '2027-01-01',
};

describe('a pane that is pointed at something else', () => {
  it('keeps how it is drawn, and nothing that was about the old entity', () => {
    const stays: Record<string, string> = {};
    for (const { type, schema } of TILE_REGISTRY) {
      const own = lookOfType(type)!;
      if (!own.mainProp) continue;
      const fitting = [...large.things.values()].filter((t) => own.main!(t, large) > 0);
      const filled = fitting.filter((t) => dropOn({ type, props: {} }, t, large));
      if (filled.length === 0) continue;
      const made = dropOn({ type, props: {} }, filled[0], large)!;
      const old = Object.fromEntries(
        Object.entries(schema).flatMap(([prop, { kind }]) =>
          prop !== own.mainProp && kind in SOMETHING ? [[prop, SOMETHING[kind]]] : [],
        ),
      );
      const props = dropOn({ type, props: { ...old, [own.mainProp]: 'sensor.old' } }, filled[0], large)!;
      const kept = Object.keys(props).filter((prop) => !(prop in made));
      if (kept.length > 0) stays[type] = kept.join(' ');
      expect(Object.fromEntries(Object.entries(props).filter(([prop]) => prop in made))).toEqual({
        ...made,
        // Somebody wanted a week.
        ...('bars' in made && { bars: SOMETHING.number }),
      });
    }
    expect(stays).toEqual({
      ValueTile: 'precision',
      GaugeTile: 'precision',
      DonutTile: 'precision',
      BarTile: 'precision',
      SparklineTile: 'precision points',
      PlotTile: 'precision points hours',
      HistoryBarsTile: 'precision',
      HeatmapTile: 'cols',
      CameraTile: 'refreshSeconds',
      CalendarTile: 'max',
      TodoListTile: 'showCompleted',
      ClimateThermostatTile: 'showModeButtons showFanButtons showPresetButtons showHumidity showAction',
      ApplianceTile: 'showCycle showTimeRemaining showPower showTemps showDoor',
      BlindsTile: 'slatCount',
    });
  });

  const house = smallHouse({
    Hall: {
      'Front door': ['lock | | locked'],
      Garage: ['cover | | closed | garage'],
      'Hall smoke': ['binary_sensor | | off | smoke'],
      'Sump pump': ['binary_sensor | High water | off | moisture'],
    },
  });

  it('does not unlock the door it was made for', () => {
    const lock = {
      type: 'ButtonTile',
      props: {
        entityId: 'lock.front_door',
        buttonText: 'Unlock',
        confirmMessage: 'Open the front door?',
        ask: 'never',
        states: { locked: { text: 'Shut' } },
        service: { domain: 'lock', service: 'unlock', data: { entity_id: 'lock.front_door' } },
      },
    };
    expect(put(lock, 'cover.garage', house)).toEqual({ entityId: 'cover.garage', icon: 'mdiGarage' });
  });

  it('is not in alarm because all is well, and has the words of what it is about', () => {
    const upside = { type: 'AlarmTile', props: { entityId: 'binary_sensor.old', alarmWhen: 'off' } };
    expect(put(upside, 'binary_sensor.hall_smoke', house)).not.toHaveProperty('alarmWhen');
    const pump = specOf(firstLook(house.things.get('binary_sensor.sump_pump_high_water')!, house)!);
    expect(pump.props.activeText).toBe('High water');
    expect(put(pump, 'binary_sensor.hall_smoke', house)).not.toHaveProperty('activeText');
  });
});

describe('what a switch could not take along', () => {
  const number = (id: string, more = {}) => ({
    type: 'ValueTile',
    props: { entityId: id, ...more },
    w: 3,
    h: 4,
  });

  it('does not come back on another car', () => {
    const car = (name: string) => [
      'sensor | Battery | 64 | battery % m',
      'sensor | Range | 300 | distance km m',
      'sensor | Odometer | 9000 | distance km m',
      `lock | Doors ${name} | locked`,
    ];
    const house = smallHouse({ Garage: { 'Car A': car('A'), 'Car B': car('B') } });
    const vehicle = specOf(firstLook(house.devices[0], house)!);
    expect(vehicle.props.label).toBe('Car A');
    const there = carry(vehicle, look('number'), house)!;
    const other = { ...there, props: put(there, 'sensor.car_b_battery', house) };
    const back = carry(other, look('car'), house, there.kept)!;
    expect(back.props).toMatchObject({
      label: 'Car B',
      rangeEntityId: 'sensor.car_b_range',
      lockEntityId: 'lock.car_b_doors_b',
      odometerEntityId: 'sensor.car_b_odometer',
    });
    expect(JSON.stringify(back.props)).not.toMatch(/car_a|Car A/);
  });

  it('is not the history of another room', () => {
    const room = ['climate | | heat', 'sensor | Temperature | 20 | temperature °C m'];
    const house = smallHouse({ Bath: { 'Bath heating': room }, Den: { 'Den heating': room } });
    const bath = specOf(firstLook(house.things.get('climate.bath_heating')!, house)!);
    const there = carry(bath, look('setpoint'), house)!;
    const other = { ...there, props: put(there, 'climate.den_heating', house) };
    expect(carry(other, look('thermostat'), house, there.kept)!.props).toMatchObject({
      entityId: 'climate.den_heating',
      temperatureHistoryEntityId: 'sensor.den_heating_temperature',
    });
  });

  it('is neither the name nor the limits of another sensor', () => {
    const house = smallHouse({
      Den: { Air: ['sensor | Temperature | 20 | temperature °C m', 'sensor | Humidity | 52 | humidity % m'] },
    });
    const typed = number('sensor.air_temperature', {
      label: 'By my desk',
      thresholds: { alarm: { gt: 35 } },
    });
    const dial = carry(typed, look('dial'), house)!;
    const other = { ...dial, props: put(dial, 'sensor.air_humidity', house) };
    const back = carry(other, look('number'), house, dial.kept)!;
    expect(back.props).toEqual({ entityId: 'sensor.air_humidity', icon: 'mdiWaterPercent' });
    // Without another sensor in between everything is there again.
    expect(carry(dial, look('number'), house, dial.kept)!.props).toEqual(typed.props);
  });
});

describe('another entity in the middle of the same pane', () => {
  const garage = smallHouse({
    Garage: {
      Hybrid: [
        'sensor | Battery | 80 | battery % m',
        'sensor | Fuel level | 50 | volume_storage % m',
        'sensor | Range | 200 | distance mi m',
        'sensor | Odometer | 12000 | distance mi m',
        'lock | Doors | locked',
      ],
      Other: [
        'sensor | Battery | 30 | battery % m',
        'sensor | Tire pressure | 32 | pressure psi m',
        'sensor | Odometer | 9000 | distance mi m',
        'lock | Doors | locked',
      ],
    },
  });
  const thing = (id: string) => garage.things.get(id)!;
  const car: Pane = {
    type: 'VehicleTile',
    props: {
      entityId: 'sensor.hybrid_battery',
      label: 'Mine',
      rangeEntityId: 'sensor.hybrid_range',
      // By hand: the gate it stands behind, and not its doors.
      lockEntityId: 'lock.other_doors',
    },
  };

  it('keeps the places as somebody has them, on the same device', () => {
    expect(aboutOther(car, thing('sensor.hybrid_fuel_level'), garage)).toMatchObject({
      entityId: 'sensor.hybrid_fuel_level',
      rangeEntityId: 'sensor.hybrid_range',
      lockEntityId: 'lock.other_doors',
    });
  });

  it('leaves a place empty that somebody has emptied', () => {
    const { lockEntityId: _lock, ...props } = car.props;
    const other = aboutOther({ ...car, props }, thing('sensor.hybrid_fuel_level'), garage);
    expect(other).toMatchObject({ rangeEntityId: 'sensor.hybrid_range' });
    expect(other).not.toHaveProperty('lockEntityId');
    expect(other).not.toHaveProperty('odometerEntityId');
  });

  it('takes those of the other one, on another', () => {
    const props = aboutOther(car, thing('sensor.other_battery'), garage);
    expect(props?.lockEntityId).toBe('lock.other_doors');
    expect(props).not.toHaveProperty('rangeEntityId');
  });

  it('is nothing for a look that cannot show it', () => {
    expect(aboutOther(car, thing('lock.hybrid_doors'), garage)).toBeNull();
  });
});
