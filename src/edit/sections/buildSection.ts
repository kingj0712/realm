// A room as a section: what somebody looks at, and not everything there is. Pure.
//
// Notes to self:
// - Two passes. First everything in the room is sorted by what it is for (a light, a
//   window, a machine), a device counting for its main thing. Then every kind makes its
//   panes: one or two of a kind get a pane each, from three on they share one.
// - The order of the kinds in KINDS is the order on the page.
// - What is left over goes in the list, unchecked. A setting or a diagnosis is not even
//   in there: the Add panel has it.
import type { Area, Device, House, Thing } from '../../house';
import { withoutArea } from '../../house';
import {
  all,
  classIs,
  deviceOf,
  interestOf,
  isA,
  isHazard,
  isMeter,
  isOpening,
  isPower,
  isPresence,
  isRoomHumidity,
  isRoomTemperature,
  isWayIn,
  roomFit,
} from '../looks/about';
import { fillList, fillLook, firstLook, looksFor, thingsOfDevice } from '../looks/fill';
import { labelsFor } from '../looks/labels';
import { lookById } from '../looks/table';
import { hostsOf } from '../looks/whole';
import type { Look, Offer } from '../looks/types';
import {
  MOST_CHECKED,
  chooseChecked,
  guardedName,
  plannedPane,
  smallFirst,
  type PlannedPane,
  type SectionPlan,
} from './plan';

const look = (id: string): Look => lookById(id)!;

// ---- names ----------------------------------------------------------------------------

// A speaker that is called Kitchen, in the kitchen.
const NOUNS: Record<string, string> = {
  light: 'Light',
  media_player: 'Music',
  climate: 'Thermostat',
  fan: 'Fan',
  switch: 'Switch',
  camera: 'Camera',
  vacuum: 'Robot',
  cover: 'Blinds',
  lock: 'Lock',
};

const isSame = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

// What a thing is called in the section of its room. The name of its device where it has
// nothing else to tell it by, without the name of the room.
function nameHere(thing: Thing, area: Area, house: House, byDevice = true): string {
  const device = byDevice ? house.devices.find((d) => d.id === thing.deviceId) : undefined;
  const full = device?.name ?? thing.name;
  const short = withoutArea(full, area.name);
  // "Garage door" is one word, in the garage too.
  if (isWayIn(thing) && /^(door|gate)$/i.test(short)) return full;
  return isSame(short, area.name) ? (NOUNS[thing.domain] ?? short) : short;
}

// Only a name that says the room again is written down. Every other one is left to Home
// Assistant, so that it follows when somebody changes it there.
export function named(offer: Pick<Offer, 'look' | 'props' | 'main'>, area: Area, house: House): PlannedPane {
  const { look: l, main } = offer;
  const props = { ...offer.props };
  const shown = typeof props.label === 'string' ? props.label : (main?.name ?? l.name);
  const about = main && nameHere(main, area, house);
  // Of the device only where the pane says the name of the device.
  const isDevices = main && house.devices.some((d) => d.id === main.deviceId && d.name === shown);
  const short = about && (isDevices || isSame(shown, area.name)) ? about : withoutArea(shown, area.name);
  if (short !== shown) props.label = short;
  return plannedPane(l, props, short);
}

// ---- what is in the room --------------------------------------------------------------------

const KINDS = [
  'hazard',
  'guard',
  'climate',
  'air',
  'light',
  'cover',
  'access',
  'opening',
  'camera',
  'machine',
  'media',
  'switch',
  'reading',
  'presence',
  'other',
] as const;
type Kind = (typeof KINDS)[number];

const isLampSwitch = (thing: Thing): boolean =>
  isA(thing, 'switch') && all(thing, /\b(lights?|lamps?|licht\w*|lampen?|lumi(è|e)re|luz|luci)\b/);
const AIR = ['temperature', 'humidity', 'carbon_dioxide', 'pm25', 'volatile_organic_compounds'];
const isAir = (thing: Thing, house: House): boolean =>
  isRoomTemperature(thing, house) ||
  isRoomHumidity(thing, house) ||
  (classIs(thing, 'carbon_dioxide', 'pm25', 'volatile_organic_compounds') && !thing.category);

