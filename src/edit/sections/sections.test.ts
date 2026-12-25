import { describe, expect, it } from 'vitest';
import { buildHouse, EMPTY_HOUSE, type House } from '../../house';
import { bigHouse, demoHouse, sampleHouse, smallHouse } from '../../house/fixtures';
import { largeHouse } from '../../house/fixtures/largeHouse';
import { isSectionHeader } from '../../layout/sections';
import type { HassRegistries } from '../../types';
import { findEntityIds } from '../entityRemap';
import { lookOfType, sizesOf } from '../looks';
import { SAMPLE_LAYOUTS } from '../sampleLayouts';
import { TILE_BY_TYPE } from '../tileRegistry';
import { SIZE, type LayoutItem } from '../types';
import {
  buildHome,
  buildSection,
  fitTemplate,
  layOutHome,
  layOutSection,
  type HomePlan,
  type SectionPlan,
} from '.';
import { dice, faults } from './fixtures';
import { reportHome } from './report';

const large = bigHouse();
const recorded = demoHouse();
const ids = () => {
  let n = 0;
  return () => `i${n++}`;
};
const room = (house: House, name: string): SectionPlan =>
  buildSection(
    house.areas.find((a) => a.name === name)!,
    house,
  );
const names = (plan: SectionPlan, checked = true) =>
  plan.panes.filter((p) => p.checked === checked).map((p) => `${p.name}: ${p.look.id}`);
const rowsOf = (plan: SectionPlan, name: string, prop: string) =>
  (plan.panes.find((p) => p.name === name)!.props[prop] as Array<{ label: string }>).map((row) => row.label);

// Everything a made page has to keep, whatever it was made of.
function check(items: readonly LayoutItem[], house: House): string[] {
  const wrong = faults(items);
  for (const item of items) {
    if (isSectionHeader(item)) continue;
    const look = lookOfType(item.type)!;
    if (!sizesOf(look, item.props).some((s) => SIZE[s].w === item.w && SIZE[s].h === item.h))
      wrong.push(`${item.type} ${item.w}x${item.h}`);
    const { schema } = TILE_BY_TYPE[item.type];
    for (const prop of Object.keys(item.props)) if (!(prop in schema)) wrong.push(`${item.type} ${prop}`);
    for (const id of findEntityIds(item.props)) if (!house.things.has(id)) wrong.push(`${item.type} ${id}`);
  }
  return wrong;
}

// The devices of the large house, thrown into other rooms, some of them silent.
const pool = largeHouse();
const deviceIds = Object.keys(pool.registries.devices);
const byDevice = new Map(
  deviceIds.map((id) => [id, Object.values(pool.registries.entities).filter((e) => e.device_id === id)]),
);
function randomHouse(seed: number): House {
  const { below, one, some } = dice(seed);
  const rooms = Array.from({ length: 1 + below(3) }, (_, i) => `room_${i}`);
  const registries: Required<HassRegistries> = { floors: {}, areas: {}, devices: {}, entities: {} };
  for (const id of rooms)
    registries.areas[id] = { area_id: id, name: one(['Kitchen', 'Bedroom', 'Garage', 'Loft']) };
  const states: typeof pool.states = {};
  for (let n = 0; n < 1 + below(seed % 10 === 0 ? 60 : 12); n++) {
    const id = one(deviceIds);
    registries.devices[id] = { ...pool.registries.devices[id], area_id: one([...rooms, null]) };
    for (const entry of some(byDevice.get(id) ?? [], 0.8)) {
      registries.entities[entry.entity_id] = entry;
      const state = pool.states[entry.entity_id];
      states[entry.entity_id] = below(12) === 0 ? { ...state, state: 'unavailable' } : state;
    }
  }
  return buildHouse({ states, registries, isLive: () => true });
}

