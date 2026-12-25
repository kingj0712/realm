// The other way in: from a look to what it could show. Pure.
import type { House, Thing } from '../../house';
import { LOOKS, looksFor, offersOf, type Look, type Offer, type Purpose } from '../looks';
import { interestOf } from '../looks/about';
import { TILE_BY_TYPE } from '../tileRegistry';

const PURPOSES: ReadonlyArray<{ value: Purpose; label: string }> = [
  // First, because a page begins with it. At the end, after sixty looks, nobody found it.
  { value: 'section', label: 'Sections' },
  { value: 'readings', label: 'Readings' },
  { value: 'states', label: 'States' },
  { value: 'controls', label: 'Controls' },
  { value: 'devices', label: 'Devices' },
  { value: 'lists', label: 'Lists' },
  { value: 'house', label: 'The house' },
  { value: 'page', label: 'The page' },
];

export interface Shelf {
  title: string;
  looks: Look[];
}

// By what they are for, or what fits the words.
export function shelves(query: string): Shelf[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const has = (look: Look, title: string) => {
    const { name, description } = TILE_BY_TYPE[look.type];
    const text = `${look.name} ${name} ${description} ${title}`.toLowerCase();
    return words.every((word) => text.includes(word));
  };
  return PURPOSES.map(({ value, label }) => ({
    title: label,
    looks: LOOKS.filter((look) => look.purpose === value && has(look, label)),
  })).filter((shelf) => shelf.looks.length > 0);
}

export interface Stock {
  // It finds what it needs by itself, or it needs nothing.
  ready?: Offer;
  // What it could be about, best first.
  offers: Offer[];
}

// About one thing and nothing beside it. Then it can be about every single one that fits,
// and that is a list of the house and not of guesses (choiceRows in tree.ts).
export const isOne = (look: Look): boolean =>
  look.main !== undefined && look.slots.length === 0 && !look.members && !look.compose;

// The best few to begin with.
const MOST_BEST = 5;
export function bestFor(look: Look, house: House): Thing[] {
  return [...house.things.values()]
    .flatMap((thing) => {
      const offer = thing.reported && !thing.category ? looksFor(thing, house, [look])[0] : undefined;
      return offer?.main === thing ? [{ thing, score: offer.score + interestOf(thing) }] : [];
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, MOST_BEST)
    .map(({ thing }) => thing);
}

const known = new WeakMap<House, Map<Look, Stock>>();

export function stockOf(look: Look, house: House): Stock {
  let ofHouse = known.get(house);
  if (!ofHouse) known.set(house, (ofHouse = new Map()));
  let stock = ofHouse.get(look);
  if (!stock) {
    const all = isOne(look) ? [] : offersOf(look, house);
    stock = {
      ready: all.find((offer) => offer.isWhole) ?? plain(look),
      offers: all.filter((offer) => !offer.isWhole),
    };
    ofHouse.set(look, stock);
  }
  return stock;
}

// A header, a radar map, a digest: nothing in the house has to do with them.
function plain(look: Look): Offer | undefined {
  if (look.purpose !== 'page' && look.purpose !== 'section') return undefined;
  const { defaultProps } = TILE_BY_TYPE[look.type];
  return { look, props: structuredClone(defaultProps), parts: [], size: look.sizes[0], score: 1 };
}

// With nothing in it yet. The pane says what it waits for, and the settings are where
// that is chosen.
export function emptyOffer(look: Look): Offer {
  const { schema, defaultProps } = TILE_BY_TYPE[look.type];
  const needed = Object.keys(schema).filter((prop) => !schema[prop].optional);
  const lists = needed.filter((prop) => schema[prop].kind === 'rows');
  const entities = needed.filter((prop) => schema[prop].kind === 'entity');
  const props = {
    ...(defaultProps.icon != null && { icon: defaultProps.icon }),
    ...(lists.length > 0 && { label: look.name }),
    ...Object.fromEntries(lists.map((prop) => [prop, []])),
    ...Object.fromEntries(entities.map((prop) => [prop, ''])),
  };
  return { look, props, parts: [], size: look.sizes[0], score: 0 };
}
