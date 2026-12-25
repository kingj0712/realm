// A whole dashboard from the house: a first tab with what concerns everybody, then a tab
// per floor with a section per room (docs/design/editor.md section 6). Pure.
import { lowerFirst } from '../../format/text';
import type { Area, House, Thing } from '../../house';
import {
  all,
  classIs,
  has,
  interestOf,
  isA,
  isCar,
  isHazard,
  isMeter,
  isOpening,
  isWayIn,
} from '../looks/about';
import { fillList, fillLook, firstLook } from '../looks/fill';
import { mainOf } from '../looks/pane';
import { lookById } from '../looks/table';
import { energyProps, hostsOf, powerFlowProps, roomsProps } from '../looks/whole';
import type { Look, Props } from '../looks/types';
import type { LayoutItem, SizeClass } from '../types';
import { buildSection, buildUnplaced, isPartOfMachine, isUnsorted } from './buildSection';
import {
  MOST_CHECKED,
  layOutSections,
  namesInHouse,
  plannedPane,
  type PlannedPane,
  type SectionPlan,
} from './plan';

export interface TabPlan {
  id: string;
  name: string;
  sections: SectionPlan[];
}

export interface HomePlan {
  tabs: TabPlan[];
  // Rooms with nothing in them to show, so that somebody who misses one knows why.
  empty: Area[];
}

const look = (id: string): Look => lookById(id)!;

const wide = (pane: PlannedPane, ...sizes: SizeClass[]): PlannedPane => ({
  ...pane,
  sizes: [...sizes, ...pane.sizes.filter((size) => !sizes.includes(size))],
});

const single = (id: string, thing: Thing, house: House, label?: string): PlannedPane[] => {
  const filled = fillLook(look(id), thing, house);
  if (!filled) return [];
  const props = label ? { ...filled.props, label } : filled.props;
  return [plannedPane(look(id), props, label ?? thing.name)];
};

const whole = (id: string, props: Props | null, name: string): PlannedPane[] =>
  props ? [plannedPane(look(id), { label: name, icon: look(id).icon, ...props }, name)] : [];

// Eight are looked at, the rest is in the list.
const sectionOf = (
  id: string,
  title: string,
  panes: PlannedPane[],
  more: PlannedPane[] = [],
): SectionPlan => ({
  // With a space in it, which no id of an area in Home Assistant has: somebody may well
  // have an area called Energy.
  id: `house ${id}`,
  title,
  checked: true,
  panes: [
    ...panes.slice(0, MOST_CHECKED),
    ...[...panes.slice(MOST_CHECKED), ...more].map((pane) => ({ ...pane, checked: false })),
  ],
});

// ---- the first tab ------------------------------------------------------------------

function everything(house: House) {
  const things = [...house.things.values()].filter((t) => t.reported);
  const devices = new Map(house.devices.map((d) => [d.id, d]));
  return {
    things,
    deviceOf: (t: Thing) => (t.deviceId ? devices.get(t.deviceId) : undefined),
  };
}

// Of the whole house in one pane, however many there are: the pane counts them and shows
// the ones that are open first. The name says where.
const LIST_MOST = 40;
function listOf(title: string, icon: string, things: readonly Thing[], house: House): PlannedPane[] {
  if (things.length === 0) return [];
  const rows = things.slice(0, LIST_MOST);
  const labels = namesInHouse(rows, house);
  const { props } = fillList(look('status-list'), rows, title, house, { icon, labels });
  return [plannedPane(look('status-list'), props, title)];
}

const isOutside = (thing: Thing) =>
  all(thing, /\b(front|entrance|door ?bell|porch|drive ?way|gate|haust(ü|u)r|eingang|entr(é|e)e)\b/);

