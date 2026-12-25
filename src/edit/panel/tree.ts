// The house as rows, one under the other: what the Add panel and every list to choose
// from show. Pure. What a thing says right now is not in here, a row asks for that itself.
//
// Notes to self:
// - A device with one thing on it is one row. So is one whose other things are settings
//   and diagnostics, until somebody opens it.
// - A row that is open is known by its key, and keys are made of ids, so what is open
//   stays open when Home Assistant adds something.
// - The order inside a room is by name, devices and loose things together: nobody knows
//   that the scene is not a device.
import { searchHouse, type Area, type Device, type House, type Thing } from '../../house';

// What is asked for: everything, what is on no page yet, what only says something, what
// can be operated.
export type Show = 'all' | 'new' | 'sensors' | 'controls';

interface Base {
  key: string;
  // 1 for a room, 2 for a device in it, 3 for a thing on that.
  level: number;
}
export type Row =
  | (Base & { kind: 'head'; text: string })
  // A title for the page, which is not in the house and is looked for here all the same.
  | (Base & { kind: 'new'; name: string })
  // `has`: its devices and what is there without one, each with its things.
  | (Base & {
      kind: 'area';
      area: Area;
      isOpen: boolean;
      count: number;
      has: ReadonlyArray<readonly Thing[]>;
      where?: string;
    })
  // Things without a room, by kind. Nothing to put on a page as a whole.
  | (Base & { kind: 'group'; name: string; isOpen: boolean; count: number })
  // isOpen null: there is nothing in it to open.
  | (Base & { kind: 'device'; device: Device; isOpen: boolean | null; where?: string })
  | (Base & { kind: 'thing'; thing: Thing; name: string; where?: string })
  | (Base & { kind: 'more'; count: number; isOpen: boolean })
  | (Base & { kind: 'empty'; text: string });

const OPERATED = new Set(
  (
    'light switch fan cover lock climate valve siren humidifier water_heater media_player remote vacuum ' +
    'lawn_mower alarm_control_panel scene script automation button input_button input_boolean input_number ' +
    'input_select input_text input_datetime number select text date time datetime timer counter todo'
  ).split(' '),
);
export const isOperated = (thing: Thing): boolean => OPERATED.has(thing.domain);

// Null for everything, so that nobody asks 2,500 times.
export function keepFor(show: Show, used: ReadonlySet<string>): ((thing: Thing) => boolean) | null {
  switch (show) {
    case 'all':
      return null;
    case 'new':
      return (thing) => !used.has(thing.id) && !thing.category;
    case 'sensors':
      return (thing) => !isOperated(thing);
    case 'controls':
      return isOperated;
  }
}

type Keep = ((thing: Thing) => boolean) | null;
const left = (things: readonly Thing[], keep: Keep): readonly Thing[] =>
  keep ? things.filter(keep) : things;

const NO_ROOM = 'Not in a room';
const byName = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name);

function deviceRows(
  device: Device,
  level: number,
  under: string,
  open: ReadonlySet<string>,
  keep: Keep,
): Row[] {
  const things = left(device.things, keep);
  if (things.length === 0) return [];
  const key = `${under}/${device.id}`;
  // Of the pump only the level is not on a page yet. Then the row is the level: the device
  // would say how the alarm is, and add that a second time.
  if (things.length === 1 && device.things.length > 1) {
    const [thing] = things;
    return [{ kind: 'thing', key, level, thing, name: thing.name }];
  }
  const isOpen = open.has(key);
  const rows: Row[] = [{ kind: 'device', key, level, device, isOpen: things.length > 1 ? isOpen : null }];
  if (!isOpen || things.length < 2) return rows;
  const plain = things.filter((thing) => !thing.category);
  // A printer has nothing else.
  const shown = plain.length > 0 ? plain : things;
  const rest = plain.length > 0 ? things.filter((thing) => thing.category) : [];
  const asRow = (thing: Thing): Row => ({
    kind: 'thing',
    key: `${key}/${thing.id}`,
    level: level + 1,
    thing,
    name: thing.short,
  });
  rows.push(...shown.map(asRow));
  if (rest.length > 0) {
    const more = `${key}/more`;
    const isMoreOpen = open.has(more);
    rows.push({ kind: 'more', key: more, level: level + 1, count: rest.length, isOpen: isMoreOpen });
    if (isMoreOpen) rows.push(...rest.map(asRow));
  }
  return rows;
}

