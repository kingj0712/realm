// What a temperature, a battery and a level are about. Every one of these was wrong on the
// first page of somebody's house once.
import { describe, expect, it } from 'vitest';
import type { House } from '../../house';
import { bigHouse, smallHouse } from '../../house/fixtures';
import { firstLook, limitsFor, looksFor, scaleOf } from '.';
import { interestOf } from './about';
import { roomHumidity, roomsProps, roomTemperature } from './whole';

const large = bigHouse();
const temperature = (t: number, more = '') => `sensor | Temperature | ${t} | temperature °C m${more}`;
const humidity = (h: number) => `sensor | Humidity | ${h} | humidity % m`;
const battery = (name: string, n = 7) => `sensor | ${name} | ${n} | battery % m`;
const area = (house: House, name: string) => house.areas.find((a) => a.name === name)!;
const limits = (house: House, id: string) => limitsFor(house.things.get(id)!, house);

describe('the temperature of a room', () => {
  it('is not that of a fridge, a freezer, a boiler, a disk, an aquarium or a car', () => {
    const cells = (roomsProps(large.areas, large)!.rows as Array<{ cells: Array<{ entityId: string }> }>)
      .flatMap((row) => row.cells)
      .map((cell) => large.things.get(cell.entityId)!.name);
    expect(cells).toContain('Kitchen climate Temperature');
    const wrong = /fridge|freezer|boiler|furnace|nas|disk|encharge|model y|x5|aquarium|oven|water/i;
    expect(cells.filter((name) => wrong.test(name))).toEqual([]);
  });

  it('is nothing where only something else was measured', () => {
    for (const name of [
      'Fridge',
      'Chest freezer',
      'Boiler',
      'NAS',
      'Aquarium',
      'Oven',
      'Heat pump',
      'Kitchen fridge',
      'Garden pool',
    ]) {
      const house = smallHouse({ Kitchen: { [name]: [temperature(4), humidity(60)] } });
      expect([name, roomTemperature(house.areas[0], house)?.id]).toEqual([name, undefined]);
      expect([name, roomHumidity(house.areas[0], house)?.id]).toEqual([name, undefined]);
    }
    for (const own of ['Supply temperature', 'Disk temperature', 'Drive temperature', 'Probe temperature']) {
      const house = smallHouse({ Rack: { Box: [`sensor | ${own} | 41 | temperature °C m`] } });
      expect([own, roomTemperature(house.areas[0], house)?.id]).toEqual([own, undefined]);
    }
    // A plug that says how warm it is.
    const plug = smallHouse({
      Den: { Lamp: ['switch | | on', 'sensor | Power | 4 | power W m', temperature(38)] },
    });
    expect(roomTemperature(plug.areas[0], plug)).toBeUndefined();
  });

  it('is not that of the coop in the yard, unless the room is the coop', () => {
    const coop = { 'Coop sensor': [temperature(3), humidity(70)] };
    const yard = smallHouse({ Yard: coop });
    expect(roomTemperature(yard.areas[0], yard)).toBeUndefined();
    expect(roomHumidity(yard.areas[0], yard)).toBeUndefined();
    const own = smallHouse({ Coop: coop });
    expect(roomTemperature(own.areas[0], own)?.name).toBe('Coop sensor Temperature');
  });

  it('is that of a sensor with a part of the name of the room, where that part is a place', () => {
    const of = (room: string, device: string) => {
      const house = smallHouse({ [room]: { [device]: [temperature(12), humidity(60)] } });
      return roomTemperature(house.areas[0], house) !== undefined;
    };
    for (const [room, device] of [
      ['Chicken coop', 'Coop sensor'],
      ['Garden shed', 'Shed sensor'],
      ['Pole barn', 'Barn thermometer'],
      ['Patio', 'Outdoor sensor'],
      ['Porch', 'Outside thermometer'],
      ['Back yard', 'Outdoor sensor'],
    ])
      expect([room, device, of(room, device)]).toEqual([room, device, true]);
    for (const [room, device] of [
      // Still in something, or somewhere else.
      ['Chicken coop', 'Coop water'],
      ['Back yard', 'Shed sensor'],
      ['Kitchen', 'Outdoor sensor'],
      ['Boiler room', 'Boiler sensor'],
      ['Pool house', 'Pool sensor'],
    ])
      expect([room, device, of(room, device)]).toEqual([room, device, false]);
  });

  it('is that of the device that was put up for it', () => {
    const house = smallHouse({
      'Boiler room': {
        Motion: ['binary_sensor | | off | motion', temperature(24)],
        'Boiler room sensor': [temperature(18), humidity(50)],
        Boiler: [temperature(64)],
      },
      Hall: { Motion: [temperature(20)], 'Hall thermometer': [temperature(19)] },
      Bedroom: { 'Heat pump': ['climate | | heat', temperature(21)] },
    });
    expect(roomTemperature(area(house, 'Boiler room'), house)?.name).toBe('Boiler room sensor Temperature');
    expect(roomTemperature(area(house, 'Hall'), house)?.name).toBe('Hall thermometer Temperature');
    // What heats a room and says how warm it is there is a thermostat.
    expect(roomTemperature(area(house, 'Bedroom'), house)?.name).toBe('Heat pump Temperature');
    expect(roomTemperature(area(large, 'Entrance hall'), large)?.name).not.toMatch(/motion/i);
  });

  it('is what a thermostat goes by, and not that of the aquarium beside it', () => {
    const house = smallHouse({
      Den: {
        Aquarium: [temperature(25)],
        Radiator: ['climate | | heat'],
        'Den sensor': [temperature(20), humidity(40)],
        Terrarium: ['climate | | heat', temperature(31)],
        Pool: ['climate | | heat'],
      },
    });
    const history = (id: string) =>
      looksFor(house.things.get(id)!, house).find((o) => o.look.id === 'thermostat')!.props
        .temperatureHistoryEntityId;
    expect(history('climate.radiator')).toBe('sensor.den_sensor_temperature');
    expect(history('climate.terrarium')).toBe('sensor.terrarium_temperature');
    expect(history('climate.pool')).toBeUndefined();
  });
});