function kindOf(thing: Thing, house: House): Kind {
  if (isHazard(thing)) return 'hazard';
  if (isA(thing, 'alarm_control_panel')) return 'guard';
  if (isA(thing, 'climate')) return 'climate';
  if (isAir(thing, house)) return 'air';
  if (isA(thing, 'light') || isLampSwitch(thing)) return 'light';
  if (isWayIn(thing) || isA(thing, 'lock')) return 'access';
  if (isA(thing, 'cover')) return 'cover';
  if (isOpening(thing)) return 'opening';
  if (isA(thing, 'camera')) return 'camera';
  if (isA(thing, 'media_player')) return 'media';
  if (isA(thing, 'switch', 'fan', 'humidifier', 'siren', 'input_boolean', 'valve')) return 'switch';
  if (isPresence(thing)) return 'presence';
  if (thing.numeric) return 'reading';
  return 'other';
}

// Looks that are about a whole machine. Nothing else of such a device is worth a pane of
// its own: the doors of a car are not doors of the garage.
const MACHINES = new Set(
  (
    'vacuum purifier car laundry appliance hive generator irrigation trash mail network gateway starlink ' +
    'speedtest server nas tank wind energy light-and-fan'
  ).split(' '),
);

interface Found {
  kind: Kind;
  thing: Thing;
  // The pane of the device it leads. Left out for a thing by itself.
  offer?: Offer;
  // It comes along with something else on the same device.
  extra: boolean;
}

// The doors of a car and the lid of a washing machine are not ways into the house.
export function isPartOfMachine(thing: Thing, house: House): boolean {
  const device = deviceOf(thing, house);
  const offer = device && firstLook(device, house);
  return offer != null && (offer.look.id === 'thermostat' || isMachine(device!, offer, house));
}

function isMachine(device: Device, offer: Offer, house: House): boolean {
  if (MACHINES.has(offer.look.id) || isA(offer.main ?? device.things[0], 'lawn_mower')) return true;
  // A boiler, a fridge, a weather station: a device with several readings that are not
  // those of the room it stands in.
  if (offer.look.id === 'readings')
    return device.things.some((t) => t.numeric && !t.category && !isAir(t, house) && interestOf(t) >= 2);
  return offer.look.id === 'table' && device.things.length > 0;
}

function lookAround(area: Area, house: House): Found[] {
  const found: Found[] = [];
  const known = new Set<string>();
  const inside = new Set(area.things);
  const here = (thing: Thing) =>
    inside.has(thing) && !thing.category && thing.reported && !known.has(thing.id);
  // A power strip before its outlets.
  const devices = [...area.devices].sort((a, b) => Number(a.parentId != null) - Number(b.parentId != null));
  for (const device of devices) {
    if (device.things.every((thing) => known.has(thing.id))) continue;
    const offer = firstLook(device, house);
    if (!offer) continue;
    const main = offer.main ?? device.things.find(here);
    if (!main?.reported) continue;
    if (isMachine(device, offer, house)) {
      (offer.look.id === 'table' ? thingsOfDevice(device, house) : device.things).forEach((t) =>
        known.add(t.id),
      );
      found.push({ kind: 'machine', thing: main, offer, extra: false });
      // Water on the floor is news, whatever it is a part of.
      for (const thing of device.things)
        if (isHazard(thing) && thing !== main) found.push({ kind: 'hazard', thing, extra: false });
      continue;
    }
    const lists = offer.look.members
      ? device.things.filter((t) => here(t) && kindOf(t, house) === kindOf(main, house))
      : [main];
    for (const thing of device.things) {
      if (!here(thing)) continue;
      known.add(thing.id);
      const leads = lists.includes(thing);
      const kind = kindOf(thing, house);
      // The contact of a garage door says what the door says already.
      if (!leads && kind === 'opening' && kindOf(main, house) === 'access') continue;
      found.push({
        kind,
        thing,
        offer: thing === offer.main && offer.look.main ? offer : undefined,
        extra: !leads && kind !== 'hazard' && kind !== 'air',
      });
    }
  }
  for (const thing of area.things)
    if (here(thing)) found.push({ kind: kindOf(thing, house), thing, extra: false });
  return found;
}

// ---- panes of a kind ---------------------------------------------------------------------------

interface Panes {
  // They belong on the page.
  must: PlannedPane[];
  // They may close a band.
  spare?: PlannedPane[];
  // Only in the list.
  rest?: PlannedPane[];
}

