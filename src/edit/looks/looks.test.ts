import { describe, expect, it } from 'vitest';
import type { Device, House, Thing } from '../../house';
import { bigHouse, demoHouse, sampleHouse, smallHouse } from '../../house/fixtures';
import { TILE_BY_TYPE, TILE_REGISTRY } from '../tileRegistry';
import { SIZE, type SizeClass } from '../types';
import { ICON_LIBRARY } from '../iconLookup';
import {
  alsoOnDevice,
  carry,
  dropOn,
  firstLook,
  lookById,
  lookOfType,
  LOOKS,
  looksFor,
  looksForPane,
  offersOf,
  placesOf,
  sizesOf,
  specOf,
  type Offer,
} from '.';

const houses: Array<[name: string, house: House]> = [
  ['recorded', demoHouse()],
  ['large', bigHouse()],
  ['sample', sampleHouse()],
];
const [recorded, large, sample] = houses.map(([, house]) => house);
const everything = (house: House): Array<Thing | Device> => [...house.things.values(), ...house.devices];
const allOffers = (house: House): Offer[] => everything(house).flatMap((one) => looksFor(one, house));
const deviceNamed = (house: House, name: string): Device => house.devices.find((d) => d.name === name)!;

describe('the table', () => {
  it('has a look for every type of pane, and no other', () => {
    expect(LOOKS.map((look) => look.type).sort()).toEqual(TILE_REGISTRY.map((tile) => tile.type).sort());
    expect(new Set(LOOKS.map((look) => look.id)).size).toBe(LOOKS.length);
    expect(new Set(LOOKS.map((look) => look.name)).size).toBe(LOOKS.length);
  });

  it('knows its places by the props of the pane', () => {
    const wrong = LOOKS.flatMap(({ id, type, mainProp, slots, needs = [], members, takes = [] }) => {
      const props = Object.keys(TILE_BY_TYPE[type].schema);
      const shared = { limits: ['thresholds'], low: ['warnBelow', 'alarmBelow'], scale: ['min', 'max'] };
      const used = [
        ...(mainProp ? [mainProp] : []),
        ...slots.map((slot) => slot.prop),
        ...needs,
        ...(members ? [members.prop] : []),
        ...takes.flatMap((name) => (name === 'precision' ? [name] : shared[name])),
      ];
      return used.filter((prop) => !props.includes(prop)).map((prop) => `${id}: ${prop}`);
    });
    expect(wrong).toEqual([]);
  });

  it('can always be closed: every look has a size that is as wide as the page', () => {
    expect(LOOKS.filter((look) => !look.sizes.some((size) => SIZE[size].w === 12))).toEqual([]);
  });

  it('has an entity and at least one role per place', () => {
    for (const { slots } of LOOKS) {
      expect(new Set(slots.map((slot) => slot.prop)).size).toBe(slots.length);
      expect(new Set(slots.map((slot) => slot.role)).size).toBe(slots.length);
    }
  });
});

