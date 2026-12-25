// The templates with the devices of this house in them, for the window that offers them and
// for a tab that is still full of samples. Pure.
import { isSampled, sampleHouse, type House } from '../../house';
import { HEADER_TYPE } from '../../layout/sections';
import { findEntityIds } from '../entityRemap';
import { mainOf } from '../looks';
import { SAMPLE_LAYOUTS, type SampleLayout } from '../sampleLayouts';
import { fitTemplate } from '../sections';
import { TILE_BY_TYPE } from '../tileRegistry';
import type { LayoutItem } from '../types';

export interface FittedTemplate extends Pick<SampleLayout, 'id' | 'name' | 'description'> {
  items: LayoutItem[];
  // Null for the samples themselves: nothing was looked for.
  found: { panes: number; of: number } | null;
  // What the panes are about that this house has nothing for.
  left: string[];
}

function subjectOf(item: LayoutItem, sample: House): string {
  const { label } = item.props;
  if (typeof label === 'string' && label) return label;
  return mainOf(item, sample)?.name ?? TILE_BY_TYPE[item.type]?.name ?? item.type;
}

export function leftOut(before: readonly LayoutItem[], after: readonly LayoutItem[]): string[] {
  const stays = new Set(after.map((item) => item.id));
  const sample = sampleHouse();
  const gone = before.filter((item) => !stays.has(item.id) && item.type !== HEADER_TYPE);
  return [...new Set(gone.map((item) => subjectOf(item, sample)))];
}

// Templates by the house they were made for: opening the window again costs nothing.
const made = new WeakMap<House, FittedTemplate[]>();

export function templatesFor(house: House): FittedTemplate[] {
  const known = made.get(house);
  if (known) return known;
  const all = SAMPLE_LAYOUTS.map(({ id, name, description, build }): FittedTemplate => {
    const items = build();
    if (isSampled(house)) return { id, name, description, items, found: null, left: [] };
    const fit = fitTemplate(items, house);
    return {
      id,
      name,
      description,
      items: fit.items,
      found: { panes: fit.found, of: fit.total },
      left: leftOut(items, fit.items),
    };
  });
  made.set(house, all);
  return all;
}

// A tab that is still the demo: half of its panes or more are about a device of the sample
// house that this one does not have. One pane like that in a dashboard of one's own is no
// reason for an offer that changes the whole page.
export function isStillSamples(
  items: readonly LayoutItem[],
  isHiddenSample: (id: string) => boolean,
): boolean {
  const panes = items.filter((item) => findEntityIds(item.props).length > 0);
  const samples = panes.filter((item) => findEntityIds(item.props).every(isHiddenSample));
  return samples.length >= 3 && samples.length * 2 >= panes.length;
}
