// A section before it is on the page: what could be in it, what is, and the way from there
// to panes with positions. Pure.
import { lowerFirst } from '../../format/text';
import type { House, Thing } from '../../house';
import { HEADER_TYPE } from '../../layout/sections';
import { findEntityIds } from '../entityRemap';
import { sizesOf } from '../looks';
import type { Look, Props } from '../looks';
import { classIs, deviceOf, isHazard } from '../looks/about';
import { labelsFor } from '../looks/labels';
import { SIZE, type LayoutItem, type SizeClass } from '../types';
import { packSection } from './pack';

export interface PlannedPane {
  // The same for the same pane every time the section is planned: for a list with ticks.
  id: string;
  look: Look;
  props: Props;
  // Best first.
  sizes: readonly SizeClass[];
  isWord: boolean;
  // What to call it in that list.
  name: string;
  checked: boolean;
}

export interface SectionPlan {
  id: string;
  title: string;
  // Not on the page as a whole: what is in no room, in a house that has rooms. What is
  // checked in it stays, for when somebody wants it after all.
  checked: boolean;
  // One more on a tab whose others are: nothing is missing without it.
  isExtra?: boolean;
  // The checked ones in the order they get, then the rest.
  panes: PlannedPane[];
}

// The looks that say a word and no more, for the packing.
const WORDS: ReadonlySet<string> = new Set(['status', 'alarm', 'toggle', 'button', 'scene', 'person']);
export const isWordLook = ({ id }: Look): boolean => WORDS.has(id);

// More than this is not looked at, it is searched (docs/design/editor.md section 5).
export const MOST_CHECKED = 8;

export function plannedPane(
  look: Look,
  props: Props,
  name: string,
  sizes: readonly SizeClass[] = sizesOf(look, props),
): PlannedPane {
  const about = findEntityIds(props);
  const id = [look.id, ...about.slice(0, 3)].join(' ');
  return { id, look, props, sizes, isWord: isWordLook(look), name, checked: true };
}

// The same pane, small when there is room for a small one.
export const smallFirst = (pane: PlannedPane): PlannedPane =>
  pane.sizes.includes('S') ? { ...pane, sizes: ['S', ...pane.sizes.filter((s) => s !== 'S')] } : pane;

// How many of the spare panes make the section come out best. A pane that has to stretch
// over the page alone gets company, and a band that is closed is left alone.
export function chooseChecked(must: readonly PlannedPane[], spare: readonly PlannedPane[]): PlannedPane[] {
  const first = must.slice(0, MOST_CHECKED);
  const room = Math.min(spare.length, MOST_CHECKED - first.length);
  let best = first;
  let least = first.length > 0 ? packSection(first).cost : Infinity;
  for (let n = 1; n <= room; n++) {
    const panes = [...first, ...spare.slice(0, n)];
    const { cost } = packSection(panes);
    if (cost < least) [best, least] = [panes, cost];
  }
  return best;
}

export const headerItem = (title: string, y: number, id: string): LayoutItem => ({
  id,
  type: HEADER_TYPE,
  x: 0,
  y,
  ...SIZE.HEADER,
  props: { text: title, accent: 'default' },
});

// The header and the panes that are checked, from row 0. Nothing at all when none is.
export function layOutSection(
  { title, panes, checked: isWanted }: SectionPlan,
  makeId: () => string,
): LayoutItem[] {
  const checked = isWanted ? panes.filter((pane) => pane.checked) : [];
  if (checked.length === 0) return [];
  const packed = packSection(checked);
  return [
    headerItem(title, 0, makeId()),
    ...checked.map(({ look, props }, i): LayoutItem => {
      const { x, y, w, h } = packed.panes[i];
      return { id: makeId(), type: look.type, x, y: y + SIZE.HEADER.h, w, h, props: structuredClone(props) };
    }),
  ];
}

// Several of them, one under the other.
export function layOutSections(plans: readonly SectionPlan[], makeId: () => string): LayoutItem[] {
  let y = 0;
  return plans.flatMap((plan) => {
    const items = layOutSection(plan, makeId).map((item) => ({ ...item, y: item.y + y }));
    y = items.reduce((bottom, item) => Math.max(bottom, item.y + item.h), y);
    return items;
  });
}

export const thingsIn = (props: Props, house: House): Thing[] =>
  findEntityIds(props).flatMap((id) => house.things.get(id) ?? []);

// A NAS that watches itself is no detector: "NAS, Clear" says that there is no NAS in the
// air. So it is "NAS security".
export function guardedName(thing: Thing, house: House): string | undefined {
  const device = deviceOf(thing, house);
  if (!device || thing.itself || !classIs(thing, 'safety')) return undefined;
  const what = thing.short.replace(/\s+(status|state)$/i, '');
  return what ? `${device.name} ${lowerFirst(what)}` : undefined;
}

const DETECTS: Record<string, string> = { smoke: 'smoke', carbon_monoxide: 'CO', gas: 'gas' };

// Names for a list of things from all over the house. They say where, so it is mostly the
// name of the device.
export function namesInHouse(things: readonly Thing[], house: House): string[] {
  return labelsFor(things, {
    nameOf: (t) => {
      const name = guardedName(t, house) ?? deviceOf(t, house)?.name ?? t.name;
      const area = house.areas.find((a) => a.id === t.areaId)?.name;
      if (!area) return name;
      // Every detector is called detector. What it found and where is the news.
      const detects = isHazard(t) && DETECTS[t.deviceClass ?? ''];
      if (detects) return `${area} ${detects}`;
      // "Window" says nothing when there are twenty of them.
      const isBare = !name.includes(' ') && !name.toLowerCase().includes(area.toLowerCase());
      return isBare ? `${area} ${lowerFirst(name)}` : name;
    },
  });
}
