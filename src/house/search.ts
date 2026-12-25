// Finding a thing by typing: by its name, its room, its device, its id, or by what it is.
// "bed light" finds the light in the bedroom. Pure.
import type { Area, Device, House, Thing } from './types';

export interface Found {
  areas: Area[];
  devices: Device[];
  // The best ones first.
  things: Thing[];
}

// Letters without their accents, so that "kuche" finds "Küche".
const plain = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

// What somebody types for a kind of thing that has another name in Home Assistant.
const ALSO: Record<string, string> = {
  binary_sensor: 'sensor',
  media_player: 'speaker tv music player',
  climate: 'thermostat heating',
  cover: 'blind curtain shutter garage',
  lawn_mower: 'mower robot',
  vacuum: 'robot cleaner',
  person: 'people',
  alarm_control_panel: 'alarm',
  todo: 'list',
};

// What belongs to the heating without saying so: somebody who types it means the boiler
// as well, and not only the thermostats.
const HEATS = /\b(boiler|furnace|radiators?|heat ?pump|water heater|burner|baseboard|underfloor|hydronic)\b/i;

// Where a word was found, best first. A name that begins with it, then a word of the name,
// then the room and the device, then anywhere in the id.
interface Entry<T> {
  item: T;
  name: string;
  around: string;
  id: string;
}
interface Index {
  things: Entry<Thing>[];
  devices: Entry<Device>[];
  areas: Entry<Area>[];
}

// Made on the first key and kept as long as the house is.
const indexes = new WeakMap<House, Index>();

function indexOf(house: House): Index {
  const known = indexes.get(house);
  if (known) return known;
  const areaNames = new Map(house.areas.map((area) => [area.id, area.name]));
  const floorNames = new Map(house.floors.map((floor) => [floor.id, floor.name]));
  const deviceNames = new Map(house.devices.map((device) => [device.id, device.name]));
  const heats = (thing: Thing): boolean =>
    thing.domain === 'climate' ||
    thing.domain === 'water_heater' ||
    HEATS.test(`${thing.name} ${(thing.deviceId && deviceNames.get(thing.deviceId)) || ''}`);
  const placeOf = (areaId: string | undefined): string => (areaId && areaNames.get(areaId)) || '';
  const index: Index = {
    things: [...house.things.values()].map((item) => ({
      item,
      name: plain(item.name),
      around: plain(
        [
          placeOf(item.areaId),
          item.deviceId ? deviceNames.get(item.deviceId) : '',
          item.domain.replace(/_/g, ' '),
          item.deviceClass?.replace(/_/g, ' '),
          ALSO[item.domain],
          heats(item) ? 'heating' : '',
        ].join(' '),
      ),
      id: item.id,
    })),
    devices: house.devices.map((item) => ({
      item,
      name: plain(item.name),
      around: plain(
        [placeOf(item.areaId), item.maker, item.model, item.things.some(heats) ? 'heating' : ''].join(' '),
      ),
      id: '',
    })),
    areas: house.areas.map((item) => ({
      item,
      name: plain(item.name),
      around: plain((item.floorId && floorNames.get(item.floorId)) || ''),
      id: '',
    })),
  };
  indexes.set(house, index);
  return index;
}

// Does a word of the text begin with it? Faster than a regex per entry and key.
function atWord(text: string, word: string): boolean {
  for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + 1)) {
    if (at === 0 || !/[a-z0-9]/.test(text[at - 1])) return true;
  }
  return false;
}

// 0 when one of the words is nowhere.
function score(entry: Entry<unknown>, words: readonly string[]): number {
  let sum = 0;
  for (const word of words) {
    const { name, around, id } = entry;
    if (name.startsWith(word)) sum += 8;
    else if (atWord(name, word)) sum += 6;
    else if (atWord(around, word)) sum += 4;
    // A piece out of the middle of a word is a guess, and for one letter it is noise.
    else if (word.length > 1 && (name.includes(word) || id.includes(word))) sum += 1;
    else return 0;
  }
  return sum;
}

const best = <T>(entries: readonly Entry<T>[], words: readonly string[], extra: (item: T) => number): T[] =>
  entries
    .flatMap((entry) => {
      const points = score(entry, words);
      return points > 0
        ? [{ item: entry.item, points: points + extra(entry.item), length: entry.name.length }]
        : [];
    })
    // Of two that fit as well, the shorter name says it more exactly.
    .sort((a, b) => b.points - a.points || a.length - b.length)
    .map(({ item }) => item);

// Settings and diagnostics come after the rest of the same score, not after everything:
// somebody who types "battery" wants batteries. What never says anything comes last.
const rank = (thing: Thing): number => (thing.category ? -0.5 : 0) - (thing.reported ? 0 : 1000);

export function searchHouse(house: House, query: string): Found {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return { areas: [], devices: [], things: [] };
  const index = indexOf(house);
  return {
    // By their own name only: "ground" would list every room of the ground floor.
    areas: best(
      index.areas.map((entry) => ({ ...entry, around: '' })),
      words,
      () => 0,
    ),
    devices: best(index.devices, words, () => 0),
    things: best(index.things, words, rank),
  };
}
