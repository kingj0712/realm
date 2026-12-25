import { describe, expect, it } from 'vitest';
import { HassStore } from '../hass/HassStore';
import { createMockStore } from '../hass/MockHass';
import type { HassEntity, HassRegistries } from '../types';
import { buildHouse } from './build';
import {
  bigHouse,
  demoHouse,
  recordedNames,
  recordedRegistries,
  recordedStates,
  sampleHouse,
} from './fixtures';
import { largeHouse } from './fixtures/largeHouse';
import { ownName, withoutArea, withoutPrefix } from './names';
import { LOOSE } from './sampleHouse';
import { searchHouse } from './search';
import { houseOf } from './useHouse';

// The machine CI runs on is a few times slower than anything somebody edits a dashboard on.
const PATIENCE = process.env.CI ? 4 : 1;
const median = (times: number[]) => times.sort((a, b) => a - b)[Math.floor(times.length / 2)];

describe('a real Home Assistant, recorded', () => {
  const house = demoHouse();
  const thing = (id: string) => house.things.get(id)!;

  it('has the floors from the ground up and then down, and the rooms by floor in the order of Home Assistant', () => {
    expect(house.floors.map((f) => [f.name, f.level])).toEqual([
      ['Ground floor', 0],
      ['First floor', 1],
      ['Basement', -1],
    ]);
    // The garden has no floor and comes last.
    expect(house.areas.map((a) => a.name)).toEqual([
      'Living room',
      'Kitchen',
      'Entrance',
      'Garage',
      'Bedroom',
      'Office',
      'Attic',
      'Cellar',
      'Garden',
    ]);
  });

  it('gives every entity the name and the room the frontend of Home Assistant gives it', () => {
    const areas = new Map(house.areas.map((a) => [a.id, a.name]));
    const devices = new Map(house.devices.map((d) => [d.id, d.name]));
    const wrong = [...house.things.values()].flatMap((t) => {
      const theirs = recordedNames[t.id];
      const own = ownName(
        recordedRegistries.entities?.[t.id] ?? { entity_id: t.id },
        t.deviceId && devices.get(t.deviceId),
      );
      const ours = {
        entity: own ?? (t.deviceId ? devices.get(t.deviceId) : undefined) ?? t.name,
        device: t.deviceId && devices.get(t.deviceId),
        area: t.areaId && areas.get(t.areaId),
      };
      return JSON.stringify([ours.entity, ours.device, ours.area]) ===
        JSON.stringify([theirs.entity, theirs.device, theirs.area])
        ? []
        : [[t.id, ours, theirs]];
    });
    expect(wrong).toEqual([]);
  });

  it('puts an entity where it was put itself, before its device', () => {
    expect(thing('sensor.outside_temperature').areaId).toBe('garden');
    expect(thing('sensor.outside_temperature_battery').areaId).toBe('garage');
  });

  it('puts an outlet where its power strip stands, unless it was moved', () => {
    expect(thing('switch.power_strip_with_2_sockets_outlet_1').areaId).toBe('office');
    expect(thing('switch.power_strip_with_2_sockets_outlet_2').areaId).toBe('bedroom');
    const outlet = house.devices.find((d) => d.name === 'Outlet 1')!;
    expect(house.devices.find((d) => d.id === outlet.parentId)?.name).toBe('Power strip with 2 sockets');
  });

  it('leaves out what is hidden, and the insides of Home Assistant', () => {
    expect(house.things.has('switch.decorative_lights')).toBe(false);
    expect([...house.things.values()].map((t) => t.domain)).not.toContain('tts');
    expect(house.things.has('zone.home')).toBe(false);
  });

  it('has services and helpers outside the rooms', () => {
    expect(house.unplaced.filter((d) => d.service).map((d) => d.name)).toEqual(['Backup', 'Sun']);
    const kinds = Object.fromEntries(house.kinds.map((k) => [k.name, k.things.map((t) => t.id)]));
    expect(kinds.Scenes).toEqual(['scene.movie_night']);
    expect(kinds.Helpers).toContain('input_boolean.guest_mode');
    expect(kinds.Doors).toBeUndefined();
  });

  it('knows which one has never said anything', () => {
    expect(thing('sensor.never_reported').reported).toBe(false);
    // Nobody has pressed it yet.
    expect(thing('input_button.ring_bell').reported).toBe(true);
    expect(thing('sensor.outside_temperature').reported).toBe(true);
  });

  it('knows a number from a word, also when it is offline', () => {
    expect(thing('sensor.outside_temperature')).toMatchObject({ numeric: true, unit: '°C' });
    expect(thing('sensor.never_reported').numeric).toBe(true);
    expect(thing('sensor.thermostat').numeric).toBe(false);
    expect(thing('sensor.sun_next_dawn').numeric).toBe(false);
  });

  it('keeps the thermometer somebody chose for a room', () => {
    expect(house.areas.find((a) => a.id === 'cellar')?.humidityId).toBe('sensor.basement_humidity');
  });
});

