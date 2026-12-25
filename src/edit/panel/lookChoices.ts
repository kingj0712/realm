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
import type { GridItem } from '../../layout/grid';
import type { LayoutItem } from '../types';
import { withLook } from './dress';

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
//
// And a look it has had since it was selected is always there, first of all. From three
// doors in a list to the first of them was one press, and then there was no list to press
// any more, with the names somebody had typed in it.
export function lookChoices(item: Item, house: House, kept?: Kept): LookChoice[] {
  const choices = ownChoices(item, house, kept);
  const known = new Set(choices.map(({ look }) => look.type));
  const before = Object.keys(kept?.was ?? {}).flatMap((type): LookChoice[] => {
    const look = lookOfType(type);
    const to = look && !known.has(type) ? carry(item, look, house, kept) : null;
    return look && to ? [{ look, to }] : [];
  });
  return [...before.reverse(), ...choices];
}

function ownChoices(item: Item, house: House, kept?: Kept): LookChoice[] {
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

// What the last switches could not take along, for as long as it is the same pane, and the
// page as it was in each of its looks.
interface Held {
  id: string;
  kept: Kept;
  pages: Partial<Record<string, readonly LayoutItem[]>>;
  // As the last switch left it. When it is another one now, somebody has moved something,
  // and the pages from before that would take it back.
  left: readonly LayoutItem[];
}
let held: Held | null = null;
export const keptOf = (id: string): Kept | undefined => (held?.id === id ? held.kept : undefined);

const sameRects = (a: readonly GridItem[], b: readonly GridItem[]): boolean => {
  const others = new Map(b.map((it) => [it.id, it]));
  return (
    a.length === b.length &&
    a.every((it) => {
      const other = others.get(it.id);
      return other && it.x === other.x && it.y === other.y && it.w === other.w && it.h === other.h;
    })
  );
};

// The open tab with the pane in that look. Remembers how to go back.
export function switched(items: LayoutItem[], item: LayoutItem, to: Carried): LayoutItem[] {
  const pages = held?.id === item.id && sameRects(items, held.left) ? held.pages : {};
  const next = withLook(items, item, to, pages[to.type]);
  held = { id: item.id, kept: to.kept, pages: { ...pages, [item.type]: items }, left: next };
  return next;
}
