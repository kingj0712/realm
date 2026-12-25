import { describe, expect, it } from 'vitest';
import { bigHouse, demoHouse, sampleHouse, smallHouse } from '../../house/fixtures';
import type { Thing } from '../../house';
import { findEntityIds } from '../entityRemap';
import { SAMPLE_LAYOUTS } from '../sampleLayouts';
import type { LayoutItem } from '../types';
import { isStillSamples, leftOut, templatesFor } from './fitted';
import { straysIn, withReplaced } from './replace';

const large = bigHouse();
const showcase = SAMPLE_LAYOUTS.find((t) => t.id === 'showcase')!.build();
const item = (type: string, props: LayoutItem['props'], id = type): LayoutItem => ({
  id,
  type,
  x: 0,
  y: 0,
  w: 3,
  h: 4,
  props,
});
const bestOf = (items: LayoutItem[], id: string) =>
  straysIn(items, large).things.find((s) => s.id === id)?.best?.id;
const all = (items: LayoutItem[], house = large): ReadonlyMap<string, Thing> =>
  new Map(straysIn(items, house).things.flatMap((s) => (s.best ? [[s.id, s.best] as const] : [])));

describe('what a tab has that this house does not', () => {
  it('is nothing in the house it was made for', () => {
    expect(straysIn(showcase, sampleHouse())).toEqual({ things: [], panes: [] });
  });

  it('has one row for a pane, not one for every entity of its device', () => {
    const car = showcase.filter((i) => i.type === 'VehicleTile');
    expect(findEntityIds(car[0].props).length).toBeGreaterThan(3);
    const [row, ...others] = straysIn(car, large).things;
    expect(others).toEqual([]);
    expect(row.best?.id).toMatch(/model_y/);
  });

  it('has a row for each line of a list, and one for a device that is in two panes', () => {
    const doors = showcase.find((i) => i.type === 'StatusListTile')!;
    expect(straysIn([doors], large).things).toHaveLength(findEntityIds(doors.props).length);
    const twice = [
      item('ValueTile', { entityId: 'sensor.attic', label: 'Up there' }, 'a'),
      item('GaugeTile', { entityId: 'sensor.attic' }, 'b'),
    ];
    expect(straysIn(twice, large).things).toMatchObject([{ id: 'sensor.attic', name: 'Up there' }]);
    expect(straysIn(twice, large).things[0].panes).toHaveLength(2);
  });

  it('has a pane that finds everything by itself in one row', () => {
    const { things, panes } = straysIn(showcase, large);
    const servers = showcase.find((i) => i.type === 'HomelabTile')!;
    expect(panes.find((p) => p.id === servers.id)?.props?.hosts).toHaveLength(6);
    expect(things.some((s) => s.panes.includes('Homelab'))).toBe(false);
    // And says so where there is nothing for it.
    expect(straysIn(showcase, demoHouse()).panes.find((p) => p.id === servers.id)?.props).toBeNull();
    // From another house nobody knows what it was made of, so there it is by its parts.
    const theirs = item('EnergyFlowTile', { solarEntityId: 'sensor.their_roof_power' });
    expect(straysIn([theirs], large)).toMatchObject({
      things: [{ id: 'sensor.their_roof_power' }],
      panes: [],
    });
  });

  it('finds what a sample was about', () => {
    expect(bestOf(showcase, 'sensor.fuel_oil_level')).toBe('sensor.oil_tank_level');
    expect(bestOf(showcase, 'sensor.propane_level')).toBe('sensor.propane_tank_tank_level');
    expect(bestOf(showcase, 'binary_sensor.sump_high_water')).toBe('binary_sensor.sump_pump_high_water');
  });

  it('goes by the words of the id for a dashboard from another house', () => {
    const theirs = [
      item('ToggleTile', { entityId: 'light.kitchen_counter_strip' }, 'a'),
      item('ValueTile', { entityId: 'sensor.wine_cellar_humidity' }, 'b'),
      item('StatusTile', { entityId: 'binary_sensor.zzz_window' }, 'c'),
    ];
    const strays = straysIn(theirs, large).things;
    expect(strays.map((s) => s.name)).toEqual([
      'Kitchen counter strip',
      'Wine cellar humidity',
      'Zzz window',
    ]);
    expect(strays[0].best?.id).toMatch(/^light\.kitchen.*counter/);
    expect(strays[1].best).toMatchObject({ deviceClass: 'humidity', areaId: 'wine_cellar' });
    // Any of twenty windows would be a guess. They are offered.
    expect(strays[2].best).toBeUndefined();
    expect(strays[2].offers.length).toBeGreaterThan(3);
    expect(strays[2].offers.every((thing) => thing.deviceClass === 'window')).toBe(true);
  });

  it('suggests each device once', () => {
    for (const { build } of SAMPLE_LAYOUTS) {
      for (const house of [large, demoHouse()]) {
        const things = [...all(build(), house).values()].map((thing) => thing.id);
        expect(new Set(things).size).toBe(things.length);
      }
    }
  });
});

