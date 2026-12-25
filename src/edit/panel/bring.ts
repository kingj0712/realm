// From the panel onto the page: what a thing, a device or a room becomes there, what it is
// called on the way, and putting it down, by a drag or by a press alike.
import { EMPTY_HOUSE, type Area, type Device, type House, type Thing } from '../../house';
import { mdiFloorPlan, mdiPageLayoutHeader } from '@mdi/js';
import { uid } from '../../hass/uid';
import { CANONICAL_COLS } from '../../layout/grid';
import { sectionOf, sectionsOf } from '../../layout/sections';
import { activeTabOf, getDashboardStore } from '../../state';
import { say, setCanvas } from '../canvas/canvasStore';
import { edgeAfterSelected, nameOfPane, placeNext, placePane, placeSection } from '../canvas/commands';
import type { DropPlace } from '../canvas/externalDrag';
import { findEntityIds } from '../entityRemap';
import { ICON_LIBRARY, resolveIcon } from '../iconLookup';
import {
  dropOn,
  firstLook,
  iconFor,
  lookById,
  looksFor,
  lookOfType,
  specOf,
  type Offer,
  type Pane,
  type Props,
} from '../looks';
import { buildSection, layOutSection, nameInRoom, type SectionPlan } from '../sections';
import type { LayoutItem } from '../types';
import { ourIcon } from '../looks/scales';
import { stockOf } from './stock';

export type Subject = Thing | Device | Area;
const isArea = (subject: Subject): subject is Area => 'devices' in subject;
const isDevice = (subject: Subject): subject is Device => 'things' in subject && !isArea(subject);

export type Bring =
  | { kind: 'section'; label: string; icon: string; w: number; h: number; plan: SectionPlan; panes: number }
  | { kind: 'pane'; label: string; icon: string; w: number; h: number; offer: Offer };

const countOf = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

// "7 sensors", or null when there is only the one.
function membersText(props: Props, house: House): string | null {
  const ids = [...new Set(findEntityIds(props))];
  if (ids.length < 2) return null;
  const isSensors = ids.every((id) => /^(binary_)?sensor$/.test(house.things.get(id)?.domain ?? ''));
  return isSensors ? countOf(ids.length, 'sensor') : countOf(ids.length, 'entity', 'entities');
}

export const sayOffer = (
  name: string,
  { look, props }: Pick<Offer, 'look' | 'props'>,
  house: House,
): string => [name, look.name, membersText(props, house)].filter(Boolean).join(', ');

export const bringOffer = (offer: Offer, name: string, house: House): Bring => {
  const { w, h } = specOf(offer);
  const icon = resolveIcon(offer.props.icon as string | undefined) ?? ICON_LIBRARY.mdiViewDashboard;
  return { kind: 'pane', label: sayOffer(name, offer, house), icon, w, h, offer };
};

// What it becomes when it is let go of. Null when there is nothing to show of it.
export function bringOf(subject: Subject, house: House): Bring | null {
  if (isArea(subject)) {
    const plan = buildSection(subject, house);
    const items = layOutSection(plan, uid);
    if (items.length === 0) return null;
    const h = Math.max(...items.map((item) => item.y + item.h));
    const panes = items.length - 1;
    return {
      kind: 'section',
      label: `${subject.name}, ${countOf(panes, 'pane')}`,
      // Its own of Home Assistant. A sofa for every room was wrong for all but one.
      icon: ICON_LIBRARY[ourIcon(subject.icon) ?? ''] ?? mdiFloorPlan,
      w: CANONICAL_COLS,
      h,
      plan,
      panes,
    };
  }
  const offer = firstLook(subject, house);
  return offer ? bringOffer(offer, subject.name, house) : null;
}

// A title for what comes under it. Its name is asked for as soon as it stands there.
export function bringTitle(): Bring {
  const { ready } = stockOf(lookById('header')!, EMPTY_HOUSE);
  const { w, h } = specOf(ready!);
  return { kind: 'pane', label: 'New section', icon: mdiPageLayoutHeader, w, h, offer: ready! };
}

// ---- names ------------------------------------------------------------------------------

// "Basement humidity" is "Humidity" in the section Basement, and in no other.
export function namedFor(offer: Offer, sectionTitle: string, house: House): Offer {
  const area = house.areas.find((a) => a.id === offer.main?.areaId);
  if (!area || area.name.toLowerCase() !== sectionTitle.trim().toLowerCase()) return offer;
  return { ...offer, props: nameInRoom(offer, area, house).props };
}