const paneOf = (f: Found, area: Area, house: House, lookId?: string): PlannedPane | undefined => {
  const offers = f.offer && !lookId ? [f.offer] : looksFor(f.thing, house);
  const offer = lookId ? offers.find((o) => o.look.id === lookId) : offers[0];
  return offer && named(offer, area, house);
};
const panesOf = (found: readonly Found[], area: Area, house: House): PlannedPane[] =>
  found.flatMap((f) => paneOf(f, area, house) ?? []);

function list(
  id: string,
  title: string,
  found: readonly Found[],
  area: Area,
  house: House,
  { icon, labels }: { icon?: string; labels?: string[] } = {},
): PlannedPane {
  const l = look(id);
  const things = found.map((f) => f.thing).slice(0, l.members!.most);
  const names =
    labels ?? labelsFor(things, { nameOf: (t) => nameHere(t, area, house), figures: id === 'readings' });
  const { props } = fillList(l, things, title, house, { labels: names, ...(icon && { icon }) });
  return plannedPane(l, props, title);
}

const HAZARDS: Record<string, string> = {
  smoke: 'Smoke',
  carbon_monoxide: 'Carbon monoxide',
  gas: 'Gas',
  glass_break: 'Glass',
};

// One name for what several readings have in common.
const READING_NAMES: Record<string, string> = {
  temperature: 'Temperatures',
  humidity: 'Humidity',
  moisture: 'Soil moisture',
  power: 'Power',
  energy: 'Energy',
  battery: 'Batteries',
  illuminance: 'Brightness',
  pressure: 'Pressure',
  weight: 'Weight',
};