describe('names', () => {
  it.each([
    ['Bedroom climate Temperature', 'Bedroom climate', 'Temperature'],
    ['Bedroom: lamp', 'bedroom', 'Lamp'],
    ['Sonos - PM2.5', 'Sonos', 'PM2.5'],
    ['Bedroom', 'Bed', null],
    ['Bedroom', 'Bedroom', null],
  ])('%s without %s', (name, prefix, rest) => {
    expect(withoutPrefix(name, prefix)).toBe(rest);
  });

  it('reads the names of an older Home Assistant, which had the device in front', () => {
    expect(ownName({ entity_id: 'a.b', name: 'Fridge Door' }, 'Fridge')).toBe('Door');
    expect(ownName({ entity_id: 'a.b', name: 'Fridge' }, 'Fridge')).toBeUndefined();
  });

  it.each([
    ['Kitchen lights', 'Kitchen', 'Lights'],
    ['Basement temperature', 'Basement', 'Temperature'],
    ['Lamp (Kitchen)', 'Kitchen', 'Lamp'],
    ['Licht Küche', 'Küche', 'Licht'],
    ['Radio in the kitchen', 'Kitchen', 'Radio'],
    // What is left has to be a name.
    ['Kitchen', 'Kitchen', 'Kitchen'],
    ['Bedroom 2', 'Bedroom', 'Bedroom 2'],
    ['Kitchenette', 'Kitchen', 'Kitchenette'],
  ])('%s in the %s is %s', (name, area, short) => {
    expect(withoutArea(name, area)).toBe(short);
  });
});

describe('an installation with next to nothing in it', () => {
  it('is an empty house and no error', () => {
    const house = buildHouse({ states: {}, registries: {}, isLive: null });
    expect(house).toMatchObject({ floors: [], areas: [], devices: [], kinds: [] });
  });

  it('works without the registries, which not every version has', () => {
    const house = buildHouse({ states: recordedStates, registries: {}, isLive: () => true });
    expect(house.things.size).toBeGreaterThan(150);
    expect(house.areas).toEqual([]);
  });

  it('does not stumble over ids that lead nowhere', () => {
    const lamp = { ...recordedStates['light.bed_light'], entity_id: 'light.x' };
    const registries: HassRegistries = {
      areas: { a: { area_id: 'a', name: 'A', floor_id: 'gone' } },
      devices: { d: { id: 'd', area_id: 'gone', parent_device_id: 'gone' } },
      entities: { 'light.x': { entity_id: 'light.x', device_id: 'd', area_id: 'gone' } },
    };
    const house = buildHouse({ states: { 'light.x': lamp }, registries, isLive: () => true });
    expect(house.areas[0].floorId).toBeUndefined();
    expect(house.unplaced.map((d) => d.name)).toEqual(['Unnamed device']);
  });
});