describe('a section of a room', () => {
  it('is closed and honest for any room', () => {
    for (let seed = 0; seed < 2500; seed++) {
      const house = randomHouse(seed);
      for (const area of house.areas) {
        const plan = buildSection(area, house);
        const items = layOutSection(plan, ids());
        expect(check(items, house), `seed ${seed}, ${area.id}`).toEqual([]);
        const checked = plan.panes.filter((p) => p.checked);
        expect(checked.length, `seed ${seed}`).toBeLessThanOrEqual(8);
        expect(new Set(plan.panes.map((p) => p.id)).size, `seed ${seed}`).toBe(plan.panes.length);
        // A room with something in it is not an empty section.
        const has = area.things.some((t) => t.reported && !t.category);
        if (has) expect(plan.panes.length, `seed ${seed}, ${area.id}`).toBeGreaterThan(0);
        expect(items.length > 0, `seed ${seed}`).toBe(checked.length > 0);
      }
    }
  }, 60_000);

  it('has what somebody looks at, alarms first', () => {
    expect(names(room(large, 'Entrance hall'))).toEqual([
      'Carbon monoxide: alarm',
      'Smoke: alarm',
      'Alarm: button',
      'Hall thermostat: thermostat',
      'Coat rack: slider',
      'Hall ceiling: color',
      'Front door lock: button',
      'Front door: status',
    ]);
  });

  it('makes one pane of many of a kind', () => {
    const living = room(large, 'Living room');
    expect(rowsOf(living, 'Lights', 'rows')).toHaveLength(7);
    expect(rowsOf(living, 'Doors and windows', 'entries')).toEqual([
      'Window left',
      'Window right',
      'Terrace door',
    ]);
    expect(rowsOf(room(large, 'Boiler room'), 'Circuits', 'metrics')).toHaveLength(4);
    expect(names(room(large, 'Network closet'))[0]).toBe('Servers: homelab');
    expect(names(room(large, 'Laundry room'))).toContain('Laundry: laundry');
    expect(names(room(large, 'Laundry room'))).not.toContain('Tumble dryer: appliance');
  });

  it('says a thing once', () => {
    // The thermostat says how warm it is, so the air is about the rest.
    expect(rowsOf(room(large, 'Study'), 'Air', 'metrics')).toEqual(['Humidity', 'CO2', 'PM2.5']);
    expect(rowsOf(room(large, 'Kitchen'), 'Climate', 'metrics')).toEqual(['Temperature', 'Humidity']);
    // What a radiator thinks of the window, and the doors of a car, are not in it.
    expect(names(room(large, 'Study'))).toContain('Window: status');
    expect(JSON.stringify(room(large, 'Driveway').panes)).not.toContain('front_driver_door');
  });

  it('does not say the name of the room again', () => {
    const kitchen = room(large, 'Kitchen');
    expect(kitchen.title).toBe('Kitchen');
    expect(kitchen.panes.filter((p) => /kitchen/i.test(p.name)).map((p) => p.name)).toEqual([]);
    // Only a name that was shortened is written down. The rest follows Home Assistant.
    const garage = room(large, 'Garage').panes;
    expect(garage.find((p) => p.name === 'Garage door')!.props).not.toHaveProperty('label');
    expect(garage.find((p) => p.name === 'Light')!.props.label).toBe('Light');
    expect(names(room(large, 'Study')).at(-1)).toBe('Music: player');
  });

  it('says whose security it is, and keeps the capitals of a name', () => {
    const nas = ['binary_sensor | Security status | off | safety'];
    const rack = smallHouse({ Rack: { NAS: nas }, Hall: { Lamp: ['light | | on'] } });
    expect(names(room(rack, 'Rack'))).toEqual(['NAS security: alarm']);
    // Together with another small room it has to say where it stands.
    const [together] = buildHome(rack).tabs.at(-1)!.sections;
    expect(names(together)).toEqual(['Rack NAS security: alarm', 'Hall lamp: toggle']);
    const many = smallHouse({
      Rack: { NAS: nas },
      Kitchen: {
        Leak: ['binary_sensor | | off | moisture'],
        Smoke: ['binary_sensor | | off | smoke'],
      },
    });
    const list = buildHome(many).tabs[0].sections[0];
    expect(rowsOf(list, 'Alarms', 'entries')).toContain('NAS security');
  });

  it('gives every lamp a pane where there is nothing but lamps', () => {
    const hallway = (count: number) => {
      const ids = Array.from({ length: count }, (_, i) => `light.lamp_${i}`);
      const house = buildHouse({
        states: Object.fromEntries(
          ids.map((id) => [
            id,
            { ...pool.states['person.anna'], entity_id: id, state: 'on', attributes: {} },
          ]),
        ),
        registries: {
          floors: {},
          areas: { hall: { area_id: 'hall', name: 'Hall' } },
          devices: {},
          entities: Object.fromEntries(ids.map((id) => [id, { entity_id: id, area_id: 'hall' }])),
        },
        isLive: () => true,
      });
      return names(room(house, 'Hall'));
    };
    expect(hallway(5)).toHaveLength(5);
    expect(hallway(5).every((name) => name.endsWith(': toggle'))).toBe(true);
    // More than somebody looks at are a list again.
    expect(hallway(9)).toEqual(['Lights: table']);
  });

  it('is nothing for a room with nothing in it', () => {
    expect(layOutSection(room(recorded, 'Attic'), ids())).toEqual([]);
  });

  it('leaves out what is not checked, and closes the rest again', () => {
    const plan = room(large, 'Living room');
    const fewer = { ...plan, panes: plan.panes.map((p, i) => ({ ...p, checked: i < 5 })) };
    const items = layOutSection(fewer, ids());
    expect(items).toHaveLength(6);
    expect(faults(items)).toEqual([]);
  });
});