describe.each(houses)('in the %s house', (_, house) => {
  const offers = allOffers(house);

  it('has a look for everything', () => {
    expect(everything(house).filter((one) => looksFor(one, house).length === 0)).toEqual([]);
  });

  it('only writes props the pane has, icons there are, and entities of the house', () => {
    const wrong = new Set<string>();
    for (const { look, props } of offers) {
      const schema = TILE_BY_TYPE[look.type].schema;
      for (const prop of Object.keys(props)) if (!(prop in schema)) wrong.add(`${look.id}: ${prop}`);
      if (typeof props.icon === 'string' && !(props.icon in ICON_LIBRARY)) wrong.add(props.icon);
      for (const slot of look.slots) {
        const id = props[slot.prop];
        if (id !== undefined && !house.things.has(String(id))) wrong.add(`${look.id}: ${String(id)}`);
      }
      if (JSON.stringify(props).includes('undefined')) wrong.add(`${look.id}: ${JSON.stringify(props)}`);
    }
    expect([...wrong]).toEqual([]);
  });

  it('gives a pane one of its own sizes, and never the same entity two places', () => {
    for (const { look, props, size, parts } of offers) {
      expect(sizesOf(look, props)).toContain(size);
      expect(sizesOf(look, props).some((s) => SIZE[s].w === 12)).toBe(true);
      expect(new Set(parts.map((part) => part.thing.id)).size).toBe(parts.length);
    }
  });

  it('goes to every other look and comes back as it was', () => {
    const lost: string[] = [];
    for (const one of everything(house)) {
      const [first] = looksFor(one, house);
      const item = { ...specOf(first) };
      for (const look of looksForPane(item, house)) {
        const there = carry(item, look, house);
        // What is offered can be had.
        if (!there) {
          lost.push(`${one.name}: ${first.look.id} to ${look.id}`);
          continue;
        }
        const back = carry(there, first.look, house, there.kept);
        if (JSON.stringify(sorted(back?.props)) !== JSON.stringify(sorted(item.props))) {
          lost.push(`${one.name}: ${first.look.id} to ${look.id} and back: ${JSON.stringify(back?.props)}`);
        }
      }
    }
    expect(lost.slice(0, 10)).toEqual([]);
  });
});

const sorted = (props: object = {}) => Object.entries(props).sort(([a], [b]) => a.localeCompare(b));