// What stands in a room: its devices, and what somebody put there without one.
function areaRows(area: Area, open: ReadonlySet<string>, keep: Keep) {
  const own = new Set(area.devices.flatMap((device) => device.things.map((thing) => thing.id)));
  const entries = [
    ...area.devices.map((device) => ({ name: device.name, device })),
    ...area.things.filter((thing) => !own.has(thing.id)).map((thing) => ({ name: thing.short, thing })),
  ].sort(byName);
  const blocks = entries.flatMap((entry): Array<{ rows: Row[]; things: readonly Thing[] }> => {
    if ('device' in entry) {
      const rows = deviceRows(entry.device, 2, area.id, open, keep);
      return rows.length > 0 ? [{ rows, things: entry.device.things }] : [];
    }
    const { thing, name } = entry;
    if (keep && !keep(thing)) return [];
    return [
      { rows: [{ kind: 'thing', key: `${area.id}/${thing.id}`, level: 2, thing, name }], things: [thing] },
    ];
  });
  return {
    rows: blocks.flatMap((block) => block.rows),
    count: blocks.length,
    has: blocks.map((block) => block.things),
  };
}

interface Group {
  id: string;
  name: string;
  rows: (open: ReadonlySet<string>, keep: Keep) => Row[];
}

// Devices without a room, services, scenes, helpers.
function groupsOf(house: House): Group[] {
  const of = (id: string, name: string, devices: readonly Device[]): Group[] =>
    devices.length === 0
      ? []
      : [
          {
            id,
            name,
            rows: (open, keep) => devices.flatMap((device) => deviceRows(device, 2, id, open, keep)),
          },
        ];
  return [
    ...of(
      'devices',
      'Devices',
      house.unplaced.filter((device) => !device.service),
    ),
    ...house.kinds.map(({ id, name, things }): Group => ({
      id: `kind ${id}`,
      name,
      rows: (_, keep) =>
        left(things, keep).map((thing) => ({
          kind: 'thing',
          key: `kind ${id}/${thing.id}`,
          level: 2,
          thing,
          name: thing.name,
        })),
    })),
    ...of(
      'services',
      'Services',
      house.unplaced.filter((device) => device.service),
    ),
  ];
}

// Over everything else, and when somebody looks for one.
export const NEW_SECTION: Row = { kind: 'new', key: 'new section', level: 1, name: 'New section' };
export const isAboutSections = (query: string): boolean =>
  query.trim().length > 2 && ' new section header title heading'.includes(` ${query.trim().toLowerCase()}`);

// What is open before anybody opened anything: the only room, or the devices of a house
// that has none.
export function openAtFirst(house: House): Set<string> {
  if (house.areas.length === 1) return new Set([house.areas[0].id]);
  return new Set(
    house.areas.length === 0
      ? groupsOf(house)
          .slice(0, 1)
          .map((group) => group.id)
      : [],
  );
}

export function treeRows(house: House, open: ReadonlySet<string>, keep: Keep = null): Row[] {
  const rows: Row[] = [];
  const floorNames = new Map(house.floors.map((floor) => [floor.id, floor.name]));
  let floor: string | null = null;
  for (const area of house.areas) {
    const isOpen = open.has(area.id);
    const { rows: inside, count, has } = areaRows(area, open, keep);
    if (count === 0) continue;
    const name = (area.floorId && floorNames.get(area.floorId)) || (house.floors.length ? 'No floor' : '');
    if (name && name !== floor) rows.push({ kind: 'head', key: `floor ${name}`, level: 1, text: name });
    floor = name;
    rows.push({ kind: 'area', key: area.id, level: 1, area, isOpen, count, has });
    if (isOpen) rows.push(...inside);
  }
  const groups = groupsOf(house).flatMap((group) => {
    const inside = group.rows(open, keep);
    const count = inside.filter((row) => row.level === 2).length;
    if (count === 0) return [];
    const isOpen = open.has(group.id);
    const row: Row = { kind: 'group', key: group.id, level: 1, name: group.name, isOpen, count };
    return isOpen ? [row, ...inside] : [row];
  });
  if (groups.length > 0) {
    if (rows.length > 0) rows.push({ kind: 'head', key: 'no room', level: 1, text: NO_ROOM });
    rows.push(...groups);
  }
  return rows;
}

// ---- what a search finds --------------------------------------------------------------

const joined = (...parts: Array<string | undefined>): string => parts.filter(Boolean).join(', ');

function wheres(house: House) {
  const areas = new Map(house.areas.map((area) => [area.id, area.name]));
  const devices = new Map(house.devices.map((device) => [device.id, device.name]));
  const area = (id: string | undefined) => (id ? areas.get(id) : undefined);
  return {
    ofDevice: (device: Device) => area(device.areaId) ?? NO_ROOM,
    // The device only when its name is not in the one of the thing already.
    ofThing: (thing: Thing) => {
      const device = thing.deviceId ? devices.get(thing.deviceId) : undefined;
      const says = device && !thing.name.toLowerCase().includes(device.toLowerCase());
      return joined(area(thing.areaId), says ? device : undefined) || NO_ROOM;
    },
  };
}
const wheresOf = new WeakMap<House, ReturnType<typeof wheres>>();
export function whereOf(house: House): ReturnType<typeof wheres> {
  let known = wheresOf.get(house);
  if (!known) wheresOf.set(house, (known = wheres(house)));
  return known;
}