const RULES: Record<Kind, (found: Found[], area: Area, house: House) => Panes> = {
  hazard: (found, area, house) => {
    // "Smoke" and "Carbon monoxide" say it, whatever the detector is called. A leak needs
    // its place, and so do two of the same.
    const names = found.map(({ thing }) => {
      const word = HAZARDS[thing.deviceClass ?? ''];
      const alone = found.filter((f) => f.thing.deviceClass === thing.deviceClass).length === 1;
      return word && alone ? word : (guardedName(thing, house) ?? nameHere(thing, area, house));
    });
    if (found.length > 2) {
      return {
        must: [list('status-list', 'Alarms', found, area, house, { icon: 'mdiAlarmLight', labels: names })],
      };
    }
    return {
      must: found.flatMap(({ thing }, i) => {
        const filled = fillLook(look('alarm'), thing, house);
        const label = names[i] === thing.name ? {} : { label: names[i] };
        return filled ? [plannedPane(look('alarm'), { ...filled.props, ...label }, names[i])] : [];
      }),
    };
  },

  guard: (found, area, house) => ({ must: panesOf(found, area, house) }),

  climate: (found, area, house) => {
    const panes = panesOf(found, area, house);
    return { must: panes.slice(0, 2), rest: panes.slice(2) };
  },

  air: (found, area, house) => {
    // The one somebody chose for this room, else the best of each kind.
    const best = AIR.flatMap((kind) =>
      found
        .filter((f) => classIs(f.thing, kind))
        .sort(
          (a, b) =>
            roomFit(b.thing, house) - roomFit(a.thing, house) || interestOf(b.thing) - interestOf(a.thing),
        )
        .slice(0, 1),
    );
    // The thermostat says how warm it is.
    const said = area.things.some((t) => isA(t, 'climate') && !t.category && t.reported);
    const rows = best.filter((f) => !(said && classIs(f.thing, 'temperature'))).slice(0, 4);
    if (rows.length === 0) return { must: [] };
    if (rows.length === 1) {
      const filled = fillLook(look('number'), rows[0].thing, house)!;
      const pane = named({ look: look('number'), ...filled }, area, house);
      const label = classIs(rows[0].thing, 'temperature')
        ? 'Temperature'
        : classIs(rows[0].thing, 'humidity')
          ? 'Humidity'
          : pane.name;
      const one = plannedPane(look('number'), { ...filled.props, label }, label);
      return said ? { must: [], spare: [one] } : { must: [one] };
    }
    const things = rows.map((f) => f.thing);
    const title = things.some((t) => classIs(t, 'carbon_dioxide', 'pm25')) ? 'Air' : 'Climate';
    const l = look('readings');
    const words: Record<string, string> = {
      temperature: 'Temperature',
      humidity: 'Humidity',
      carbon_dioxide: 'CO2',
      pm25: 'PM2.5',
    };
    const labels = things.map((t) => words[t.deviceClass ?? ''] ?? t.short);
    const { props } = fillList(l, things, title, house, { labels, icon: 'mdiThermometer' });
    return { must: [plannedPane(l, props, title)] };
  },

  light: (found, area, house) => {
    const lights = found.filter((f) => !f.extra);
    const rest = panesOf(
      found.filter((f) => f.extra),
      area,
      house,
    ).map(smallFirst);
    if (lights.length < 3) return { must: panesOf(lights, area, house).map(smallFirst), rest };
    // A group first: it is all of them.
    const groups = lights.filter((f) => f.thing.platform === 'group');
    const rows = [...groups, ...lights.filter((f) => !groups.includes(f))];
    const first = list('table', 'Lights', rows, area, house, { icon: 'mdiLightbulbOn' });
    const most = look('table').members!.most;
    return { must: [first], rest: [...panesOf(rows.slice(most), area, house).map(smallFirst), ...rest] };
  },

  cover: (found, area, house) => {
    const covers = found.filter((f) => !f.extra);
    if (covers.length < 3) return { must: panesOf(covers, area, house) };
    return {
      must: [list('status-list', 'Blinds', covers, area, house, { icon: 'mdiBlinds' })],
      rest: panesOf(covers, area, house),
    };
  },

  access: (found, area, house) => {
    const doors = found.filter((f) => !f.extra);
    const panes = panesOf(doors, area, house);
    const rest = panesOf(
      found.filter((f) => f.extra),
      area,
      house,
    );
    return doors.length > 3
      ? {
          must: [list('status-list', 'Doors and locks', doors, area, house, { icon: 'mdiLockOutline' })],
          rest: [...panes, ...rest],
        }
      : { must: panes, rest };
  },

  opening: (all, area, house) => {
    // The window a radiator thinks is open is not a window.
    const found = all.filter((f) => !f.extra);
    if (found.length === 1) return { must: panesOf(found, area, house) };
    const windows = found.filter((f) => classIs(f.thing, 'window')).length;
    const title = windows === found.length ? 'Windows' : windows === 0 ? 'Doors' : 'Doors and windows';
    const icon = windows === found.length ? 'mdiWindowClosed' : 'mdiDoor';
    return { must: found.length > 0 ? [list('status-list', title, found, area, house, { icon })] : [] };
  },

  camera: (found, area, house) => {
    const panes = panesOf(found, area, house);
    return { must: panes.slice(0, 4), rest: panes.slice(4) };
  },

  machine: (found, area, house) => machines(found, area, house),

  media: (found, area, house) => {
    // What plays, before what is off. A screen after a speaker of the same room.
    const plays = (f: Found) => (f.thing.seen.state === 'playing' ? 2 : 0) + (classIs(f.thing, 'tv') ? 0 : 1);
    const panes = panesOf(
      [...found].filter((f) => !f.extra).sort((a, b) => plays(b) - plays(a)),
      area,
      house,
    );
    return { must: panes.slice(0, 1), spare: panes.slice(1) };
  },

  switch: (found, area, house) => {
    const switches = found.filter((f) => !f.extra);
    const rest = panesOf(
      found.filter((f) => f.extra),
      area,
      house,
    );
    if (switches.length < 3) return { must: panesOf(switches, area, house), rest };
    const valves = switches.every((f) => isA(f.thing, 'valve'));
    const [title, icon] = valves ? ['Valves', 'mdiPipeValve'] : ['Switches', 'mdiPowerPlug'];
    return { must: [list('table', title, switches, area, house, { icon })], rest };
  },

  reading: (found, area, house) => {
    const own = found.filter((f) => !f.extra);
    const kinds = new Map<string, Found[]>();
    for (const f of own) {
      const kind = `${f.thing.deviceClass ?? f.thing.short} ${f.thing.unit ?? ''}`;
      kinds.set(kind, [...(kinds.get(kind) ?? []), f]);
    }
    const must: PlannedPane[] = [];
    const spare: PlannedPane[] = [];
    for (const same of kinds.values()) {
      if (same.length === 1)
        (interestOf(same[0].thing) >= 2 ? must : spare).push(...panesOf(same, area, house));
      else {
        const title = READING_NAMES[same[0].thing.deviceClass ?? ''] ?? same[0].thing.short;
        must.push(list('readings', title, same, area, house));
      }
    }
    // The level in the pit beside the alarm of the same pump.
    const extra = found.filter((f) => f.extra).sort((a, b) => interestOf(b.thing) - interestOf(a.thing));
    const beside = extra.filter(
      (f) => area.things.some((t) => isHazard(t) && t.deviceId === f.thing.deviceId) && !isMeter(f.thing),
    );
    return {
      must,
      spare: [
        ...spare,
        ...beside.slice(0, 1).flatMap((f) => (isPower(f.thing) ? [] : (paneOf(f, area, house) ?? []))),
      ],
      rest: panesOf(
        extra.filter((f) => !beside.slice(0, 1).includes(f)),
        area,
        house,
      ),
    };
  },

  presence: (found, area, house) => ({
    must: [],
    spare: panesOf(
      found.filter((f) => !f.extra),
      area,
      house,
    ),
    rest: panesOf(
      found.filter((f) => f.extra),
      area,
      house,
    ),
  }),

  other: (found, area, house) => ({ must: [], rest: panesOf(found, area, house) }),
};