// The table of docs/design/editor.md section 4.
describe('the first guess', () => {
  const first = (house: House, id: string): [string, SizeClass] => {
    const { look, size } = firstLook(house.things.get(id)!, house)!;
    return [look.id, size];
  };

  it.each<[string, string, SizeClass]>([
    ['sensor.outside_temperature', 'number', 'S'],
    ['sensor.outside_humidity', 'number', 'S'],
    ['sensor.total_energy_kwh', 'days', 'M'],
    ['binary_sensor.basement_floor_wet', 'alarm', 'S'],
    ['binary_sensor.front_door', 'status', 'S'],
    ['binary_sensor.movement_backyard', 'status', 'S'],
    ['light.bed_light', 'color', 'M'],
    ['switch.ac', 'toggle', 'S'],
    ['lock.front_door', 'button', 'S'],
    ['cover.garage_door', 'button', 'S'],
    ['cover.front_gate', 'button', 'S'],
    ['cover.office_blind', 'blinds', 'M'],
    ['cover.pergola_roof', 'blinds', 'M'],
    ['cover.bedroom_curtains', 'curtain', 'M'],
    ['climate.ecobee', 'thermostat', 'M'],
    ['fan.living_room_fan', 'toggle', 'S'],
    ['media_player.kitchen', 'player', 'M'],
    ['camera.demo_camera', 'camera', 'M'],
    ['vacuum.demo_vacuum_1_first_floor', 'vacuum', 'M'],
    ['lawn_mower.my_lawn_mower', 'button', 'S'],
    ['weather.demo_weather_south', 'weather', 'L'],
    ['person.test_admin', 'person', 'S'],
    ['calendar.family', 'calendar', 'M'],
    ['todo.groceries', 'todo', 'M'],
    ['timer.tea', 'timer', 'M'],
    ['scene.movie_night', 'scene', 'S'],
    ['script.bedtime', 'button', 'S'],
  ])('for %s is %s', (id, look, size) => {
    expect(first(recorded, id)).toEqual([look, size]);
  });

  it.each<[string, string]>([
    ['light.floor_lamp', 'color'],
    ['light.landing', 'slider'],
    ['light.loft_fan_light', 'toggle'],
    ['sensor.oil_tank_level', 'tank'],
    ['sensor.water_softener_salt_level', 'tank'],
    ['binary_sensor.hall_smoke_detector_smoke_detected', 'alarm'],
    ['fan.bedroom_fan', 'light-and-fan'],
    ['fan.living_room_purifier', 'purifier'],
    ['sensor.washing_machine', 'appliance'],
    // One number of a car, a router or a robot is that number.
    ['sensor.model_y_battery_level', 'number'],
    ['sensor.dream_machine_wan_download', 'number'],
    ['sensor.robot_battery', 'number'],
  ])('for %s is %s', (id, look) => {
    expect(first(large, id)[0]).toBe(look);
  });

  it.each<[string, string, string[]]>([
    ['Model Y', 'car', ['range', 'charging', 'lock', 'climate', 'odometer', 'tires', 'start']],
    ['X5', 'car', ['range', 'charging', 'lock', 'odometer']],
    ['Robot', 'vacuum', ['battery']],
    ['Washing machine', 'appliance', ['finish']],
    ['Dishwasher', 'appliance', ['finish']],
    ['3D printer', 'appliance', ['finish']],
    ['Wallbox', 'appliance', ['power']],
    ['Dream Machine', 'gateway', ['download', 'upload', 'cpu', 'memory']],
    ['FRITZ!Box 7590', 'network', ['download', 'upload']],
    ['Starlink', 'starlink', ['download', 'upload', 'ping']],
    ['pve1', 'server', ['memory', 'disk']],
    ['DiskStation (Volume 1)', 'nas', []],
    ['Hive 1', 'hive', ['temperature', 'humidity']],
    ['Living room purifier', 'purifier', ['pm25', 'filter']],
    ['Bedroom fan', 'light-and-fan', ['light']],
    ['Oil tank', 'tank', []],
    ['Generator', 'generator', []],
    ['Home battery', 'energy', []],
    ['Hall thermostat', 'thermostat', ['temperature']],
    // Its own valve has no thermometer that is worth a chart, the room has one.
    ['Study radiator', 'thermostat', ['temperature']],
    ['Study motion', 'status', []],
    ['Study climate', 'readings', []],
    ['Study window', 'status', []],
    ['TV plug', 'toggle', []],
    ['Sump pump', 'alarm', []],
    ['AP Loft', 'status', []],
  ])('for all of %s is %s', (name, look, roles) => {
    const guess = firstLook(deviceNamed(large, name), large)!;
    expect(guess.look.id).toBe(look);
    expect(guess.parts.map((part) => part.slot.role)).toEqual(roles);
  });

  it('puts the outlets of a power strip in one table', () => {
    const strip = recorded.devices.find((d) => recorded.devices.some((other) => other.parentId === d.id))!;
    const guess = firstLook(strip, recorded)!;
    expect(guess.look.id).toBe('table');
    expect(guess.props.rows).toMatchObject([{ label: 'Outlet 1' }, { label: 'Outlet 2' }]);
  });

  it('takes the readings somebody looks at, under short names', () => {
    const labels = (name: string) =>
      (firstLook(deviceNamed(large, name), large)!.props.metrics as Array<{ label: string }>).map(
        (m) => m.label,
      );
    expect(labels('Boiler')).toEqual(['Flow', 'Hot water', 'Return', 'System pressure']);
    expect(labels('Study climate')).toEqual(['Temperature', 'Humidity']);
    expect(labels('Printer')).toEqual(['Black', 'Cyan', 'Magenta', 'Yellow']);
    expect(labels('Refrigerator').slice(0, 2)).toEqual(['Freezer', 'Fridge']);
  });

  it('calls the pane of a device by the name of the device', () => {
    expect(firstLook(deviceNamed(large, 'Front door'), large)!.props.label).toBe('Front door');
    expect(firstLook(deviceNamed(large, 'Model Y'), large)!.props.label).toBe('Model Y');
    // The light of a lamp is called what the lamp is called, also after somebody renames it.
    expect(firstLook(deviceNamed(large, 'Floor lamp'), large)!.props.label).toBeUndefined();
    expect(
      firstLook(large.things.get('sensor.boiler_flow_temperature')!, large)!.props.label,
    ).toBeUndefined();
  });
});

