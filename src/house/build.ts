// The house from the registries and the states of Home Assistant. Pure.
//
// Notes to self:
// - A house of 2,500 entities has to be ready in less than 20 ms (house.test.ts), and it
//   is read again whenever somebody renames something. So one pass over the states, and
//   nothing that walks the whole list per area.
// - Old versions of Home Assistant leave fields out and new ones add kinds of things.
//   Whatever is missing is an empty list here, never an error.
import { parseNumber } from '../format/value';
import type { HassEntity, HassRegistries } from '../types';
import { deviceName, fullName, ownName, withoutArea } from './names';
import type { Area, Device, Floor, House, Kind, Thing } from './types';

// The insides of Home Assistant: they have a state, and nothing anybody would look at.
const INSIDES = new Set(
  (
    'ai_task assist_satellite conversation geo_location infrared notify persistent_notification ' +
    'radio_frequency stt tag tts wake_word zone'
  ).split(' '),
);

// Nobody has pressed these yet, and that is all "unknown" says about them.
const PRESSED = new Set(['button', 'input_button', 'scene']);

const NUMBERS = new Set(['sensor', 'number', 'input_number', 'counter', 'air_quality']);
const WORDS = new Set(['date', 'timestamp', 'enum', 'uptime']);

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;

// One collator: making one per comparison is what sorting 2,500 names spends its time on.
const { compare } = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const byName = (a: { name: string }, b: { name: string }): number => compare(a.name, b.name);

function isNumeric(domain: string, state: string, attributes: Record<string, unknown>): boolean {
  if (!NUMBERS.has(domain) || WORDS.has(String(attributes.device_class))) return false;
  // One that is offline still says what it measures in.
  return (
    attributes.unit_of_measurement != null || attributes.state_class != null || parseNumber(state) != null
  );
}

// What somebody drops a device for, before what belongs to it. Within a device the order
// is: what it does, what it measures, its settings, its diagnostics.
const DOES = new Set(
  (
    'light switch climate cover lock fan media_player vacuum lawn_mower valve water_heater humidifier ' +
    'camera alarm_control_panel siren'
  ).split(' '),
);
const placeOf = ({ category, domain }: Thing): number =>
  category === 'diagnostic' ? 3 : category === 'config' ? 2 : DOES.has(domain) ? 0 : 1;
const byPlace = (a: Thing, b: Thing): number => placeOf(a) - placeOf(b) || compare(a.short, b.short);

// The groups of what has neither a device nor a room, in the order of the list.
const KINDS: ReadonlyArray<readonly [id: string, name: string, domains: string]> = [
  ['person', 'People', 'person device_tracker'],
  ['scene', 'Scenes', 'scene'],
  ['script', 'Scripts', 'script'],
  ['automation', 'Automations', 'automation'],
  ['camera', 'Cameras', 'camera image'],
  ['media', 'Players', 'media_player remote'],
  ['agenda', 'Calendars and lists', 'calendar todo'],
  ['weather', 'Weather and sun', 'weather sun'],
  ['light', 'Lights and switches', 'light switch fan group'],
  ['access', 'Doors, locks and alarm', 'lock cover alarm_control_panel siren valve'],
  ['climate', 'Climate', 'climate water_heater humidifier'],
  ['sensor', 'Sensors', 'sensor binary_sensor air_quality event'],
  [
    'helper',
    'Helpers',
    'input_boolean input_number input_select input_text input_datetime input_button counter timer schedule ' +
      'number select text button date time datetime',
  ],
  ['update', 'Updates', 'update'],
];
const KIND_OF = new Map(KINDS.flatMap(([id, , domains]) => domains.split(' ').map((d) => [d, id] as const)));

interface Source {
  states: Readonly<Record<string, HassEntity>>;
  registries: HassRegistries;
  // Null without Home Assistant. With it, only what is live is in the house: a sample
  // makes a pane that says Demo.
  isLive: ((entityId: string) => boolean) | null;
}

