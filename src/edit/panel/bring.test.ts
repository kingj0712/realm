import { describe, expect, it } from 'vitest';
import { sampleHouse, type Thing } from '../../house';
import { bigHouse, demoHouse } from '../../house/fixtures';
import { activeTabOf, getDashboardStore } from '../../state';
import { bringOf, fromOf, leadOf, namedFor, putAt, takenBy } from './bring';
import { firstLook, lookOfType } from '../looks';
import { sectionLeft } from './sectionLeft';

const house = sampleHouse();
const thing = (id: string): Thing => house.things.get(id)!;
const device = (name: string) => house.devices.find((one) => one.name === name)!;
const area = (name: string) => house.areas.find((one) => one.name === name)!;

describe('what something becomes', () => {
  it('says so in a few words', () => {
    expect(bringOf(device('Sump pump'), house)).toMatchObject({
      kind: 'pane',
      label: 'Sump pump, Alarm',
      w: 3,
      h: 4,
    });
    expect(bringOf(device('Boiler'), house)?.label).toBe('Boiler, Readings, 4 sensors');
    // With a lock and a climate in it, sensors is not the word.
    expect(bringOf(device('Model 3'), house)?.label).toMatch(/^Model 3, Vehicle, \d entities$/);
    expect(bringOf(thing('sensor.sump_pit_level'), house)?.label).toBe('Sump Pit Level, Number');
    expect(bringOf(area('Kitchen'), house)).toMatchObject({
      kind: 'section',
      label: 'Kitchen, 8 panes',
      w: 12,
    });
  });

  it('there is something for every row of the tree', () => {
    for (const one of [house, demoHouse(), bigHouse()]) {
      for (const subject of [...one.things.values(), ...one.devices]) {
        expect(bringOf(subject, one), subject.name).not.toBeNull();
      }
      for (const room of one.areas) {
        const shows = room.things.some((t) => t.reported && !t.category);
        if (shows) expect(bringOf(room, one), room.name).not.toBeNull();
      }
    }
  });

  it('shows of a device what its pane would be about', () => {
    expect(leadOf(device('Sump pump'), house)?.id).toBe('binary_sensor.sump_high_water');
  });
});

describe('dropped on a pane', () => {
  const number = { type: 'ValueTile', props: { entityId: 'sensor.outdoor_temperature', label: 'Outside' } };
  it('goes in when the pane can show it', () => {
    expect(takenBy(number, thing('sensor.sump_pit_level'), house)).toMatchObject({
      entityId: 'sensor.sump_pit_level',
    });
    expect(takenBy(number, thing('switch.porch_light'), house)).toBeNull();
    expect(takenBy(number, area('Kitchen'), house)).toBeNull();
  });
  it('and of a device what suits the pane, not what the device is known for', () => {
    expect(takenBy(number, device('Sump pump'), house)).toMatchObject({ entityId: 'sensor.sump_pit_level' });
    const alarm = { type: 'AlarmTile', props: { entityId: 'binary_sensor.smoke_basement' } };
    expect(takenBy(alarm, device('Sump pump'), house)).toMatchObject({
      entityId: 'binary_sensor.sump_high_water',
    });
  });
});

it('Use here is a step of its own, right after another one', () => {
  const store = getDashboardStore();
  const { actions } = store.getState();
  const id = actions.addTile({
    type: 'ValueTile',
    w: 3,
    h: 4,
    props: { entityId: 'sensor.outdoor_temperature' },
  });
  const props = () => activeTabOf(store.getState().history.present).items.find((it) => it.id === id)!.props;
  // Somebody types a name, and a moment later drops something on the pane.
  actions.updateTile(id, (it) => ({ ...it, props: { ...it.props, label: 'Mine' } }));
  const pit = thing('sensor.sump_pit_level');
  putAt(bringOf(pit, house)!, pit, { kind: 'pane', id }, house);
  expect(props().entityId).toBe(pit.id);
  actions.undo();
  expect(props()).toEqual({ entityId: 'sensor.outdoor_temperature', label: 'Mine' });
});

it('leaves the room out of a name in the section of that room only', () => {
  const offer = firstLook(thing('sensor.basement_humidity'), house)!;
  expect(namedFor(offer, 'BASEMENT ', house).props.label).toBe('Humidity');
  expect(namedFor(offer, 'Kitchen', house)).toBe(offer);
  expect(namedFor(offer, '', house)).toBe(offer);
});

it('says where a thing is from, seen from another one', () => {
  const main = thing('sensor.boiler_pressure');
  expect(fromOf(thing('sensor.boiler_supply_temp'), main, house)).toBe('Same device');
  expect(fromOf(thing('sensor.basement_humidity'), main, house)).toBe('Same room');
  expect(fromOf(thing('light.kitchen_main'), main, house)).toBe('Kitchen');
  expect(fromOf(thing('scene.movie_night'), main, house)).toBe('Not in a room');
});

it('knows what a room has that its section does not show', () => {
  const header = { props: { text: 'kitchen' } };
  const all = sectionLeft(header, [header], house);
  expect(all.length).toBeGreaterThan(8);
  const [first] = all;
  const pane = { props: first.offer.props };
  const left = sectionLeft(header, [header, pane], house);
  expect(left.map((one) => one.name)).toEqual(all.slice(1).map((one) => one.name));
  for (const { offer } of all) expect(lookOfType(offer.look.type)).toBe(offer.look);
  // A section with a title of its own is about no room.
  expect(sectionLeft({ props: { text: 'Upstairs lights' } }, [], house)).toEqual([]);
});