const openItems = (): LayoutItem[] => activeTabOf(getDashboardStore().getState().history.present).items;

// The title over the row a pane lands on. A new row at the top of a header belongs to the
// section above it.
function titleAt(items: readonly LayoutItem[], row: number, isNewRow: boolean): string {
  const over = sectionsOf(items)
    .filter((s) => (isNewRow ? s.top < row : s.top <= row))
    .at(-1);
  const text = over?.header?.props.text;
  return typeof text === 'string' ? text : '';
}

// ---- putting it down ----------------------------------------------------------------------

// Can this pane show it: "Use here". Of a device the thing that suits the pane best.
export function takenBy(pane: Pane, subject: Subject, house: House): Props | null {
  if (isArea(subject)) return null;
  if (!isDevice(subject)) return dropOn(pane, subject, house);
  const look = lookOfType(pane.type);
  const main = look && looksFor(subject, house, [look])[0]?.main;
  for (const thing of main ? [main] : subject.things.filter((t) => !t.category)) {
    const props = dropOn(pane, thing, house);
    if (props) return props;
  }
  return null;
}

// Where the pointer let go of it.
export function putAt(bring: Bring, subject: Subject | null, place: DropPlace, house: House): void {
  if (place.kind === 'section') {
    if (bring.kind === 'section') placeSection(layOutSection(bring.plan, uid), place.before);
    return;
  }
  if (bring.kind !== 'pane') return;
  const { actions } = getDashboardStore().getState();
  if (place.kind === 'pane') {
    const item = openItems().find((it) => it.id === place.id);
    const props = item && subject && takenBy(item, subject, house);
    if (!props) return;
    actions.updateTile(place.id, { props }, `use:${place.id}:${uid()}`);
    actions.selectTile(place.id);
    return;
  }
  const { landing } = place;
  const title = titleAt(
    openItems(),
    landing.kind === 'row' ? landing.y : landing.rects[0].y,
    landing.kind === 'row',
  );
  placePane(specOf(namedFor(bring.offer, title, house)), landing);
}

// The rest of a device or a room, out of the settings of what is there of it. That stays
// selected: its settings are where the next one is.
export function putBeside(bring: Bring, house: House): void {
  const { actions, selectedIds } = getDashboardStore().getState();
  const made = putNext(bring, house);
  actions.selectTiles(selectedIds);
  if (!made) return;
  // The page shows both, where the panel leaves room for them.
  setCanvas({ beside: made });
  const [first] = selectedIds;
  say(`${nameOfPane(made)} added${first ? ` after ${nameOfPane(first)}` : ''}`);
}

// The same without a pointer: after what is selected. The keyboard stays in the list.
// Gives back the id of the pane.
export function putNext(bring: Bring, house: House): string | null {
  if (bring.kind === 'section') {
    placeSection(layOutSection(bring.plan, uid), edgeAfterSelected(), true);
    return null;
  }
  const items = openItems();
  const sections = sectionsOf(items);
  const last = getDashboardStore().getState().selectedIds.at(-1);
  const section = (last && sectionOf(sections, last)) || sections.at(-1);
  const text = section?.header?.props.text;
  return placeNext(specOf(namedFor(bring.offer, typeof text === 'string' ? text : '', house)), true);
}

// ---- what a row of the tree says ------------------------------------------------------------

const leads = new WeakMap<House, Map<string, Thing | undefined>>();
// The thing on a device that its row shows the state of: what its pane would be about.
export function leadOf(device: Device, house: House): Thing | undefined {
  let known = leads.get(house);
  if (!known) leads.set(house, (known = new Map()));
  if (!known.has(device.id)) known.set(device.id, firstLook(device, house)?.main ?? device.things[0]);
  return known.get(device.id);
}

export function iconOf(subject: Thing | Device, house: House): string {
  const thing = isDevice(subject) ? leadOf(subject, house) : (subject as Thing);
  return thing ? iconFor(thing) : 'mdiInformationOutline';
}

// Where a thing is from, seen from the one the pane is about.
export function fromOf(thing: Thing, main: Thing | undefined, house: House): string {
  if (main?.deviceId && main.deviceId === thing.deviceId) return 'Same device';
  if (main?.areaId && main.areaId === thing.areaId) return 'Same room';
  return house.areas.find((area) => area.id === thing.areaId)?.name ?? 'Not in a room';
}