export function foundRows(house: House, query: string, keep: Keep = null): Row[] {
  const found = searchHouse(house, query);
  const where = whereOf(house);
  // The light of a lamp has the name of the lamp, and is the same pane. So it is the lamp,
  // also when only the light was found: two lamps of one kind stood under two titles.
  const byId = new Map(house.devices.map((device) => [device.id, device]));
  const wholeOf = (thing: Thing): Device | undefined => {
    const device = thing.deviceId ? byId.get(thing.deviceId) : undefined;
    return device && (thing.itself || device.things.length === 1) ? device : undefined;
  };
  const inside = left(found.things, keep);
  const devices = [
    ...new Set([
      ...(keep ? found.devices.filter((device) => device.things.some(keep)) : found.devices),
      ...inside.flatMap((thing) => wholeOf(thing) ?? []),
    ]),
  ];
  const things = inside.filter((thing) => !wholeOf(thing));
  const floors = new Map(house.floors.map((floor) => [floor.id, floor.name]));
  const head = (text: string): Row => ({ kind: 'head', key: `found ${text}`, level: 1, text });
  const rows: Row[] = [];
  // Home Assistant comes with three empty rooms, and of those there is nothing to add.
  const rooms = found.areas.flatMap((area): Row[] => {
    const { count, has } = areaRows(area, new Set(), keep);
    const where = area.floorId ? floors.get(area.floorId) : undefined;
    const key = `found area ${area.id}`;
    return count > 0 ? [{ kind: 'area', key, level: 1, area, isOpen: false, count, has, where }] : [];
  });
  if (rooms.length > 0) rows.push(head('Rooms'), ...rooms);
  if (devices.length > 0) {
    rows.push(head('Devices'));
    for (const device of devices) {
      const key = `found device ${device.id}`;
      rows.push({ kind: 'device', key, level: 1, device, isOpen: null, where: where.ofDevice(device) });
    }
  }
  if (things.length > 0) {
    rows.push(head('Entities'));
    rows.push(...things.map((thing) => foundThing(thing, where.ofThing(thing))));
  }
  return rows.length > 0 ? rows : [{ kind: 'empty', key: 'nothing', level: 1, text: nothing(query) }];
}

const nothing = (query: string): string => `Nothing found for "${query.trim()}"`;

const foundThing = (thing: Thing, where: string, key = `found ${thing.id}`): Row => ({
  kind: 'thing',
  key,
  level: 1,
  thing,
  name: thing.name,
  where,
});

// ---- a list to choose one from ----------------------------------------------------------

export interface Choice {
  // What could stand here, best first, with a word for where it is from.
  best?: ReadonlyArray<{ thing: Thing; from: string }>;
  fits?: (thing: Thing) => boolean;
  // It does not fit, and is found all the same: what stands on the same device.
  isNear?: (thing: Thing) => boolean;
  // What the pane becomes with one that does not fit: "Number".
  becomes?: (thing: Thing) => string | undefined;
}

// For one place of a pane: first what suits it best, then everything that fits, room by
// room. With a query only what it finds.
export function choiceRows(house: House, { best = [], fits, isNear }: Choice, query: string): Row[] {
  const where = whereOf(house);
  if (query.trim() !== '') {
    const things = left(
      searchHouse(house, query).things,
      fits ? (thing) => fits(thing) || isNear?.(thing) === true : null,
    );
    return things.length > 0
      ? things.map((thing) => foundThing(thing, where.ofThing(thing)))
      : [{ kind: 'empty', key: 'nothing', level: 1, text: nothing(query) }];
  }
  const rows: Row[] = [];
  const said = new Set<string>();
  let from = '';
  for (const one of best) {
    if (one.from !== from) rows.push({ kind: 'head', key: `best ${one.from}`, level: 1, text: one.from });
    from = one.from;
    said.add(one.thing.id);
    rows.push(foundThing(one.thing, where.ofThing(one.thing), `best ${one.thing.id}`));
  }
  const push = (title: string, things: readonly Thing[]) => {
    const own = left(things, fits ?? null).filter((thing) => !said.has(thing.id));
    if (own.length === 0) return;
    rows.push({ kind: 'head', key: `in ${title}`, level: 1, text: title });
    for (const thing of [...own].sort(
      (a, b) => Number(!!a.category) - Number(!!b.category) || byName(a, b),
    )) {
      said.add(thing.id);
      // The room is written over it.
      rows.push({ kind: 'thing', key: `in ${thing.id}`, level: 1, thing, name: thing.name });
    }
  };
  for (const area of house.areas) push(area.name, area.things);
  push(NO_ROOM, [...house.things.values()]);
  return rows.length > 0
    ? rows
    : [{ kind: 'empty', key: 'nothing', level: 1, text: 'Nothing in your home fits here' }];
}

// The things a row stands for: is any of them on this page already?
export function thingsOfRow(row: Row): readonly Thing[] {
  return row.kind === 'device' ? row.device.things : row.kind === 'thing' ? [row.thing] : [];
}