// Machines have a pane each, except where several are the same.
function machines(found: Found[], area: Area, house: House): Panes {
  const must: PlannedPane[] = [];
  const done = new Set<Found>();
  const by = (id: string) => found.filter((f) => f.offer!.look.id === id && !done.has(f));

  const washer = by('appliance').find((f) => look('laundry').main!(f.thing, house) > 0);
  const laundry = washer && fillLook(look('laundry'), washer.thing, house);
  const servers = by('server');
  const hosts = hostsOf(house).filter((host) => servers.some((f) => f.thing.id === host.cpuEntityId));
  // The circuits of a meter, the drives of a server: the one number of each that counts.
  const twins = new Map<string, Found[]>();
  for (const f of by('readings')) {
    const kind = `${f.thing.platform} ${house.devices.find((d) => d.id === f.thing.deviceId)?.model ?? ''}`;
    twins.set(kind, [...(twins.get(kind) ?? []), f]);
  }

  const dryer = found.find((f) => f.thing.id === laundry?.props.dryerEntityId);
  for (const f of found) {
    if (done.has(f)) continue;
    if (laundry && (f === washer || f === dryer)) {
      [washer, dryer].forEach((one) => one && done.add(one));
      must.push(plannedPane(look('laundry'), laundry.props, 'Laundry'));
    } else if (servers.length >= 3 && hosts.length >= 3 && servers.includes(f)) {
      servers.forEach((s) => done.add(s));
      const props = { label: 'Servers', icon: 'mdiServerNetwork', hosts: hosts.slice(0, 6) };
      must.push(plannedPane(look('homelab'), props, 'Servers'));
    } else {
      const same = [...twins.values()].find((group) => group.includes(f)) ?? [];
      if (same.length < 3) {
        must.push(named(f.offer!, area, house));
      } else {
        same.forEach((s) => done.add(s));
        const leads = same.map((s) => ({ ...s, thing: strongest(s.thing, house) }));
        leads.sort((a, b) => Number(b.thing.seen.state) - Number(a.thing.seen.state));
        must.push(
          list(
            'readings',
            nameOfTwins(
              leads.map((l) => l.thing),
              house,
            ),
            leads.slice(0, 4),
            area,
            house,
          ),
        );
      }
    }
    done.add(f);
  }
  return { must };
}

// The phases of a meter are called after the meter, circuits are Circuits, and what is
// left after what it measures.
function nameOfTwins(things: readonly Thing[], house: House): string {
  const devices = things.map((t) => house.devices.find((d) => d.id === t.deviceId));
  const parent = house.devices.find((d) => d.id === devices[0]?.parentId);
  if (parent && devices.every((d) => d?.parentId === parent.id)) return parent.name;
  if (devices.filter((d) => /\bcircuit\b/i.test(d?.name ?? '')).length >= things.length / 2)
    return 'Circuits';
  return READING_NAMES[things[0].deviceClass ?? ''] ?? things[0].short;
}

const strongest = (thing: Thing, house: House): Thing => {
  const device = house.devices.find((d) => d.id === thing.deviceId);
  return (
    [...(device?.things ?? [thing])]
      .filter((t) => t.numeric)
      .sort((a, b) => interestOf(b) - interestOf(a))[0] ?? thing
  );
};