it('looks for a part of a pane on the device of that pane, and nowhere else', () => {
  const robot = (has: readonly string[]) =>
    smallHouse({
      Den: {
        Robot: ['vacuum | | docked', ...has],
        Remote: ['sensor | Battery | 80 | battery % m', 'event | Action | unknown'],
      },
    });
  const pane = item('VacuumTile', { entityId: 'vacuum.robot', batteryEntityId: 'sensor.robot_old_battery' });
  // There is one battery in the house, and it is that of the remote.
  const [lost] = straysIn([pane], robot([])).things;
  expect(lost).toMatchObject({ id: 'sensor.robot_old_battery', offers: [] });
  expect(lost.best).toBeUndefined();
  const remote = robot([]).things.get('sensor.remote_battery')!;
  expect(lost.fits(remote)).toBe(false);
  const [found] = straysIn([pane], robot(['sensor | Charge | 60 | battery % m'])).things;
  expect(found.best?.id).toBe('sensor.robot_charge');
});

describe('replacing them', () => {
  it('leaves nothing behind of what was replaced, and touches nothing else', () => {
    const chosen = all(showcase);
    const changed = withReplaced(showcase, chosen, large);
    for (const [id, props] of Object.entries(changed)) {
      const before = showcase.find((i) => i.id === id)!;
      expect(findEntityIds(props).filter((one) => chosen.has(one) && !large.things.has(one))).toEqual([]);
      expect(before.props).not.toBe(props);
    }
    const untouched = showcase.filter((i) => !(i.id in changed));
    expect(untouched.flatMap((i) => findEntityIds(i.props)).filter((id) => chosen.has(id))).toEqual([]);
  });

  it('takes the parts of the new device, and not the name of the old one', () => {
    const car = item('VehicleTile', {
      entityId: 'sensor.tesla_model3',
      lockEntityId: 'lock.model_3',
      label: 'Our car',
      showDrawing: true,
    });
    const [stray] = straysIn([car], large).things;
    const props = withReplaced([car], new Map([[stray.id, stray.best!]]), large).VehicleTile;
    expect(props).toMatchObject({ lockEntityId: 'lock.model_y_lock', showDrawing: true });
    expect(props.label).not.toBe('Our car');
  });

  it('changes the lines of a list that were chosen, and no other', () => {
    const doors = item('StatusListTile', {
      label: 'Doors',
      entries: [
        { entityId: 'binary_sensor.old_door', label: 'Old door' },
        { entityId: 'binary_sensor.terrace_door_contact', label: 'My own words' },
      ],
    });
    const kitchen = [...large.things.values()].find((t) => t.deviceClass === 'door' && /kitchen/.test(t.id))!;
    const props = withReplaced([doors], new Map([['binary_sensor.old_door', kitchen]]), large).StatusListTile;
    const [first, second] = props.entries as Array<{ entityId: string; label: string }>;
    expect(first.entityId).toBe(kitchen.id);
    expect(first.label).toMatch(/kitchen/i);
    expect(second).toEqual({ entityId: 'binary_sensor.terrace_door_contact', label: 'My own words' });
    expect(props.label).toBe('Doors');
  });
});

describe('the templates in this house', () => {
  it('are the samples as long as no Home Assistant is connected', () => {
    for (const template of templatesFor(sampleHouse())) {
      expect(template.found).toBeNull();
      expect(template.left).toEqual([]);
    }
  });

  it('say how many panes found a device, and which did not', () => {
    for (const { found, left, items } of templatesFor(large)) {
      expect(items.filter((i) => i.type !== 'HeaderTile')).toHaveLength(found!.panes);
      expect(left.length > 0).toBe(found!.panes < found!.of);
    }
    const homestead = templatesFor(demoHouse()).find((t) => t.id === 'homestead')!;
    expect(homestead.left).toEqual(expect.arrayContaining(['Fuel Oil', 'Boiler']));
    expect(leftOut(showcase, showcase)).toEqual([]);
  });

  it('knows a page that is still the demo from a dashboard with a leftover in it', () => {
    const isSample = (id: string) => sampleHouse().things.has(id);
    expect(isStillSamples(showcase, isSample)).toBe(true);
    expect(isStillSamples(showcase, () => false)).toBe(false);
    expect(isStillSamples([], isSample)).toBe(false);
    const own = Array.from({ length: 6 }, (_, i) =>
      item('ValueTile', { entityId: `sensor.mine_${i}` }, `m${i}`),
    );
    expect(isStillSamples([...own, ...showcase.slice(1, 5)], isSample)).toBe(false);
  });
});