function status(house: House): SectionPlan {
  const { things, deviceOf } = everything(house);
  const hazards = things.filter((t) => isHazard(t) && !t.category);
  const openings = things.filter((t) => isOpening(t) && !isPartOfMachine(t, house) && !isContactOfDoor(t));
  function isContactOfDoor(t: Thing) {
    return deviceOf(t)?.things.some(isWayIn) ?? false;
  }
  const locks = things.filter((t) => isA(t, 'lock') && !t.category && !isPartOfMachine(t, house));
  const ways = things.filter((t) => isWayIn(t) && !t.category && !isPartOfMachine(t, house));
  const guards = things.filter((t) => isA(t, 'alarm_control_panel'));
  const people = things.filter((t) => isA(t, 'person'));
  const cameras = things
    .filter((t) => isA(t, 'camera') && (t.itself || !t.deviceId))
    .sort((a, b) => Number(isOutside(b)) - Number(isOutside(a)));

  const alarms =
    hazards.length > 2
      ? listOf('Alarms', 'mdiAlarmLight', hazards, house)
      : hazards.flatMap((t) => single('alarm', t, house));
  const buttons = (of: readonly Thing[], title: string, icon: string) =>
    of.length > 2 ? listOf(title, icon, of, house) : of.flatMap((t) => single('button', t, house));
  const windows = openings.filter((t) => classIs(t, 'window')).length;
  const title = windows === openings.length ? 'Windows' : windows === 0 ? 'Doors' : 'Doors and windows';
  const views = cameras.flatMap((t) => single('camera', t, house));

  return sectionOf(
    'status',
    'House status',
    [
      ...alarms,
      ...guards.slice(0, 1).flatMap((t) => single('button', t, house)),
      ...(openings.length > 1
        ? listOf(title, 'mdiDoor', openings, house)
        : openings.flatMap((t) => single('status', t, house))),
      ...buttons(locks, 'Locks', 'mdiLockOutline'),
      ...buttons(ways, 'Garage and gates', 'mdiGarage'),
      ...(people.length > 1
        ? [listOfPeople(people, house)]
        : people.flatMap((t) => single('person', t, house))),
      plannedPane(look('notifications'), { icon: 'mdiBell' }, 'Notifications'),
      ...views.slice(0, 1),
    ],
    [...views.slice(1), ...whole('table', roomsProps(house.areas, house), 'Rooms')],
  );
}

function listOfPeople(people: readonly Thing[], house: House): PlannedPane {
  const { props } = fillList(look('people'), people, 'Who is home', house);
  return plannedPane(look('people'), props, 'Who is home');
}

function today(house: House): SectionPlan {
  const { things, deviceOf } = everything(house);
  const of = (domain: string) => things.filter((t) => isA(t, domain));
  // The forecast somebody set up themselves before the one every installation comes with.
  const weather = of('weather').sort((a, b) => Number(a.platform === 'met') - Number(b.platform === 'met'));
  // The calendar of the family, not the holidays of the country.
  const quiet = /\b(holidays?|birthdays?|feiertage|geburtstage|moon|week numbers?)\b/i;
  const calendars = of('calendar').sort((a, b) => Number(quiet.test(a.name)) - Number(quiet.test(b.name)));
  const todos = of('todo');
  const trash = things
    .filter((t) => look('trash').main!(t, house) > 0)
    .sort((a, b) => String(a.seen.state).localeCompare(String(b.seen.state)));
  const mail = things.filter((t) => look('mail').main!(t, house) > 0 && !deviceOf(t)?.areaId);
  mail.sort(
    (a, b) => Number(has(b, 'packages')) - Number(has(a, 'packages')) || interestOf(b) - interestOf(a),
  );
  const agenda = calendars.flatMap((t) => single('calendar', t, house));
  const lists = todos.flatMap((t) => single('todo', t, house));
  // Of a service, whose name is no name: "Waste collection", "Mail and packages".
  const short = (t: Thing) => (deviceOf(t) && !t.itself ? t.short : undefined);
  const small = [
    ...trash.slice(0, 1).flatMap((t) => single('trash', t, house, short(t))),
    ...mail.slice(0, 1).flatMap((t) => single('mail', t, house, short(t))),
  ];
  const sun = of('sun').flatMap((t) => single('sun', t, house));
  const sky = weather.flatMap((t) => single('weather', t, house));
  return sectionOf(
    'today',
    'Today',
    [
      ...sky.slice(0, 1),
      ...agenda.slice(0, 1),
      ...lists.slice(0, 1),
      ...small,
      ...(small.length < 2 ? sun : []),
    ],
    [
      ...sky.slice(1),
      ...agenda.slice(1),
      ...lists.slice(1),
      ...(small.length < 2 ? [] : sun),
      ...trash.slice(1).flatMap((t) => single('trash', t, house, short(t))),
    ],
  );
}

// What the house used in a day, and what the roof made.
const isUsed = (t: Thing) =>
  !all(
    t,
    /\b(return\w*|production|produced|export\w*|deliver\w*|solar|lifetime|charger|session|month|week)\b/,
  );
function meterOf(things: readonly Thing[], fits: (t: Thing) => boolean): Thing | undefined {
  const worth = (t: Thing) =>
    (all(t, /\b(today|daily|day)\b/) ? 3 : 0) +
    (all(t, /\b(house|home|main|grid|smart|energy) ?(meter|consumption|usage|energy|import)?\b/) ? 2 : 0) +
    (all(t, /\b(consumption|import|used|usage)\b/) ? 1 : 0) -
    // One of several that only add up together.
    (all(t, /\b(tarif\w*|phase|l[123]|circuit)\b/) ? 4 : 0);
  return things
    .filter((t) => isMeter(t) && (classIs(t, 'energy') || /^[kM]?Wh$/.test(t.unit ?? '')) && fits(t))
    .sort((a, b) => worth(b) - worth(a))[0];
}

