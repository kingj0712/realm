// A template in a real house: for every pane of samples the device that fits it, and the
// page closed again where there is none (docs/design/editor.md 6.1). Pure.
import { sampleHouse, type House, type Thing } from '../../house';
import { deviceOf, interestOf, isBattery, isMeter, isOpening, measureOf } from '../looks/about';
import { fillList, fillLook, firstLook, listOfDevice, sizesOf } from '../looks/fill';
import { mainOf, membersOf } from '../looks/pane';
import { lookOfType } from '../looks/table';
import { energyProps, hostsOf, powerFlowProps, roomsProps } from '../looks/whole';
import type { Look, Props } from '../looks/types';
import { findEntityIds } from '../entityRemap';
import { isSectionHeader, sectionsOf } from '../../layout/sections';
import { SIZE, type LayoutItem, type SizeClass } from '../types';
import { closeRows } from '../canvas/sections';
import { houseMeter } from './buildHome';
import { isPartOfMachine } from './buildSection';
import { packSection } from './pack';
import { isWordLook, namesInHouse } from './plan';

export interface Fitted {
  items: LayoutItem[];
  // Panes that found a device, of how many. The ones that need none (a clock, the
  // notifications) count as found.
  found: number;
  total: number;
}

interface FitOptions {
  sample?: House;
  isMine?: (item: LayoutItem) => boolean;
}

export const wordsOf = (text: string): Set<string> =>
  new Set(
    text
      .toLowerCase()
      .replace(/^[a-z_]+\./, '')
      .split(/[^a-z0-9]+/)
      .filter((word) => word.length > 2 && !NOISE.has(word)),
  );
// They are in half of the names and say nothing.
const NOISE = new Set(
  (
    'sensor binary level state status the home main user battery temperature humidity power energy pressure ' +
    'switch door'
  ).split(' '),
);

type Named = Pick<Thing, 'id' | 'name'>;
// By the thing itself: every sample is compared with every thing there is, and taking a
// name apart is what that would spend its time on.
const taken = new WeakMap<Named, Set<string>>();
function namesOf(thing: Named): Set<string> {
  const known = taken.get(thing);
  if (known) return known;
  const all = new Set([...wordsOf(thing.name), ...wordsOf(thing.id)]);
  taken.set(thing, all);
  return all;
}

// 0 to 1: how many of the words of the sample the other one has. "Front porch" and
// "Porch camera" are half alike.
export function likeness(sample: Named | undefined, thing: Named): number {
  if (!sample) return 0;
  const wanted = namesOf(sample);
  const has = namesOf(thing);
  if (wanted.size === 0) return 0;
  return [...wanted].filter((word) => has.has(word)).length / wanted.size;
}

const isNumberLook = (look: Look): boolean => look.purpose === 'readings';

// How well a thing takes the place of the sample a pane is about. 0 when it does not.
export function likes(look: Look, sample: Thing | undefined, thing: Thing, house: House): number {
  if (!thing.reported || thing.category === 'config' || look.main!(thing, house) <= 0) return 0;
  const alike = likeness(sample, thing);
  let kind = 0;
  if (sample) {
    if (sample.domain !== thing.domain && !look.slots.length) return 0;
    const isSame = isNumberLook(look)
      ? measureOf(sample) === measureOf(thing)
      : sample.deviceClass === thing.deviceClass;
    if (isNumberLook(look) && look.id !== 'tank') {
      if (isMeter(sample) !== isMeter(thing)) return 0;
      // A pane that draws any number is about this kind of number. Where the sample does
      // not say what it measures, the name has to: the level in a sump pit.
      const kindSays = measureOf(sample) !== '' && measureOf(sample) !== 'distance';
      if (!isSame || (!kindSays && alike < 0.4)) return 0;
      // Any of forty button cells would do, or that of a phone, and none is worth a pane.
      if (isBattery(thing) && alike === 0) return 0;
    }
    if (['status', 'alarm', 'button'].includes(look.id) && !isSame) return 0;
    // Two that both say nothing about it are not of a kind.
    kind = isSame && measureOf(sample) !== '' ? 2.5 : 0;
  }
  const guess = look.fits(thing, 0, false, house);
  if (guess <= 0) return 0;
  // The scene of a lamp of a bridge is not one of the house.
  const own = deviceOf(thing, house)?.service ? 0 : 0.5;
  // Of two cars the one the pane can say more about.
  const parts = look.slots.length > 0 ? (fillLook(look, thing, house)?.parts.length ?? 0) : 0;
  return (
    1 +
    kind +
    own +
    alike * 4 +
    Math.min(guess, 100) / 100 +
    interestOf(thing) / 10 +
    look.main!(thing, house) * 0.3 +
    parts * 0.2
  );
}