describe('a large house', () => {
  it('is read in less than 20 ms', () => {
    const made = largeHouse();
    expect(Object.keys(made.states).length).toBeGreaterThan(2400);
    const times = Array.from({ length: 15 }, () => {
      const start = performance.now();
      buildHouse({ ...made, isLive: () => true });
      return performance.now() - start;
    });
    expect(median(times)).toBeLessThan(20 * PATIENCE);
  });

  const house = bigHouse();
  const ids = (query: string) => searchHouse(house, query).things.map((t) => t.id);

  it('is searched in less than 5 ms per key', () => {
    const query = 'bedroom temperature';
    searchHouse(house, 'x');
    const times = Array.from({ length: query.length }, (_, i) => {
      const start = performance.now();
      searchHouse(house, query.slice(0, i + 1));
      return performance.now() - start;
    });
    expect(median(times)).toBeLessThan(5 * PATIENCE);
  });

  it('finds a thing by its room and what it is', () => {
    // It is called "Bedside left", and stands in the bedroom.
    expect(ids('bed light')).toContain('light.bedside_left');
    expect(ids('bedroom battery')).toContain('sensor.bedroom_window_battery');
    expect(ids('garage')[0]).toMatch(/garage/);
    expect(ids('dehumidifier')[0]).toBe('humidifier.cellar_dehumidifier');
    // What makes it warm does not say heating.
    expect(ids('heating')).toEqual(
      expect.arrayContaining(['sensor.boiler_flow_temperature', 'climate.living_room_radiator']),
    );
    expect(searchHouse(house, 'heating').devices.map((d) => d.name)).toEqual(
      expect.arrayContaining(['Boiler', 'Furnace', 'Hall thermostat']),
    );
  });

  it('finds it by a part of its id, without accents, and in any order', () => {
    expect(ids('wine_climate_temp')).toContain('sensor.wine_climate_temperature');
    expect(ids('temperature wine')).toContain('sensor.wine_climate_temperature');
    expect(ids('fritz download')).toContain('sensor.fritz_box_7590_download_throughput');
  });

  it('has the devices and the rooms as well', () => {
    expect(searchHouse(house, 'model').devices.map((d) => d.name)).toContain('Model Y');
    expect(searchHouse(house, 'tesla').devices.map((d) => d.name)).toContain('Model Y');
    expect(searchHouse(house, 'guest').areas.map((a) => a.name)).toEqual(['Guest room', 'Guest toilet']);
    expect(searchHouse(house, 'zzz')).toEqual({ areas: [], devices: [], things: [] });
    expect(searchHouse(house, '  ')).toEqual({ areas: [], devices: [], things: [] });
  });

  it('puts what never says anything behind what does', () => {
    const found = searchHouse(house, 'sensor').things;
    const silent = found.findIndex((t) => !t.reported);
    expect(silent).toBeGreaterThan(10);
    expect(found.slice(silent).every((t) => !t.reported)).toBe(true);
  });
});

describe('the sample house', () => {
  const states = createMockStore().getAllEntities();
  const house = sampleHouse();

  it('has a place for every demo entity', () => {
    const lost = Object.keys(states).filter((id) => {
      const thing = house.things.get(id);
      return thing && !thing.deviceId && !LOOSE.has(id);
    });
    expect(lost, 'Give it a device in sampleHouse.ts, or add it to LOOSE').toEqual([]);
  });

  it('calls a device what Home Assistant would call its entity', () => {
    const wrong = house.devices.filter((d) => d.things.some((t) => t.itself && t.name !== d.name));
    expect(wrong.map((d) => d.name)).toEqual([]);
  });

  it('only has entities the demo has', () => {
    const { entities = {} } = createMockStore().getRegistries();
    expect(Object.keys(entities).filter((id) => !states[id])).toEqual([]);
    expect([...LOOSE].filter((id) => !states[id])).toEqual([]);
  });
});

describe('the house of the store', () => {
  const live = (state: string, attributes = {}): HassEntity => ({
    entity_id: 'light.real',
    state,
    attributes: { friendly_name: 'Real', ...attributes },
    last_changed: '2026-12-25T00:00:00Z',
    last_updated: '2026-12-25T00:00:00Z',
    context: { id: '1', user_id: null, parent_id: null },
  });

  it('is the same object until something in it changed', () => {
    const store = createMockStore();
    const sample = houseOf(store);
    expect(houseOf(store)).toBe(sample);
    store.setEntity('light.kitchen_main', { state: 'off' });
    expect(houseOf(store)).toBe(sample);

    let told = 0;
    store.subscribeHouse(() => (told += 1));
    const registries = { areas: { a: { area_id: 'a', name: 'A' } } };
    store.setRegistries(registries);
    store.setRegistries({ ...registries });
    expect(told).toBe(1);

    store.syncFromLive({ 'light.real': live('on') });
    const real = houseOf(store);
    // No sample is left once there is a real one.
    expect([...real.things.keys()]).toEqual(['light.real']);
    expect(real.areas.map((a) => a.name)).toEqual(['A']);

    store.syncFromLive({ 'light.real': live('off') });
    expect(houseOf(store)).toBe(real);
    // A battery has another picture for every tenth.
    store.syncFromLive({ 'light.real': live('off', { icon: 'mdi:battery-40' }) });
    expect(houseOf(store)).toBe(real);
    store.syncFromLive({ 'light.real': live('off', { friendly_name: 'Lamp' }) });
    expect(houseOf(store).things.get('light.real')?.name).toBe('Lamp');
    store.syncFromLive({ 'light.real': live('unavailable', { friendly_name: 'Lamp' }) });
    expect(houseOf(store).things.get('light.real')?.reported).toBe(false);
  });

  it('is empty for a store without anything', () => {
    expect(houseOf(new HassStore()).things.size).toBe(0);
  });
});