export function buildHouse({ states, registries, isLive }: Source): House {
  const { entities = {} } = registries;
  const floors = readFloors(registries);
  const areas = readAreas(registries, floors);
  const areaById = new Map(areas.map((area) => [area.id, area]));
  const devices = readDevices(registries, areaById);

  const things = new Map<string, Thing>();
  const loose = new Map<string, Thing[]>();
  for (const id in states) {
    const { state, attributes } = states[id];
    const domain = id.slice(0, id.indexOf('.'));
    if (INSIDES.has(domain)) continue;
    const live = isLive?.(id) ?? false;
    if (isLive && !live) continue;
    const entry = entities[id];
    if (entry?.hidden) continue;

    const device = entry?.device_id ? devices.get(entry.device_id) : undefined;
    const ownArea = entry?.area_id ? areaById.get(entry.area_id) : undefined;
    // A service has no place of its own, so it is only in a room when somebody put it there.
    const area = ownArea ?? (device?.areaId ? areaById.get(device.areaId) : undefined);
    const name = fullName(id, { attributes });
    const own = entry && ownName(entry, device?.name);
    const alone = own ?? device?.name ?? name;
    const category = entry?.entity_category;
    const thing: Thing = {
      id,
      name,
      short: withoutArea(alone, area?.name),
      itself: device != null && own == null,
      domain,
      deviceClass: text(attributes.device_class),
      stateClass: text(attributes.state_class),
      unit: text(attributes.unit_of_measurement),
      numeric: isNumeric(domain, state, attributes),
      features: Number(attributes.supported_features) || 0,
      colorModes: Array.isArray(attributes.supported_color_modes)
        ? (attributes.supported_color_modes as string[])
        : undefined,
      category: category === 'config' || category === 'diagnostic' ? category : undefined,
      platform: entry?.platform,
      key: text(entry?.translation_key),
      deviceId: device?.id,
      areaId: area?.id,
      reported: state !== 'unavailable' && (state !== 'unknown' || PRESSED.has(domain)),
      live,
      seen: { state, attributes },
    };
    things.set(id, thing);
    device?.things.push(thing);
    area?.things.push(thing);
    if (!device && !area) {
      const kind = KIND_OF.get(domain) ?? 'other';
      const group = loose.get(kind);
      if (group) group.push(thing);
      else loose.set(kind, [thing]);
    }
  }

  // Nothing to show, nothing to drop.
  const filled = [...devices.values()].filter((device) => device.things.length > 0).sort(byName);
  for (const device of filled) {
    device.things.sort(byPlace);
    if (device.areaId) areaById.get(device.areaId)!.devices.push(device);
  }
  for (const area of areas) area.things.sort(byPlace);
  const kinds: Kind[] = [...KINDS.map(([id, name]) => [id, name] as const), ['other', 'Other'] as const]
    .filter(([id]) => loose.has(id))
    .map(([id, name]) => ({ id, name, things: loose.get(id)!.sort(byName) }));
  return { floors, areas, devices: filled, things, unplaced: filled.filter((d) => !d.areaId), kinds };
}

// From the ground up, then down: nobody lives in the cellar first. The tabs of a dashboard
// and the rooms of every list come in this order.
const heightOf = ({ level }: Floor): number => (level === null ? Infinity : level < 0 ? 1000 - level : level);

function readFloors({ floors = {} }: HassRegistries): Floor[] {
  return Object.values(floors)
    .map(({ floor_id, name, level }): Floor => ({ id: floor_id, name: name.trim(), level: level ?? null }))
    .sort((a, b) => heightOf(a) - heightOf(b) || byName(a, b));
}

function readAreas({ areas = {} }: HassRegistries, floors: readonly Floor[]): Area[] {
  const place = new Map(floors.map((floor, i) => [floor.id, i]));
  const at = (area: Area) => (area.floorId ? place.get(area.floorId)! : floors.length);
  return (
    Object.values(areas)
      .map((area): Area => ({
        id: area.area_id,
        name: area.name.trim(),
        floorId: area.floor_id && place.has(area.floor_id) ? area.floor_id : undefined,
        icon: text(area.icon),
        temperatureId: text(area.temperature_entity_id),
        humidityId: text(area.humidity_entity_id),
        devices: [],
        things: [],
      }))
      // Within a floor as they come: that is the order somebody dragged them into on the
      // areas page of Home Assistant (since 2025.11), and the living room is seldom the last.
      .sort((a, b) => at(a) - at(b))
  );
}

function readDevices(
  { devices = {} }: HassRegistries,
  areas: ReadonlyMap<string, Area>,
): Map<string, Device> {
  const out = new Map<string, Device>();
  for (const id in devices) {
    const device = devices[id];
    if (device.disabled_by) continue;
    const parent = device.parent_device_id ? devices[device.parent_device_id] : undefined;
    const areaId = device.area_id || parent?.area_id;
    out.set(id, {
      id,
      name: deviceName(device) ?? text(device.model) ?? 'Unnamed device',
      areaId: areaId && areas.has(areaId) ? areaId : undefined,
      parentId: parent?.id,
      service: device.entry_type === 'service',
      maker: text(device.manufacturer),
      model: text(device.model),
      things: [],
    });
  }
  return out;
}

export const EMPTY_HOUSE: House = {
  floors: [],
  areas: [],
  devices: [],
  things: new Map(),
  unplaced: [],
  kinds: [],
};