describe('what there is for a look', () => {
  const names = (house: House, id: string) =>
    offersOf(lookById(id)!, house).map((o) => o.props.label ?? o.main?.name);

  it('is the devices it fits, best first', () => {
    expect(names(large, 'car')).toEqual(['Model Y', 'X5']);
    // The generator has a tank as well. The fuel of a car can be drawn as one, and comes last.
    expect(names(large, 'tank').slice(0, 5).sort()).toEqual([
      'Generator',
      'Oil tank',
      'Propane tank',
      'Rainwater cistern',
      'Water softener',
    ]);
    expect(names(large, 'thermostat')).toHaveLength(15);
    expect(names(recorded, 'car')).toEqual([]);
  });

  it('comes ready made where it is about the whole house', () => {
    expect(offersOf(lookById('energy')!, large)[0].props).toMatchObject({
      solarEntityId: 'sensor.home_battery_solar_power',
    });
    expect(offersOf(lookById('people')!, large)[0].props.personIds).toHaveLength(4);
    expect(offersOf(lookById('table')!, large)[0].props.rows).not.toHaveLength(0);
    expect(names(recorded, 'clock')).toEqual(['Clock']);
    // There is nothing to show without an address, and nobody can guess that.
    expect(names(large, 'radar')).toEqual([]);
  });

  it('shows the same entity once', () => {
    for (const look of LOOKS) {
      const mains = offersOf(look, large).flatMap((o) => o.main?.id ?? []);
      expect(new Set(mains).size, look.id).toBe(mains.length);
    }
  });
});

describe('limits', () => {
  const props = (house: House, id: string, look: string) =>
    looksFor(house.things.get(id)!, house).find((o) => o.look.id === look)!.props;

  it('come with a battery that has to be changed and with a freezer', () => {
    const battery = { warn: { lt: 20 }, alarm: { lt: 10 } };
    expect(props(large, 'sensor.study_window_battery', 'number').thresholds).toEqual(battery);
    expect(props(large, 'sensor.study_window_battery', 'ring')).toMatchObject({
      warnBelow: 20,
      alarmBelow: 10,
    });
    expect(props(large, 'sensor.refrigerator_freezer_temperature', 'number').thresholds).toEqual({
      alarm: { gt: -9 },
    });
    expect(props(sample, 'sensor.softener_salt', 'tank')).not.toHaveProperty('warnBelow');
  });

  it('do not come with a phone, a car, a humidity or the rain', () => {
    for (const id of [
      'sensor.anna_s_iphone_battery_level',
      'sensor.model_y_battery_level',
      'sensor.wine_climate_humidity',
    ])
      expect(props(large, id, 'number')).not.toHaveProperty('thresholds');
    expect(props(large, 'sensor.wine_climate_humidity', 'ring')).toMatchObject({
      warnBelow: null,
      alarmBelow: null,
    });
    expect(props(large, 'sensor.rainwater_cistern_fill_level', 'tank')).toMatchObject({ warnBelow: null });
  });

  it('is on a scale the reading is on', () => {
    for (const house of [recorded, large, sample]) {
      for (const { look, main, props: p } of allOffers(house)) {
        if (look.id !== 'dial' || !main!.reported) continue;
        const value = Number(main!.seen.state);
        expect([main!.id, value >= (p.min as number), value <= (p.max as number)]).toEqual([
          main!.id,
          true,
          true,
        ]);
      }
    }
  });
});

