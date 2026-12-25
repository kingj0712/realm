// The looks a pane can be switched to, each with the pane it would be. Pure.
import type { House, Thing } from '../../house';
import {
  alsoOnDevice,
  carry,
  looksFor,
  looksForPane,
  lookOfType,
  mainOf,
  type Carried,
  type Kept,
  type Look,
} from '../looks';
import { interestOf, isBattery } from '../looks/about';
import type { LayoutItem } from '../types';

export interface LookChoice {
  look: Look;
  // Null: it is the one the pane has.
  to: Carried | null;
  // What it would be about, when that is something else on the same device.
  about?: Thing;
}

type Item = Pick<LayoutItem, 'type' | 'props' | 'w' | 'h'>;

// Of a device with forty entities nobody wants to see forty dials.
const MOST_OTHERS = 2;
const MOST_LOOKS_OF_OTHER = 4;

// Notes to self: somebody drops the sump pump and gets its high water alarm. The dial they
// want is one of the pit level, which this pane is not about. To them it is about the pump
// all the same, so the looks of what else stands on the device come after its own.
export function lookChoices(item: Item, house: House, kept?: Kept): LookChoice[] {
  const own = lookOfType(item.type);
  if (!own) return [];
  const main = mainOf(item, house);
  const choices = looksForPane(item, house).flatMap((look): LookChoice[] => {
    if (look === own) return [{ look, to: null }];
    const to = carry(item, look, house, kept);
    return to ? [{ look, to }] : [];
  });
  // A list or a machine has them in it already.
  if (own.members || own.slots.length > 0) return choices;
  const known = new Set(choices.map(({ look }) => look));
  const all = alsoOnDevice(item, house).filter((thing) => !thing.category && thing.reported);
  // The spare battery of a pump is not what somebody wants a dial of, unless it is all
  // there is.
  const better = all.filter((thing) => !isBattery(thing));
  const others = (better.length > 0 ? better : all)
    .sort((a, b) => interestOf(b) - interestOf(a))
    .slice(0, MOST_OTHERS);
  for (const other of others) {
    let left = MOST_LOOKS_OF_OTHER;
    for (const { look } of looksFor(other, house)) {
      if (left === 0) break;
      if (known.has(look) || look.slots.length > 0) continue;
      const to = carry(item, look, house, kept);
      const about = to && mainOf(to, house);
      if (!to || about !== other) continue;
      known.add(look);
      choices.push({ look, to, about: about === main ? undefined : about });
      left--;
    }
  }
  return choices;
}

// What the last switches could not take along, for as long as it is the same pane.
let held: { id: string; kept: Kept } | null = null;
export const keptOf = (id: string): Kept | undefined => (held?.id === id ? held.kept : undefined);
export const holdOn = (id: string, kept: Kept): void => {
  held = { id, kept };
};