describe('a dashboard from the house', () => {
  const tabsOf = (plan: HomePlan) => plan.tabs.map((t) => [t.name, t.sections.some((s) => s.checked)]);

  it('has a tab for everybody and one per floor', () => {
    expect(tabsOf(buildHome(large))).toEqual([
      ['Home', true],
      ['Ground floor', true],
      ['First floor', true],
      ['Attic floor', true],
      ['Cellar', true],
      ['Outside', true],
      ['Not in a room', false],
    ]);
    const only = large.areas.filter((a) => a.name === 'Kitchen');
    expect(tabsOf(buildHome(large, only)).map(([name]) => name)).toEqual([
      'Home',
      'Ground floor',
      'Not in a room',
    ]);
  });

  it('puts rooms with a single thing together, and says which room it is', () => {
    const lamp = (id: string, name: string, area_id: string) => ({
      states: { [`light.${id}`]: { state: 'on', attributes: { friendly_name: name } } },
      entry: { entity_id: `light.${id}`, area_id, platform: 'demo' },
    });
    const lamps = [
      lamp('one', 'Hallway light', 'hallway'),
      lamp('two', 'Ceiling', 'landing'),
      lamp('three', 'TV light', 'den'),
    ];
    const made = (count: number, floor: string | null) =>
      buildHome(
        buildHouse({
          states: Object.assign({}, ...lamps.slice(0, count).map((l) => l.states)) as typeof pool.states,
          registries: {
            floors: { up: { floor_id: 'up', name: 'Upstairs', level: 1 } },
            areas: Object.fromEntries(
              ['Hallway', 'Landing', 'Den'].map((name) => [
                name.toLowerCase(),
                { area_id: name.toLowerCase(), name, floor_id: floor },
              ]),
            ),
            devices: {},
            entities: Object.fromEntries(lamps.map(({ entry }) => [entry.entity_id, entry])),
          },
          isLive: () => true,
        }),
      ).tabs.at(-1)!.sections;
    expect(made(1, 'up').map((s) => [s.title, names(s)])).toEqual([['Hallway', ['Light: toggle']]]);
    expect(made(2, 'up').map((s) => s.title)).toEqual(['Hallway and Landing']);
    const [more, ...others] = made(3, null);
    expect(others).toEqual([]);
    expect([more.title, names(more)]).toEqual([
      'More rooms',
      ['Hallway light: toggle', 'Landing ceiling: toggle', 'Den TV light: toggle'],
    ]);
    // What Home Assistant calls it says the room already, so nothing is written down.
    expect(more.panes.map((p) => p.props.label)).toEqual([undefined, 'Landing ceiling', 'Den TV light']);
  });

  it('starts with what concerns everybody', () => {
    const [home] = buildHome(large).tabs;
    expect(home.sections.map((s) => s.title)).toEqual([
      'House status',
      'Today',
      'Energy',
      'Heating',
      'Systems',
    ]);
    expect(names(home.sections[0])).toEqual([
      'Alarms: status-list',
      'Alarm: button',
      'Doors and windows: status-list',
      'Locks: status-list',
      'Garage door: button',
      'Driveway gate: button',
      'Who is home: people',
      'Notifications: notifications',
    ]);
    // Every detector is in there, not only the first few.
    expect(rowsOf(home.sections[0], 'Alarms', 'entries')).toHaveLength(16);
  });

  it('offers what makes it warm as a section, from wherever it stands', () => {
    const heating = buildHome(large).tabs[0].sections.find((s) => s.title === 'Heating')!;
    expect(heating).toMatchObject({ checked: false, isExtra: true });
    const all = heating.panes.map((p) => p.name);
    expect(all.slice(0, 2)).toEqual(['Boiler', 'Furnace']);
    expect(all).toEqual(expect.arrayContaining(['Oil tank', 'Propane tank', 'Hall thermostat']));
    expect(all.filter((name) => /leak|smoke|circuit|pool|model|car/i.test(name))).toEqual([]);
    // Nothing to heat, no section.
    const cold = smallHouse({ Hall: { Lamp: ['light | | on'] } });
    expect(buildHome(cold).tabs[0].sections.map((s) => s.title)).not.toContain('Heating');
  });

  it('is closed on every tab, for any house', () => {
    for (const house of [large, recorded, sampleHouse()]) {
      const tabs = layOutHome(buildHome(house), ids());
      expect(tabs.length).toBeGreaterThan(3);
      for (const { items } of tabs) expect(check(items, house)).toEqual([]);
    }
    for (let seed = 0; seed < 300; seed++) {
      const house = randomHouse(seed);
      for (const { name, items } of layOutHome(buildHome(house), ids()))
        expect(check(items, house), `seed ${seed}, ${name}`).toEqual([]);
    }
  }, 60_000);

  it('works for a house where nobody has made any rooms', () => {
    const bare = buildHouse({
      ...pool,
      registries: { ...pool.registries, areas: {}, floors: {} },
      isLive: () => true,
    });
    const plan = buildHome(bare);
    expect(tabsOf(plan)).toEqual([
      ['Home', true],
      ['Devices', true],
    ]);
    expect(plan.tabs[1].sections.map((s) => s.title)).toContain('Lights');
    for (const { items } of layOutHome(plan, ids())) expect(check(items, bare)).toEqual([]);
  });

  it('takes what is in no room for the house when nearly everything is', () => {
    // What Home Assistant makes by itself: three rooms, and nothing in them.
    const areas = Object.fromEntries(
      ['Living Room', 'Kitchen', 'Bedroom'].map((name) => [name, { area_id: name, name }]),
    );
    const fresh = buildHouse({
      ...pool,
      registries: { ...pool.registries, areas, floors: {} },
      isLive: () => true,
    });
    const plan = buildHome(fresh);
    expect(tabsOf(plan)).toEqual([
      ['Home', true],
      ['Devices', true],
    ]);
    expect(plan.empty.map((area) => area.name)).toEqual(['Living Room', 'Kitchen', 'Bedroom']);
    expect(tabsOf(buildHome(large)).at(-1)).toEqual(['Not in a room', false]);
  });

  it('has a page also for an installation without a device', () => {
    const [home, ...others] = layOutHome(buildHome(EMPTY_HOUSE), ids());
    expect(others).toEqual([]);
    expect(home.items.map((i) => i.type)).toEqual(['HeaderTile', 'NotificationFeedTile']);
  });

  // Read the difference like somebody who lives there, then run it with -u to keep it.
  it.each([
    ['recorded', recorded],
    ['large', large],
    ['sample', sampleHouse()],
  ])('makes this of the %s house', async (name, house) => {
    await expect(reportHome(house)).toMatchFileSnapshot(`./fixtures/home-${name}.txt`);
  });
});

