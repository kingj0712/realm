// What a room has that is not on the page yet, for the header of its section. Pure.
import type { House, Thing } from '../../house';
import { findEntityIds } from '../entityRemap';
import type { Offer } from '../looks';
import { buildSection } from '../sections';
import { thingsIn } from '../sections/plan';
import type { LayoutItem } from '../types';

export interface LeftInSection {
  // The first thing it shows.
  thing: Thing;
  name: string;
  offer: Offer;
}

// Empty when the section is not called after a room.
export function sectionLeft(
  header: Pick<LayoutItem, 'props'>,
  items: readonly Pick<LayoutItem, 'props'>[],
  house: House,
): LeftInSection[] {
  const title = String(header.props.text ?? '')
    .trim()
    .toLowerCase();
  const area = house.areas.find((one) => one.name.toLowerCase() === title);
  if (!area) return [];
  const used = new Set(findEntityIds(items.map((item) => item.props)));
  return buildSection(area, house).panes.flatMap(({ look, props, sizes, name }) => {
    const things = thingsIn(props, house);
    if (things.length === 0 || things.some((thing) => used.has(thing.id))) return [];
    return [{ thing: things[0], name, offer: { look, props, size: sizes[0], parts: [], score: 0 } }];
  });
}
