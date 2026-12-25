import { describe, expect, it } from 'vitest';
import { sampleHouse, type House } from '../../house';
import { smallHouse } from '../../house/fixtures';
import { firstLook, specOf, LOOKS } from '../looks';
import { classOf } from '../canvas/sizes';
import { holdOn, keptOf, lookChoices } from './lookChoices';
import { isOne, shelves, stockOf } from './stock';
import { pictureWidth } from './usePictures';

const house = sampleHouse();
const paneOf = (name: string) =>
  specOf(
    firstLook(
      house.devices.find((d) => d.name === name)!,
      house,
    )!,
  );
const names = (item: Parameters<typeof lookChoices>[0]) =>
  lookChoices(item, house).map(({ look, about }) => (about ? `${look.name} of ${about.short}` : look.name));

describe('other looks for a pane', () => {
  it('has its own among them, once, and marks it', () => {
    const choices = lookChoices(paneOf('Oil tank'), house);
    expect(choices.filter(({ to }) => to === null).map(({ look }) => look.name)).toEqual(['Tank']);
    expect(new Set(choices.map(({ look }) => look.id)).size).toBe(choices.length);
    expect(names(paneOf('Oil tank'))).toEqual(expect.arrayContaining(['Number', 'Ring', 'Bar', 'Dial']));
  });

  it('offers what else stands on the device, under its name', () => {
    expect(names(paneOf('Sump pump'))).toEqual(
      expect.arrayContaining(['Alarm', 'Status', 'Dial of Pit level', 'Number of Pit level']),
    );
    // A list has everything in it already.
    expect(names(paneOf('Boiler')).every((name) => !name.includes(' of '))).toBe(true);
  });

  it('is about the water of a pump, and not about its spare battery', () => {
    const pump = (has: readonly string[]) =>
      smallHouse({ Basement: { 'Sump pump': ['binary_sensor | High water | off | moisture', ...has] } });
    const about = (home: House) =>
      lookChoices(specOf(firstLook(home.devices[0], home)!), home).flatMap((c) => c.about?.short ?? []);
    const battery = 'sensor | Backup battery | 100 | battery % m';
    const both = about(pump([battery, 'sensor | Pit level | 8 | distance in m']));
    expect(new Set(both)).toEqual(new Set(['Pit level']));
    expect(both.length).toBeGreaterThan(2);
    expect(new Set(about(pump([battery])))).toEqual(new Set(['Backup battery']));
  });

  it('gives every one as a pane that can be put on the page', () => {
    for (const device of house.devices) {
      const item = specOf(firstLook(device, house)!);
      for (const { look, to } of lookChoices(item, house)) {
        if (!to) continue;
        expect(to.type).toBe(look.type);
        expect(classOf(to), `${device.name} as ${look.name}`).not.toBeNull();
      }
    }
  });

  it('holds on to what was left behind for one pane at a time', () => {
    const kept = { parts: {}, was: {}, fresh: [] };
    holdOn('a', kept);
    expect(keptOf('a')).toBe(kept);
    holdOn('b', { ...kept });
    expect(keptOf('a')).toBeUndefined();
  });
});

describe('the gallery', () => {
  it('has every look on one shelf', () => {
    const all = shelves('').flatMap((shelf) => shelf.looks);
    expect(all).toHaveLength(LOOKS.length);
    expect(new Set(all).size).toBe(LOOKS.length);
  });

  it('finds a look by its name, its old name, and by what it is for', () => {
    const found = (query: string) => shelves(query).flatMap((shelf) => shelf.looks.map((look) => look.name));
    expect(found('dial')).toContain('Dial');
    expect(found('gauge')).toEqual(['Dial']);
    expect(found('battery')).toContain('Ring');
    expect(found('zeppelin')).toEqual([]);
  });

  it('has something to show for each', () => {
    const none = LOOKS.filter((look) => {
      const { ready, offers } = stockOf(look, house);
      const fits = isOne(look) && [...house.things.values()].some((thing) => look.main!(thing, house) > 0);
      return !ready && offers.length === 0 && !fits;
    });
    // The sample house has one of everything, but no meters for its circuits.
    expect(none.map((look) => look.name)).toEqual(['Where power goes']);
  });
});

it('fits pictures into the room there is', () => {
  // The panel on a desk, a phone, a tablet that stands.
  expect(pictureWidth(407, 8, 4, 95)).toBe(95);
  expect(pictureWidth(407, 12, 2, 190)).toBe(197);
  expect(pictureWidth(358, 12, 2, 190)).toBe(173);
  expect(pictureWidth(736, 12, 2, 190)).toBe(237);
});