// ---- panes that are about several things ------------------------------------------------

type Compose = (props: Props, sample: House, house: House, used: ReadonlySet<string>) => Props | null;

const kindOf = (thing: Thing | undefined) => `${thing?.domain} ${thing?.deviceClass ?? ''}`;

// The rows of a list: as many of the same kinds as the house has, up to what the pane is
// good for. A row can be in another pane too, it is only a line here.
const rowsLike: (look: Look) => Compose = (look) => (props, sample, house) => {
  const kinds = new Set(membersOf(look, props).map(({ entityId }) => kindOf(sample.things.get(entityId))));
  const wanted = membersOf(look, props).flatMap(({ entityId }) => sample.things.get(entityId) ?? []);
  const possible = [...house.things.values()].filter(
    (t) => t.reported && !t.category && look.members!.match(t, house) > 0 && !isPartOfMachine(t, house),
  );
  const same = possible.filter((t) => kinds.has(kindOf(t)));
  // A house that knows about one door only has its windows as ways in as well.
  const isAboutOpenings = wanted.some(isOpening);
  const things = (same.length < 2 && isAboutOpenings ? possible.filter((t) => isOpening(t)) : same)
    .map((t) => ({ t, alike: Math.max(0, ...wanted.map((w) => likeness(w, t))) }))
    .sort((a, b) => b.alike - a.alike)
    .slice(0, look.members!.most)
    .map(({ t }) => t);
  if (things.length < 2) return null;
  const title = typeof props.label === 'string' ? props.label : look.name;
  const labels = namesInHouse(things, house);
  return fillList(look, things, title, house, { icon: props.icon as string, labels }).props;
};

// The device whose readings are most like those of the sample.
const devicesLike: (look: Look) => Compose = (look) => (props, sample, house) => {
  const wanted = membersOf(look, props).flatMap(({ entityId }) => sample.things.get(entityId) ?? []);
  const name = wanted[0] && deviceOf(wanted[0], sample)?.name;
  const kinds = new Set(wanted.map(kindOf));
  const best = house.devices
    .flatMap((device) => {
      const list = listOfDevice(look, device, house);
      if (!list) return [];
      const things = findEntityIds(list.props).flatMap((id) => house.things.get(id) ?? []);
      const shared = new Set(things.map(kindOf).filter((kind) => kinds.has(kind))).size;
      const alike = name && [...wordsOf(name)].some((word) => wordsOf(device.name).has(word)) ? 3 : 0;
      return shared + alike >= 2 ? [{ list, points: shared + alike }] : [];
    })
    .sort((a, b) => b.points - a.points)[0];
  return best?.list.props ?? null;
};

const composeFor = (look: Look): Compose | null => {
  switch (look.id) {
    case 'readings':
    case 'irrigation':
      return devicesLike(look);
    case 'status-list':
    case 'people':
      return rowsLike(look);
    case 'energy':
      return (props, _, house) => merged(props, energyProps([...house.things.values()]));
    case 'power-flow':
      return (props, _, house) => merged(props, powerFlowProps(house));
    case 'table':
      return (props, _, house) => {
        const rooms = roomsProps(house.areas, house);
        return (
          rooms && { label: 'Rooms', icon: 'mdiHome', rows: (rooms.rows as unknown[]).slice(0, 6) || props }
        );
      };
    case 'homelab':
      return (props, _, house) => {
        const hosts = hostsOf(house).slice(0, 6);
        return hosts.length >= 2 ? { ...props, hosts } : null;
      };
    default:
      return null;
  }
};
const merged = (props: Props, found: Props | null): Props | null => {
  if (!found) return null;
  const own = Object.entries(props).filter(([, value]) => findEntityIds(value).length === 0);
  return { ...Object.fromEntries(own), ...found };
};

// A pane that finds everything by itself: the energy of the house, its servers, a device
// with several readings. Null when this house has none, undefined for any other pane.
export function fillWhole(
  { type, props }: Pick<LayoutItem, 'type' | 'props'>,
  house: House,
  sample: House = sampleHouse(),
): Props | null | undefined {
  const look = lookOfType(type);
  if (!look || look.mainProp || ['status-list', 'people'].includes(look.id)) return undefined;
  const find = composeFor(look);
  return find ? find(props, sample, house, new Set()) : undefined;
}

// ---- the template ---------------------------------------------------------------------------

// The level of the propane tank is what that device is about, and its pane is called after
// the device. "Propane tank Tank level" is what a list of entities would say.
function withDeviceName(props: Props, main: Thing, house: House): Props {
  const device = deviceOf(main, house);
  if (!device || main.itself || props.label !== undefined) return props;
  // "Mail and packages" is no name for a thing.
  if (device.service) return { ...props, label: main.short };
  return firstLook(device, house)?.main === main ? { ...props, label: device.name } : props;
}