// The one meter that counts for all of them, or undefined.
export function houseMeter(house: House, fits: (t: Thing) => boolean = isUsed): Thing | undefined {
  const { things, deviceOf } = everything(house);
  // The plug of the coffee machine counts energy too.
  const meters = things.filter((t) => {
    const device = deviceOf(t);
    const name = (device?.name ?? t.name).toLowerCase();
    return (
      !t.category &&
      (!device || /\b(meter|envoy|inverter|energy|grid|solar|z(ä|a)hler|p1|dsmr|battery)\b/.test(name))
    );
  });
  return meterOf(meters, fits);
}

function energy(house: House): SectionPlan {
  const { things } = everything(house);
  const flow = whole('energy', energyProps(things), 'Energy');
  const power = whole('power-flow', powerFlowProps(house), 'Where power goes');
  const used = houseMeter(house);
  const made = houseMeter(
    house,
    (t) => all(t, /\b(solar|production|produced|pv)\b/) && !all(t, /\blifetime\b/),
  );
  // A meter that begins anew every day shows what was used. One that has counted for years
  // shows that, so it keeps its own name.
  const named = (meter: Thing, name: string) =>
    all(meter, /\b(today|daily|day)\b/) ? single('days', meter, house, name) : single('days', meter, house);
  const days = [
    ...(used ? named(used, 'Used') : []),
    ...(made && made !== used ? named(made, 'Produced') : []),
  ];
  // The two diagrams are a pair and want the height.
  const drawn =
    flow.length > 0 && power.length > 0 ? [...flow, ...power].map((p) => wide(p, 'XL')) : [...flow, ...power];
  return sectionOf('energy', 'Energy', [...drawn, ...days]);
}

// What makes it warm, wherever it stands: the boiler is in the utility room, the oil in the
// garden, and somebody wants a page about both. All of it is in the rooms already, so this
// one is offered and not ticked.
const HEATS =
  /\b(boiler|furnace|heat ?pump|water heater|burner|heizung|heizkessel|therme|w(ä|a)rmepumpe|chaudi(è|e)re|caldera|caldaia)\b/i;
// Called after it, and about something else: the leak detector beside the boiler, its
// circuit in the meter, the pump of the pool.
const NO_HEATER = /\b(leak|smoke|detector|circuit|breaker|plug|room|pool|car)\b/i;
const BURNS = /\b(oil|propane|lpg|pellets?|heating|heiz(ö|o)l|fuel)\b/i;
function heating(house: House): SectionPlan {
  const about = house.devices.flatMap((device) => {
    const offer = firstLook(device, house);
    if (!offer) return [];
    const isTank = offer.look.id === 'tank' && BURNS.test(device.name);
    const isHeater =
      (HEATS.test(device.name) && !NO_HEATER.test(device.name)) ||
      device.things.some((t) => isA(t, 'water_heater'));
    if (!isTank && !isHeater) return [];
    const main = offer.main ?? device.things[0];
    if (!main.reported) return [];
    const name = String(offer.props.label ?? device.name);
    return [{ isTank, pane: plannedPane(offer.look, { ...offer.props, label: name }, name) }];
  });
  const { things, deviceOf } = everything(house);
  const thermostats = things
    .filter((t) => isA(t, 'climate') && !t.category)
    .filter((t) => !HEATS.test(deviceOf(t)?.name ?? '') && !isCar(t, house))
    // The one on the wall before the valves of twelve radiators.
    .sort((a, b) => Number(/thermostat/i.test(b.name)) - Number(/thermostat/i.test(a.name)))
    .flatMap((t) => single('thermostat', t, house));
  return {
    ...sectionOf('heating', 'Heating', [
      ...about.filter((one) => !one.isTank).map((one) => one.pane),
      ...about.filter((one) => one.isTank).map((one) => one.pane),
      ...thermostats,
    ]),
    checked: false,
    isExtra: true,
  };
}

// The line and the machines everything runs on, when they are in no room. The ones that
// are in one are in the section of it.
function systems(house: House): SectionPlan {
  const guesses = house.unplaced.flatMap((device) => {
    const offer = firstLook(device, house);
    return offer?.main?.reported ? [{ device, offer }] : [];
  });
  const of = (id: string) => guesses.filter((g) => g.offer.look.id === id);
  const pane = ({ offer, device }: (typeof guesses)[number]) =>
    plannedPane(offer.look, offer.props, String(offer.props.label ?? device.name));
  const servers = of('server').filter(
    (g) => g.offer.main!.platform !== 'hassio' && g.offer.main!.platform !== 'frigate',
  );
  const hosts = hostsOf(house).filter((h) => servers.some((g) => g.offer.main!.id === h.cpuEntityId));
  const computers =
    hosts.length > 2
      ? whole('homelab', { hosts: hosts.slice(0, 6) }, 'Servers')
      : servers.map(pane).map((p) => wide(p, 'M'));
  return sectionOf('systems', 'Systems', [
    ...['network', 'gateway', 'starlink', 'speedtest'].flatMap((id) => of(id).map(pane)),
    ...computers,
    ...of('nas').map(pane),
  ]);
}

