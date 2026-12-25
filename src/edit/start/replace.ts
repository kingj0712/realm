// "Replace devices": what a tab is about that this house does not have, and the best thing
// here for each. For the samples of a template and for a dashboard that came from another
// house, of which nothing is known but the ids. Pure.
//
// Notes to self:
// - One row per device and not per entity. A pane is about one thing, and the rest of it
//   comes from the same device: whoever picks another car gets its lock and its charger as
//   well. Only in a list every row is a thing of its own.
// - A pane that finds everything by itself (energy, servers, the readings of a boiler) is a
//   row as a whole. Six rows for the parts of one drawing would be a form.
// - The pane keeps its look, its place and its size. Its name, its scale and its limits
//   were made for the other one, so they go with it (dropOn, the same as dropping it there).
import { sampleHouse, type House, type Thing } from '../../house';
import { findEntityIds, replaceEntityIds } from '../entityRemap';
import { dropOn, lookOfType, optionsFor, type Look, type Props } from '../looks';
import { fillWhole, likeness, likes, namesInHouse } from '../sections';
import { TILE_BY_TYPE } from '../tileRegistry';
import type { LayoutItem } from '../types';

export interface Stray {
  id: string;
  // What it was called there.
  name: string;
  // The panes it is in, by what they say.
  panes: string[];
  // The look of the one that is about it: "Tank". Not of a thing nobody here knows, whose
  // id is all there is to recognize it by.
  look?: string;
  // What could take its place, best first.
  offers: Thing[];
  // Whether something else would work there too.
  fits: (thing: Thing) => boolean;
  // The one of them that is probably meant. Left out when that would be a guess.
  best?: Thing;
}

// A pane that is filled as a whole, or can not be.
export interface StrayPane {
  // Of the pane.
  id: string;
  name: string;
  props: Props | null;
}

export interface Strays {
  things: Stray[];
  panes: StrayPane[];
}

const MOST_OFFERED = 4;

interface Place {
  look?: Look;
  item: LayoutItem;
  role: 'main' | 'row' | 'part';
  id: string;
  name?: string;
}

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;