// What a pane needs that no device can give: a page to embed, an address to ask.
const isOwnSetup = ({ type, props }: LayoutItem): boolean =>
  (type === 'WeatherRadarTile' && !props.iframeUrl) || (type === 'WeeklyDigestTile' && !props.url);

// `sample` is the house the template is about.
//
// `isMine`: a page of samples can have panes of somebody's own in it by now. Those stay as
// they are, where they are, and what they are about is not used a second time.
export function fitTemplate(
  items: readonly LayoutItem[],
  house: House,
  { sample = sampleHouse(), isMine = () => false }: FitOptions = {},
): Fitted {
  const mine = new Set(items.filter((item) => !isSectionHeader(item) && isMine(item)));
  const panes = items.filter((item) => !isSectionHeader(item) && !mine.has(item));
  const fitted = new Map<string, Props>();
  const used = new Set([...mine].flatMap((item) => findEntityIds(item.props)));

  // Every pane with every thing it could be about, and then the best pair first. In the
  // order of the template the first pane would take the thermometer that another one is
  // called after.
  const meter = houseMeter(house);
  const pairs = panes.flatMap((pane) => {
    const look = lookOfType(pane.type);
    if (!look || isOwnSetup(pane) || !look.main || (look.members && membersOf(look, pane.props).length > 0))
      return [];
    if (findEntityIds(pane.props).length === 0) return [];
    const wanted = mainOf(pane, sample);
    return [...house.things.values()].flatMap((thing) => {
      // The days of the house, and not those of the television.
      const points = likes(look, wanted, thing, house) * (thing === meter ? 2 : 1);
      return points > 0 ? [{ pane, look, thing, points }] : [];
    });
  });
  pairs.sort((a, b) => b.points - a.points);
  for (const { pane, look, thing } of pairs) {
    if (fitted.has(pane.id) || used.has(thing.id)) continue;
    const filled = fillLook(look, thing, house);
    if (!filled) continue;
    used.add(thing.id);
    fitted.set(pane.id, withDeviceName(filled.props, thing, house));
  }
  for (const pane of panes) {
    const look = lookOfType(pane.type);
    if (!look || isOwnSetup(pane) || fitted.has(pane.id)) continue;
    // A clock, the notifications: at home in every house.
    if (findEntityIds(pane.props).length === 0) fitted.set(pane.id, pane.props);
    else {
      const props = composeFor(look)?.(pane.props, sample, house, used);
      if (props) fitted.set(pane.id, props);
    }
  }

  let y = 0;
  const out = sectionsOf(items).flatMap((section) => {
    const own = section.items.filter((item) => !isSectionHeader(item));
    const left = own.filter((item) => fitted.has(item.id) || mine.has(item));
    if (left.length === 0 && own.length > 0) return [];
    const now = left.map((item) => (mine.has(item) ? item : { ...item, props: fitted.get(item.id)! }));
    const header = section.items.filter((item) => isSectionHeader(item)).slice(0, 1);
    const all = [...header, ...now].map((item) => ({ ...item, y: item.y - section.top }));
    const gone = own
      .filter((item) => !left.includes(item))
      .map((item) => ({ ...item, y: item.y - section.top }));
    // A section that is still complete stays the way it was made, and one with a pane of
    // somebody's own only closes the rows that got empty.
    const placed =
      gone.length === 0 ? all : left.some((item) => mine.has(item)) ? closeRows(all, gone) : packed(all);
    const at = y;
    y += Math.max(...placed.map((item) => item.y + item.h));
    return placed.map((item) => ({ ...item, y: item.y + at }));
  });
  return { items: out, found: fitted.size, total: panes.length };
}

// What is left of a section, closed again: the size the template gave a pane first, then
// what its look is good at.
function packed(items: readonly LayoutItem[]): LayoutItem[] {
  const header = items.filter((item) => isSectionHeader(item));
  const panes = items.filter((item) => !isSectionHeader(item));
  const top = header.reduce((h, item) => h + item.h, 0);
  const { panes: places } = packSection(
    panes.map(({ type, props, w, h }) => {
      const own = (Object.keys(SIZE) as SizeClass[]).find((size) => SIZE[size].w === w && SIZE[size].h === h);
      const look = lookOfType(type)!;
      const sizes = sizesOf(look, props);
      return {
        isWord: isWordLook(look),
        sizes: own ? [own, ...sizes.filter((size) => size !== own)] : sizes,
      };
    }),
  );
  return [
    ...header.map((item) => ({ ...item, y: 0 })),
    ...panes.map((item, i) => {
      const { x, y, w, h } = places[i];
      return { ...item, x, y: y + top, w, h };
    }),
  ];
}