describe('the limit of a freezer', () => {
  const freezer = { alarm: { gt: -9 } };
  const house = smallHouse({
    Kitchen: {
      'Fridge freezer': [
        'sensor | Fridge temperature | 4 | temperature °C m',
        'sensor | Freezer temperature | -18 | temperature °C m',
        temperature(5),
      ],
      Freezer: [temperature(38, ' | diagnostic')],
      'Freezer plug': ['switch | | on', 'sensor | Power | 70 | power W m', temperature(33)],
      'Chest freezer': [temperature(-19)],
    },
  });

  it('is for the freezer and not for the fridge, the plug or a chip', () => {
    expect(limits(house, 'sensor.fridge_freezer_freezer_temperature')).toEqual(freezer);
    expect(limits(house, 'sensor.chest_freezer_temperature')).toEqual(freezer);
    for (const id of [
      'sensor.fridge_freezer_fridge_temperature',
      // Which of the two nobody can tell.
      'sensor.fridge_freezer_temperature',
      'sensor.freezer_temperature',
      'sensor.freezer_plug_temperature',
    ])
      expect([id, limits(house, id)]).toEqual([id, undefined]);
  });

  it('leaves the others a scale that does not reach to the oven', () => {
    const cold = smallHouse({ Attic: { Sensor: [temperature(-4)] } });
    expect(scaleOf(cold.things.get('sensor.sensor_temperature')!, cold)).toEqual({ min: -30, max: 20 });
  });
});

describe('the limits of a battery', () => {
  const button = { warn: { lt: 20 }, alarm: { lt: 10 } };

  it('come with one that somebody has to change', () => {
    const house = smallHouse({
      Hall: {
        Door: ['binary_sensor | | off | door', battery('Battery')],
        Remote: ['event | Action | unknown', `${battery('Battery')} | diagnostic`],
        UPS: [battery('Battery'), 'sensor | Load | 80 | power W m'],
      },
    });
    for (const id of ['sensor.door_battery', 'sensor.remote_battery', 'sensor.ups_battery'])
      expect([id, limits(house, id)]).toEqual([id, button]);
  });

  it('do not come with what is charged, from the wall or from the roof', () => {
    const house = smallHouse({
      Garage: {
        'SolarEdge I1': { by: 'solaredge_modbus_multi', has: [battery('Battery 1 state of energy')] },
        'Encharge 122302': { by: 'enphase_envoy', has: [battery('Battery')] },
        'sonnenbatterie 12345': { by: 'sonnenbatterie', has: [battery('State battery percentage user')] },
        'Delta 2': { by: 'ecoflow_cloud', has: [battery('Main battery level')] },
        Inverter: [battery('Battery'), 'sensor | Battery power | -200 | power W m'],
        'Pixel Watch': { by: 'mobile_app', has: [battery('Battery level')] },
        iPhone: { by: 'icloud', has: [battery('Battery')] },
        Tag: ['device_tracker | | home', battery('Battery')],
        Robot: ['vacuum | | docked', battery('Battery')],
      },
    });
    const batteries = [...house.things.values()].filter((t) => t.deviceClass === 'battery');
    expect(batteries).toHaveLength(9);
    for (const { id } of batteries) expect([id, limits(house, id)]).toEqual([id, undefined]);
  });
});

describe('what somebody looks at first', () => {
  it('is how high the water stands, and not the battery of the pump', () => {
    const house = smallHouse({
      Basement: {
        'Sump pump': ['sensor | Pit level | 8 | distance in m', battery('Backup battery', 100)],
      },
    });
    const [pit, spare] = ['pit_level', 'backup_battery'].map((id) =>
      house.things.get(`sensor.sump_pump_${id}`)!,
    );
    expect(interestOf(pit)).toBeGreaterThan(interestOf(spare));
    expect(firstLook(house.devices[0], house)!.props).toMatchObject({
      metrics: [{ entityId: pit.id }, { entityId: spare.id }],
    });
  });

  it('is a tank for a rain barrel, without limits', () => {
    const house = smallHouse({ Yard: { 'Rain barrel': ['sensor | | 82 | - % m'] } });
    const guess = firstLook(house.devices[0], house)!;
    expect(guess.look.id).toBe('tank');
    expect(guess.props).toMatchObject({ warnBelow: null, alarmBelow: null });
  });
});