// "sensor.sump_pit_level" is Sump pit level.
function wordsOfId(id: string): string {
  const words = id.slice(id.indexOf('.') + 1).replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

interface Entry {
  entityId?: unknown;
  label?: unknown;
  name?: unknown;
}
const rowsOf = (look: Look | undefined, props: Props): unknown[] => {
  const rows = look?.members && props[look.members.prop];
  return Array.isArray(rows) ? rows : [];
};

// Every place of a tab with something in it that is not here.
function placesIn(items: readonly LayoutItem[], isHere: (id: string) => boolean): Place[] {
  return items.flatMap((item) => {
    const look = lookOfType(item.type);
    const { props } = item;
    const gone = [...new Set(findEntityIds(props))].filter((id) => !isHere(id));
    const main = look?.mainProp && text(props[look.mainProp]);
    // The parts of a pane go where its main thing goes.
    if (main && gone.includes(main)) return [{ look, item, role: 'main', id: main, name: text(props.label) }];
    const rows = rowsOf(look, props) as Entry[];
    return gone.map((id): Place => {
      const row = rows.find((entry) => findEntityIds(entry).includes(id));
      return row
        ? { look, item, role: 'row', id, name: text(row.label) ?? text(row.name) }
        : { look, item, role: 'part', id };
    });
  });
}

// What an id says about what it measures: a dashboard from another house has nothing else.
const KINDS = (
  'temperature humidity battery power energy pressure illuminance motion occupancy door window smoke ' +
  'moisture carbon_monoxide carbon_dioxide'
).split(' ');
const kindIn = (id: string): string | undefined => KINDS.find((kind) => id.includes(kind));

// How much the names have in common. That it is a window says the kind already, so without
// that word: else every window here would be a little like the one that is gone.
function alikeTo(
  was: Thing | undefined,
  { id, name = '' }: Pick<Place, 'id' | 'name'>,
  thing: Thing,
): number {
  if (was) return likeness(was, thing);
  const bare = KINDS.reduce((text, kind) => text.replace(kind, ' '), id.slice(id.indexOf('.') + 1));
  return likeness({ id: bare, name }, thing);
}

const paneName = ({ type, props }: LayoutItem, sample: House): string => {
  const look = lookOfType(type);
  const main = look?.mainProp && text(props[look.mainProp]);
  return (
    text(props.label) ??
    (main ? sample.things.get(main)?.name : undefined) ??
    TILE_BY_TYPE[type]?.name ??
    type
  );
};

const beside = new WeakMap<Place, Thing[] | null>();
function offersBeside(place: Place, house: House): Thing[] | null {
  const known = beside.get(place);
  if (known !== undefined) return known;
  const { look, item, id } = place;
  const main = look?.mainProp && house.things.get(String(item.props[look.mainProp]));
  const slot = look?.slots.find((one) => item.props[one.prop] === id);
  const offers = main && slot ? optionsFor(slot, main, house) : null;
  beside.set(place, offers);
  return offers;
}

// 0 when it cannot stand there at all.
function pointsOf(place: Place, was: Thing | undefined, thing: Thing, house: House): number {
  const { look, role, id } = place;
  if (!thing.reported) return 0;
  // The rest of the pane is here: the robot, whose battery got another id. Then it is one of
  // what the panel would offer for that place, and never the battery of a remote.
  const near = role === 'part' && offersBeside(place, house);
  if (near) return near.includes(thing) ? 2 + (near.length - near.indexOf(thing)) / near.length : 0;
  const alike = alikeTo(was, place, thing);
  if (role === 'main' && look?.main) {
    if (was) return likes(look, was, thing, house);
    const kind = kindIn(id);
    if (
      thing.domain !== id.slice(0, id.indexOf('.')) ||
      (kind && thing.deviceClass && thing.deviceClass !== kind)
    )
      return 0;
    const points = likes(look, undefined, thing, house);
    return points > 0 ? points + alike * 4 + (kind && thing.deviceClass === kind ? 2.5 : 0) : 0;
  }
  const fits =
    role === 'row'
      ? look!.members!.match(thing, house) > 0 && !thing.category
      : look?.slots.some((slot) => slot.match(thing, house) > 0) || thing.domain === was?.domain;
  if (!fits) return 0;
  // Of a thing without a class nothing is known but its name.
  if (was && !was.deviceClass && role === 'part' && alike === 0) return 0;
  const [domain, kind] = was
    ? [was.domain, was.deviceClass]
    : [id.slice(0, id.indexOf('.')), kindIn(id) ?? thing.deviceClass];
  if (thing.domain !== domain || thing.deviceClass !== kind) return 0;
  return 1 + alike * 4;
}

export function straysIn(
  items: readonly LayoutItem[],
  house: House,
  isHere: (id: string) => boolean = (id) => house.things.has(id),
): Strays {
  const sample = sampleHouse();
  // Of another house nothing is known that could be looked for, so there it is by the parts.
  const panes = items.flatMap((item): StrayPane[] => {
    const ids = findEntityIds(item.props);
    if (ids.length === 0 || !ids.every((id) => !isHere(id) && sample.things.has(id))) return [];
    const props = fillWhole(item, house, sample);
    return props === undefined ? [] : [{ id: item.id, name: paneName(item, sample), props }];
  });
  const places = placesIn(
    items.filter((item) => !panes.some((pane) => pane.id === item.id)),
    isHere,
  );
  const byId = new Map<string, Place[]>();
  for (const place of places) byId.set(place.id, [...(byId.get(place.id) ?? []), place]);

  const rows = [...byId].map(([id, at]) => {
    const was = sample.things.get(id);
    // The main place says most about what it is.
    const lead = at.find((place) => place.role === 'main') ?? at[0];
    const scored = [...house.things.values()]
      .flatMap((thing) => {
        const points = pointsOf(lead, was, thing, house);
        return points > 0 ? [{ thing, points, alike: alikeTo(was, lead, thing) }] : [];
      })
      .sort((a, b) => b.points - a.points);
    return {
      id,
      name: lead.name ?? was?.name ?? wordsOfId(id),
      panes: [...new Set(at.map((place) => paneName(place.item, sample)))],
      fits: (thing: Thing) => pointsOf(lead, was, thing, house) > 0,
      look: was && lead.role === 'main' ? lead.look?.name : undefined,
      isKnown: was !== undefined,
      scored,
    };
  });

  // Each thing once, and the clearest pair first: else the first row takes the door that
  // another one is called after.
  const best = new Map<string, Thing>();
  const taken = new Set(items.flatMap((item) => findEntityIds(item.props)));
  const pairs = rows
    .flatMap((row) => row.scored.map((s) => ({ ...s, row, only: row.scored.length === 1 })))
    .sort((a, b) => b.points - a.points);
  for (const { row, thing, alike, only } of pairs) {
    if (best.has(row.id) || taken.has(thing.id)) continue;
    // From an unknown house the name has to say something, or it has to be the only one.
    if (!row.isKnown && alike < 0.3 && !only) continue;
    best.set(row.id, thing);
    taken.add(thing.id);
  }
  const things = rows.map(({ id, name, panes: inPanes, look, fits, scored }): Stray => {
    const first = best.get(id);
    const others = scored.map((s) => s.thing).filter((thing) => thing !== first);
    return {
      id,
      name,
      panes: inPanes,
      ...(look && { look }),
      offers: [...(first ? [first] : []), ...others].slice(0, MOST_OFFERED),
      fits,
      ...(first && { best: first }),
    };
  });
  return { things, panes };
}

// The new settings of every pane that changes, for the store's setTileProps.
export function withReplaced(
  items: readonly LayoutItem[],
  chosen: ReadonlyMap<string, Thing>,
  house: House,
): Record<string, Props> {
  const ids = Object.fromEntries([...chosen].map(([id, thing]) => [id, thing.id]));
  const out: Record<string, Props> = {};
  for (const item of items) {
    const { id, type, props } = item;
    if (!findEntityIds(props).some((one) => chosen.has(one))) continue;
    const look = lookOfType(type);
    const main = look?.mainProp && chosen.get(String(props[look.mainProp]));
    out[id] =
      (main && !look?.members && dropOn({ type, props }, main, house)) ||
      withRows(look, replaceEntityIds(props, ids) as Props, props, chosen, house);
  }
  return out;
}

// The rows of a list that are about something else now, under its name.
function withRows(
  look: Look | undefined,
  props: Props,
  before: Props,
  chosen: ReadonlyMap<string, Thing>,
  house: House,
): Props {
  const old = rowsOf(look, before);
  if (!look?.members || old.length === 0) return props;
  const things = old.map((row) => chosen.get(String((row as Entry | null)?.entityId)));
  const names = namesInHouse(
    things.filter((thing) => thing !== undefined),
    house,
  );
  const rows = rowsOf(look, props).map((row, i) => {
    const thing = things[i];
    return thing ? look.members!.entry(thing, names.shift()!, house) : row;
  });
  return { ...props, [look.members.prop]: rows };
}