// ---- the tabs -------------------------------------------------------------------------------

const OUTSIDE =
  /\b(garden|yard|terrace|patio|porch|drive ?way|balcony|pool|shed|barn|garage|outside|outdoors?|deck|field|orchard|apiary|greenhouse|garten|terrasse|balkon|hof|jardin)\b/i;

const wanted = (section: SectionPlan): PlannedPane[] => section.panes.filter((pane) => pane.checked);

// Rooms with a single thing to show stand together at the end of their floor. A header and
// a pane across the whole page for the one lamp of the hallway, and the same again for the
// one of the landing, is a page of headers.
interface Room {
  area: Area;
  section: SectionPlan;
}
function together(all: readonly Room[], house: House, id: string): SectionPlan[] {
  const small = all.filter(({ section }) => wanted(section).length === 1);
  if (small.length < 2) return all.map(({ section }) => section);
  const panes = small.flatMap(({ area, section }) =>
    section.panes.map((pane) => withRoom(pane, area, house)),
  );
  const names = small.map(({ area }) => area.name);
  return [
    ...all.filter((room) => !small.includes(room)).map(({ section }) => section),
    {
      id: `small ${id}`,
      title: names.length === 2 ? names.join(' and ') : 'More rooms',
      checked: true,
      panes: [...panes.filter((pane) => pane.checked), ...panes.filter((pane) => !pane.checked)],
    },
  ];
}

// Away from the section of its room a pane has to say where it is. When that is what the
// thing is called anyway, nothing is written down and the name follows Home Assistant.
function withRoom(pane: PlannedPane, area: Area, house: House): PlannedPane {
  if (pane.name.toLowerCase().includes(area.name.toLowerCase())) return pane;
  const main = mainOf({ type: pane.look.type, props: pane.props }, house);
  const isAbout = main && !pane.look.members && main.name.toLowerCase().includes(area.name.toLowerCase());
  if (isAbout) {
    const { label: _label, ...props } = pane.props;
    return { ...pane, props, name: main.name };
  }
  const name = `${area.name} ${lowerFirst(pane.name)}`;
  return { ...pane, props: { ...pane.props, label: name }, name };
}

export function buildHome(house: House, areas: readonly Area[] = house.areas): HomePlan {
  const first = [status(house), today(house), energy(house), heating(house), systems(house)];
  const nowhere = areas.filter((area) => !area.floorId);
  const all = areas.map((area): Room => ({ area, section: buildSection(area, house) }));
  const filled = all.filter(({ section }) => section.panes.length > 0);
  const outside = nowhere.length > 0 && nowhere.every((area) => OUTSIDE.test(area.name));
  const tabs: TabPlan[] = [
    { id: 'the house', name: 'Home', sections: first },
    ...house.floors.map((floor) => ({
      id: floor.id,
      name: floor.name,
      sections: together(
        filled.filter(({ area }) => area.floorId === floor.id),
        house,
        floor.id,
      ),
    })),
    {
      id: 'no floor',
      name: outside ? 'Outside' : house.floors.length > 0 ? 'Other rooms' : 'Rooms',
      sections: together(
        filled.filter(({ area }) => !area.floorId),
        house,
        'no floor',
      ),
    },
    // Offered only, where most of the house is in rooms: there it is what somebody has not
    // put anywhere, or did not want to.
    {
      id: 'no room',
      name: isUnsorted(house) ? 'Devices' : 'Not in a room',
      sections: buildUnplaced(house),
    },
  ];
  return {
    tabs: tabs
      .map((tab) => ({ ...tab, sections: tab.sections.filter((section) => section.panes.length > 0) }))
      .filter((tab) => tab.sections.length > 0),
    empty: all.filter((room) => !filled.includes(room)).map(({ area }) => area),
  };
}

// The sections that are checked, with the panes that are. A tab where nothing is left is
// no tab.
export function layOutHome(
  { tabs }: Pick<HomePlan, 'tabs'>,
  makeId: () => string,
): Array<{ name: string; items: LayoutItem[] }> {
  return tabs
    .map(({ name, sections }) => ({ name, items: layOutSections(sections, makeId) }))
    .filter((tab) => tab.items.length > 0);
}