describe('switching looks', () => {
  const item = (type: string, props: Record<string, unknown>, w = 3, h = 4) => ({ type, props, w, h });
  const look = (id: string) => lookById(id)!;

  it('takes the name, the icon, the limits, the scale and the decimals along', () => {
    const limits = { warn: { gt: 70 }, alarm: { gt: 85 } };
    const before = item('GaugeTile', {
      entityId: 'sensor.basement_humidity',
      label: 'Under the stairs',
      icon: 'mdiPaw',
      min: 20,
      max: 90,
      precision: 1,
      thresholds: limits,
    });
    expect(carry(before, look('bar'), sample)!.props).toEqual(before.props);
    const number = carry(before, look('number'), sample)!;
    expect(number.props).toMatchObject({
      label: 'Under the stairs',
      icon: 'mdiPaw',
      precision: 1,
      thresholds: limits,
    });
    expect(number.props).not.toHaveProperty('min');
    // Three looks later the scale is still there.
    const ring = carry(number, look('ring'), sample, number.kept)!;
    expect(carry(ring, look('dial'), sample, ring.kept)!.props).toEqual(before.props);
  });

  it('leaves behind what the look had by itself', () => {
    const tank = carry(
      item('ValueTile', { entityId: 'sensor.fuel_oil_level', icon: 'mdiBarrel' }),
      look('tank'),
      sample,
    )!;
    expect(tank.props).toEqual({ entityId: 'sensor.fuel_oil_level', icon: 'mdiBarrel' });
    const car = specOf(firstLook(deviceNamed(sample, 'Model 3'), sample)!);
    const number = carry(car, look('status'), sample)!;
    expect(number.props.icon).not.toBe('mdiCar');
    expect(number.props).not.toHaveProperty('label');
  });

  it('turns the marks of a tank into limits, and back', () => {
    const number = carry(item('TankTile', { entityId: 'sensor.propane_level' }), look('number'), sample)!;
    expect(number.props.thresholds).toEqual({ warn: { lt: 25 }, alarm: { lt: 10 }, inclusive: true });
    // None on purpose stays none.
    const none = carry(
      item('ValueTile', { entityId: 'sensor.ups_battery', thresholds: {} }),
      look('ring'),
      sample,
    )!;
    expect(none.props).toMatchObject({ warnBelow: null, alarmBelow: null });
  });

  it('puts the same speeds in every pane for a line', () => {
    const network = specOf(firstLook(deviceNamed(large, 'Dream Machine'), large)!);
    const props = carry(network, look('network'), large)!.props;
    expect(props).toMatchObject({
      entityId: 'sensor.dream_machine_state',
      downloadEntityId: 'sensor.dream_machine_wan_download',
      uploadEntityId: 'sensor.dream_machine_wan_upload',
      label: 'Dream Machine',
    });
  });

  it('does not bring back what somebody took out', () => {
    const { pingEntityId: _, ...props } = specOf(firstLook(deviceNamed(large, 'Starlink'), large)!).props;
    const there = carry(item('StarlinkTile', props), look('network'), large)!;
    const back = carry(item(there.type, there.props), look('starlink'), large, there.kept)!;
    expect(back.props).not.toHaveProperty('pingEntityId');
  });

  it('keeps the size when it can', () => {
    const at = (w: number, h: number, id: string) => {
      const { w: nw, h: nh } = carry(
        item('ValueTile', { entityId: 'sensor.ups_battery' }, w, h),
        look(id),
        sample,
      )!;
      return [nw, nh];
    };
    expect(at(6, 8, 'ring')).toEqual([6, 8]);
    expect(at(3, 4, 'chart')).toEqual([3, 4]);
    expect(at(4, 7, 'ring')).toEqual([3, 8]);
  });

  it('knows when it cannot', () => {
    expect(
      carry(item('ValueTile', { entityId: 'sensor.ups_battery' }), look('thermostat'), sample),
    ).toBeNull();
    expect(carry(item('ValueTile', { entityId: 'sensor.gone' }), look('ring'), sample)).toBeNull();
    expect(carry(item('GoneTile', { entityId: 'sensor.ups_battery' }), look('ring'), sample)).toBeNull();
  });
});