describe('a template in a real house', () => {
  const cases = SAMPLE_LAYOUTS.map((t) => [t.name, t.build] as const);

  it.each(cases)('%s is closed in an empty house, a small one and a large one', (_, build) => {
    for (const house of [EMPTY_HOUSE, recorded, large, sampleHouse()]) {
      const { items, found, total } = fitTemplate(build(), house);
      const panes = items.filter((i) => !isSectionHeader(i));
      expect(panes).toHaveLength(found);
      expect(total).toBe(build().filter((i) => !isSectionHeader(i)).length);
      // The sizes of the template are its own, so only the page is checked here.
      expect(faults(items)).toEqual([]);
      expect(panes.flatMap((p) => findEntityIds(p.props)).filter((id) => !house.things.has(id))).toEqual([]);
    }
  });

  it.each(cases)(
    '%s is closed in a house that has any part of the devices',
    (_, build) => {
      const items = build();
      for (let seed = 0; seed < 150; seed++) {
        const house = randomHouse(seed * 10);
        expect(faults(fitTemplate(items, house).items), `seed ${seed}`).toEqual([]);
      }
    },
    60_000,
  );

  const fitted = (house: House) => {
    const source = SAMPLE_LAYOUTS.find((t) => t.id === 'showcase')!.build();
    const { items } = fitTemplate(source, house);
    return (id: string) => {
      const was = source.find((i) => findEntityIds(i.props).includes(id))!;
      return items.find((i) => i.id === was.id)?.props;
    };
  };

  it('finds the device a pane is about', () => {
    const of = fitted(large);
    expect(of('sensor.fuel_oil_level')).toMatchObject({
      entityId: 'sensor.oil_tank_level',
      label: 'Oil tank',
    });
    expect(of('sensor.propane_level')).toMatchObject({ entityId: 'sensor.propane_tank_tank_level' });
    expect(of('sensor.boiler_pressure')).toMatchObject({ entityId: 'sensor.boiler_system_pressure' });
    expect(of('sensor.tesla_model3')).toMatchObject({ label: 'Model Y', lockEntityId: 'lock.model_y_lock' });
    expect(of('binary_sensor.sump_high_water')).toMatchObject({
      entityId: 'binary_sensor.sump_pump_high_water',
    });
    expect(of('person.user_1')!.personIds).toHaveLength(4);
    expect(JSON.stringify(of('binary_sensor.front_door'))).not.toContain('model_y');
  });

  it('uses each device once, and never a button cell for the battery of the house', () => {
    const { items } = fitTemplate(SAMPLE_LAYOUTS.find((t) => t.id === 'showcase')!.build(), recorded);
    const mains = items.map((i) => i.props.entityId).filter(Boolean);
    expect(new Set(mains).size).toBe(mains.length);
    expect(items.some((i) => i.type === 'DonutTile')).toBe(false);
  });

  it('leaves what somebody made on the same page alone', () => {
    const samples = SAMPLE_LAYOUTS.find((t) => t.id === 'smart-home')!.build();
    const mine = [
      { type: 'ValueTile', props: { entityId: 'sensor.study_climate_temperature', label: 'By my desk' } },
      { type: 'ButtonTile', props: { entityId: 'lock.front_door_lock', buttonText: 'Let me in' } },
      { type: 'SomethingOld', props: { what: 'nobody knows' } },
      { type: 'ToggleTile', props: { entityId: 'light.floor_lamp', label: 'The good lamp' } },
    ].map(({ type, props }, i): LayoutItem => ({ id: `mine ${i}`, type, x: i * 3, y: 2, w: 3, h: 5, props }));
    const add = (y: number, id: string) => ({
      id,
      type: 'HeaderTile',
      x: 0,
      y,
      w: 12,
      h: 2,
      props: { text: 'Mine' },
    });
    // One section of their own, one with two samples in it that find nothing.
    const gone = [0, 3].map((x): LayoutItem => ({
      id: `gone ${x}`,
      type: 'BeehiveTile',
      x,
      y: 7,
      w: 3,
      h: 4,
      props: { weightEntityId: 'sensor.beehive_weight' },
    }));
    const own = [add(0, 'own'), ...mine, ...gone];
    const items = [...own, ...samples.map((item) => ({ ...item, y: item.y + 11 }))];
    const { items: out, total } = fitTemplate(items, recorded, {
      isMine: (item) => item.id.startsWith('mine'),
    });
    for (const pane of mine) expect(out).toContainEqual(pane);
    expect(out.some((item) => item.id.startsWith('gone'))).toBe(false);
    expect(total).toBe(samples.filter((i) => !isSectionHeader(i)).length + gone.length);
    // Rows that got empty close.
    const next = Math.min(...out.filter((item) => item.y > 2).map((item) => item.y));
    expect(next).toBe(7);
  });

  it('does not use what somebody has a second time', () => {
    const samples = SAMPLE_LAYOUTS.find((t) => t.id === 'showcase')!.build();
    // A line in a list may be about it as well, a pane of its own may not.
    const about = (items: readonly LayoutItem[], id: string) =>
      items.filter((item) => item.props.entityId === id).map((item) => item.id);
    // Whatever the template would take by itself, somebody has a pane about it already.
    const { items: alone } = fitTemplate(samples, large);
    const taken = alone.flatMap((item) => (item.props.entityId ? [item.props.entityId as string] : []));
    expect(taken.length).toBeGreaterThan(12);
    const mine = taken.slice(0, 12).map((entityId, i): LayoutItem => ({
      id: `mine ${i}`,
      type: 'ValueTile',
      x: (i % 4) * 3,
      y: Math.floor(i / 4) * 4,
      w: 3,
      h: 4,
      props: { entityId },
    }));
    const items = [...mine, ...samples.map((item) => ({ ...item, y: item.y + 12 }))];
    const { items: filled } = fitTemplate(items, large, { isMine: (item) => item.id.startsWith('mine') });
    for (const [i, id] of taken.slice(0, 12).entries())
      expect([id, about(filled, id)]).toEqual([id, [`mine ${i}`]]);
  });

  it('gives the demo its template back', () => {
    const source = SAMPLE_LAYOUTS.find((t) => t.id === 'smart-home')!.build();
    const { items, found, total } = fitTemplate(source, sampleHouse());
    expect(found).toBe(total);
    expect(items.map(({ id, x, y, w, h }) => [id, x, y, w, h])).toEqual(
      expect.arrayContaining(source.map(({ id, x, y, w, h }) => [id, x, y, w, h])),
    );
    expect(items.filter((i) => i.props.entityId).map((i) => i.props.entityId)).toContain(
      'sensor.ups_battery',
    );
  });
});