// Nothing but lamps, or nothing but switches. One list across the whole page would be a
// column of names at the left and a lot of nothing, and there is room for a pane each.
function isOnlyOne(found: readonly Found[]): boolean {
  const own = found.filter((f) => !f.extra);
  const [first] = own;
  return (first?.kind === 'light' || first?.kind === 'switch') && own.every((f) => f.kind === first.kind);
}

// A section of these kinds of things, in the order of the page.
function sectionOf(
  { id, title, checked: isWanted = true }: Pick<SectionPlan, 'id' | 'title'> & { checked?: boolean },
  found: readonly Found[],
  area: Area,
  house: House,
): SectionPlan {
  const must: PlannedPane[] = [];
  const spare: PlannedPane[] = [];
  const rest: PlannedPane[] = [];
  const order: PlannedPane[] = [];
  for (const kind of KINDS) {
    const same = found.filter((f) => f.kind === kind);
    if (same.length === 0) continue;
    const own = same.filter((f) => !f.extra);
    const isApart = isOnlyOne(found) && (own.length <= MOST_CHECKED || !area.id);
    const panes: Panes = isApart
      ? {
          must: panesOf(own, area, house).map(smallFirst),
          rest: panesOf(
            same.filter((f) => f.extra),
            area,
            house,
          ).map(smallFirst),
        }
      : RULES[kind](same, area, house);
    must.push(...panes.must);
    spare.push(...(panes.spare ?? []));
    rest.push(...(panes.rest ?? []));
    order.push(...panes.must, ...(panes.spare ?? []), ...(panes.rest ?? []));
  }
  const checked = new Set(chooseChecked(must, spare));
  // Nothing worth a pane, but something is there: then that, before an empty room.
  if (checked.size === 0) rest.slice(0, 4).forEach((pane) => checked.add(pane));
  const seen = new Set<string>();
  const panes = order
    .filter((pane) => !seen.has(pane.id) && seen.add(pane.id))
    .map((pane) => ({ ...pane, checked: checked.has(pane) }));
  return {
    id,
    title,
    checked: isWanted,
    panes: [...panes.filter((p) => p.checked), ...panes.filter((p) => !p.checked)],
  };
}

export function buildSection(area: Area, house: House): SectionPlan {
  return sectionOf({ id: area.id, title: area.name }, lookAround(area, house), area, house);
}

// What is in no room, by what it is for. A house where nobody has made any rooms yet is
// all of this.
const GROUPS: ReadonlyArray<readonly [title: string, kinds: readonly Kind[]]> = [
  ['Lights', ['light']],
  ['Climate', ['climate', 'air']],
  ['Doors and blinds', ['guard', 'cover', 'access', 'opening']],
  ['Cameras', ['camera']],
  ['Machines', ['machine']],
  ['Music and TV', ['media']],
  ['Switches', ['switch']],
  ['Readings', ['reading']],
];

const inNoRoom = (house: House): Device[] => house.unplaced.filter((d) => !d.service);

// Nobody has made any rooms, or hardly anything is in them: Home Assistant comes with a
// living room, a kitchen and a bedroom that are empty. Then what is in no room is the house.
export function isUnsorted(house: House): boolean {
  const placed = house.areas.reduce((sum, area) => sum + area.devices.length, 0);
  return house.areas.length === 0 || placed < inNoRoom(house).length;
}

export function buildUnplaced(house: House): SectionPlan[] {
  const devices = inNoRoom(house);
  const loose = house.kinds.filter((k) => !['helper', 'automation', 'script'].includes(k.id));
  const nowhere: Area = {
    id: '',
    name: '',
    devices,
    things: [...devices.flatMap((d) => d.things), ...loose.flatMap((k) => k.things)].filter(
      // What a phone knows about itself, and how far it is from the kitchen.
      (t) => t.platform !== 'mobile_app' && t.platform !== 'bermuda',
    ),
  };
  const found = lookAround(nowhere, house);
  return GROUPS.map(([title, kinds]) =>
    sectionOf(
      { id: `unplaced ${title}`, title, checked: isUnsorted(house) },
      found.filter((f) => kinds.includes(f.kind)),
      nowhere,
      house,
    ),
  ).filter((section) => section.panes.length > 0);
}