describe('a pane on the page', () => {
  const car = specOf(firstLook(deviceNamed(large, 'Model Y'), large)!);

  it('says what is in its places and where that is from', () => {
    const places = placesOf(car, large);
    expect(places.map((p) => [p.slot.role, p.thing?.short, p.from])).toContainEqual([
      'range',
      'Battery range',
      'device',
    ]);
    expect(
      placesOf({ type: car.type, props: { ...car.props, lockEntityId: 'lock.gone' } }, large)[2],
    ).toMatchObject({
      id: 'lock.gone',
      thing: undefined,
    });
    // All four tires can stand there.
    expect(places.find((p) => p.slot.role === 'tires')!.options).toHaveLength(4);
    const radiator = specOf(firstLook(deviceNamed(large, 'Study radiator'), large)!);
    expect(placesOf(radiator, large)[0]).toMatchObject({ from: 'area' });
  });

  it('fills a place from the device before the room, and with what says something', () => {
    const battery = (n: string) => `sensor | Battery | ${n} | battery % m`;
    const warm = (t: string) => `sensor | Temperature | ${t} | temperature °C m`;
    const house = smallHouse({
      Den: {
        'Den sensor': [warm('18'), 'sensor | Humidity | 40 | humidity % m'],
        Thermostat: ['climate | | heat', warm('20')],
        // Two of them, and the first one has never said anything.
        Robot: ['vacuum | | docked', 'sensor | A battery | unknown | battery % m', battery('80')],
      },
    });
    const propsOf = (id: string) => specOf(firstLook(house.things.get(id)!, house)!).props;
    expect(propsOf('climate.thermostat').temperatureHistoryEntityId).toBe('sensor.thermostat_temperature');
    expect(propsOf('vacuum.robot').batteryEntityId).toBe('sensor.robot_battery');
  });

  it('lists what else is on the device', () => {
    const left = alsoOnDevice(car, large).map((t) => t.short);
    expect(left).toContain('Sentry mode');
    expect(left).not.toContain('Battery level');
    expect(alsoOnDevice({ type: 'ClockTile', props: {} }, large)).toEqual([]);
  });

  it('offers its own look too, and only what is about the same thing', () => {
    const looks = looksForPane(car, large).map((l) => l.id);
    expect(looks[0]).toBe('car');
    expect(looks).toContain('ring');
    expect(looks).not.toContain('blinds');
    expect(
      looksForPane({ type: 'PlotTile', props: { entityId: 'sensor.gone' } }, large).map((l) => l.id),
    ).toEqual(['chart']);
  });

  it('takes what is dropped on it', () => {
    const thing = (id: string) => large.things.get(id)!;
    const number = {
      type: 'ValueTile',
      props: { entityId: 'sensor.boiler_pressure', label: 'Mine', precision: 2 },
    };
    expect(dropOn(number, thing('sensor.oil_tank_level'), large)).toMatchObject({
      entityId: 'sensor.oil_tank_level',
      precision: 2,
    });
    expect(dropOn(number, thing('light.landing'), large)).toBeNull();
    // Its own battery goes to its place, and nothing else changes.
    const robot = { type: 'VacuumTile', props: { entityId: 'vacuum.robot', label: 'Dusty' } };
    expect(dropOn(robot, thing('sensor.robot_battery'), large)).toEqual({
      ...robot.props,
      batteryEntityId: 'sensor.robot_battery',
    });
    expect(dropOn(robot, thing('sensor.mower_battery'), large)).toBeNull();
    const list = { type: 'StatusListTile', props: { label: 'Doors', entries: [] } };
    expect(dropOn(list, thing('lock.front_door_lock'), large)).toMatchObject({
      entries: [{ entityId: 'lock.front_door_lock', label: 'Front door lock' }],
    });
  });
});

it('finds the look of a saved pane by its type', () => {
  expect(lookOfType('GaugeTile')?.name).toBe('Dial');
  expect(lookOfType('SomethingFromBefore')).toBeUndefined();
});
