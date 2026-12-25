// From a thing or a device to a pane: which looks it can have, the best one first, and
// what goes in each place. Pure.
import type { Device, House, Thing } from '../../house';
import type { NewTileSpec } from '../../state/dashboardStore';
import { SIZE, type SizeClass } from '../types';
import { classIs, deviceOf, interestOf, isA } from './about';
import { labelsFor, mixOf } from './labels';
import { iconFor } from './scales';
import { LOOKS } from './table';
import type { Filled, Look, Offer, Part, Props, Slot } from './types';

export const sizesOf = (look: Look, props: Props): readonly SizeClass[] =>
  look.sizesFor?.(props) ?? look.sizes;

// The device, and the parts it is made of: a power strip is its outlets.
export function thingsOfDevice(device: Device, house: House): readonly Thing[] {
  const parts = house.devices.filter((other) => other.parentId === device.id);
  return parts.length === 0 ? device.things : [...device.things, ...parts.flatMap((part) => part.things)];
}

function highest<T>(items: readonly T[], score: (item: T) => number): T | undefined {
  let best: T | undefined;
  let top = 0;
  for (const item of items) {
    const points = score(item);
    if (points > top) [best, top] = [item, points];
  }
  return best;
}

// ---- the places beside the main entity -----------------------------------------------

// Who could stand there, the device before the room.
function around(slot: Slot, main: Thing, house: House): ReadonlyArray<readonly Thing[]> {
  const device = deviceOf(main, house);
  const area = main.areaId ? house.areas.find((a) => a.id === main.areaId) : undefined;
  return [
    ...(device ? [thingsOfDevice(device, house)] : [[main]]),
    ...(slot.from !== 'device' && area ? [area.things] : []),
    ...(slot.from === 'house' ? [[...house.things.values()]] : []),
  ];
}

// Everything that fits a place, best first: what the inspector offers for it.
export function optionsFor(slot: Slot, main: Thing, house: House): Thing[] {
  const seen = new Set<string>();
  return around(slot, main, house).flatMap((things) =>
    things
      .map((thing) => ({ thing, points: slot.match(thing, house, main) * (thing.reported ? 1 : 0.5) }))
      .filter(({ thing, points }) => points > 0 && !seen.has(thing.id) && seen.add(thing.id))
      .sort((a, b) => b.points - a.points)
      .map(({ thing }) => thing),
  );
}

export function partsFor(look: Look, main: Thing, house: House): Part[] {
  const taken = new Set<string>();
  const parts: Part[] = [];
  for (const slot of look.slots) {
    // The main entity is not also its own battery. In one look it is one of the figures
    // as well: a speed test is about its download.
    const thing = optionsFor(slot, main, house).find(
      ({ id }) => !taken.has(id) && (id !== main.id || slot.role === look.mainRole),
    );
    if (!thing) continue;
    taken.add(thing.id);
    parts.push({ slot, thing });
  }
  return parts;
}

// ---- a look for one entity ---------------------------------------------------------------

// Null when a place it cannot do without stays empty.
export function fillLook(look: Look, main: Thing, house: House): Filled | null {
  if (!look.mainProp) return null;
  const parts = partsFor(look, main, house);
  if (look.needs?.some((prop) => !parts.some((part) => part.slot.prop === prop))) return null;
  const device = deviceOf(main, house);
  const props: Props = {
    [look.mainProp]: main.id,
    icon: look.icon ?? iconFor(main),
    ...(look.named && { label: device?.name ?? main.name }),
    ...look.props?.(main, house),
    ...Object.fromEntries(parts.map(({ slot, thing }) => [slot.prop, thing.id])),
  };
  return { props, main, parts };
}

function offer(look: Look, filled: Filled, score: number): Offer {
  return { ...filled, look, score, size: sizesOf(look, filled.props)[0] };
}

// ---- lists ---------------------------------------------------------------------------------

// A list of things under one name.
export function fillList(
  look: Look,
  things: readonly Thing[],
  label: string,
  house: House,
  {
    icon = look.icon ?? iconFor(things[0]),
    labels = labelsFor(things, { figures: look.id === 'readings' }),
  } = {},
): Filled {
  const { prop, entry } = look.members!;
  return {
    props: { label, icon, [prop]: things.map((thing, i) => entry(thing, labels[i], house)) },
    parts: [],
  };
}

export function listOfDevice(look: Look, device: Device, house: House): Filled | null {
  const { members, slots } = look;
  if (!members) return null;
  // The outlets only when the strip itself has nothing to say.
  for (const things of [device.things, thingsOfDevice(device, house)]) {
    const fitting = things.filter((thing) => members.match(thing, house) > 0);
    const own = fitting.filter((thing) => !thing.category);
    // A printer has nothing but diagnostics, and its toner is what somebody wants to see.
    let rows = own.length > 0 ? own : fitting;
    if (look.id === 'readings') {
      // The wind has a pane of its own, and nobody reads a voltage for pleasure.
      const least = own.length > 0 ? 1 : 0.35;
      rows = mixOf(
        rows.filter((t) => interestOf(t) >= least && !classIs(t, 'wind_direction')),
        members.most,
      );
    }
    rows = rows.slice(0, members.most);
    if (rows.length < 2) continue;
    const filled = fillList(look, rows, device.name, house);
    for (const slot of slots) {
      const thing = highest(things, (t) => slot.match(t, house));
      if (!thing) continue;
      filled.props[slot.prop] = thing.id;
      filled.parts.push({ slot, thing });
    }
    return filled;
  }
  return null;
}

// ---- what somebody dropped -------------------------------------------------------------------

const isDevice = (subject: Thing | Device): subject is Device => 'things' in subject;

// The fine dust of a purifier belongs in the pane of the purifier. It is offered, and
// never the first: somebody who drops one number wants a number.
const SECOND = 44;

function offersForThing(thing: Thing, house: House, looks: readonly Look[]): Offer[] {
  const device = deviceOf(thing, house);
  return looks.flatMap((look) => {
    if (!look.main) return [];
    if (look.main(thing, house) > 0) {
      const filled = fillLook(look, thing, house);
      const score = filled ? look.fits(thing, filled.parts.length, false, house) : 0;
      return score > 0 ? [offer(look, filled!, score)] : [];
    }
    if (!device || !look.slots.some((slot) => slot.from === 'device' && slot.match(thing, house) > 0)) {
      return [];
    }
    const main = highest(device.things, (t) => look.main!(t, house));
    const filled = main && fillLook(look, main, house);
    if (!filled?.parts.some((part) => part.thing === thing)) return [];
    return [offer(look, filled, Math.min(SECOND, look.fits(main!, filled.parts.length, false, house)))];
  });
}

// Which of the entities of a device a look would be about.
const leads = (look: Look, thing: Thing, device: Device, house: House): number => {
  const match = look.main!(thing, house);
  if (match <= 0) return 0;
  const apart = thing.category === 'config' ? 0.1 : thing.category === 'diagnostic' ? 0.4 : 1;
  return (
    (match * 10 + (thing.itself ? 5 : 0) + interestOf(thing)) *
    apart *
    (thing.reported ? 1 : 0.5) *
    (thing.deviceId === device.id ? 1 : 0.5)
  );
};

function offersForDevice(device: Device, house: House, looks: readonly Look[]): Offer[] {
  const things = thingsOfDevice(device, house);
  const onlyApart = things.every((thing) => thing.category);
  return looks.flatMap((look) => {
    if (!look.main) {
      const list = listOfDevice(look, device, house);
      if (list) {
        const rows = list.props[look.members!.prop] as unknown[];
        let score = look.fits(things[0], rows.length, true, house);
        // Both of what a room is asked for. Then it is no longer a motion detector.
        if (
          look.id === 'readings' &&
          ['temperature', 'humidity'].every((c) => things.some((t) => !t.category && classIs(t, c)))
        )
          score += 10;
        return score > 0 ? [offer(look, list, score)] : [];
      }
      // About several things at once, and this device has them all.
      const props = look.id === 'energy' ? look.compose?.(things, house) : null;
      if (!props) return [];
      const filled = { props: { label: device.name, icon: look.icon, ...props }, parts: [] };
      return [offer(look, filled, look.fits(things[0], 0, true, house))];
    }
    const main = highest(things, (thing) => leads(look, thing, device, house));
    const filled = main && fillLook(look, main, house);
    if (!filled) return [];
    // A setting or a diagnosis is only offered as part of something, or when the device
    // has nothing else.
    if (main.category && !onlyApart && filled.parts.length === 0) return [];
    // The pane is about the device, whatever the entity in the middle of it is called.
    if (!main.itself && filled.props.label === undefined) filled.props.label = device.name;
    const score = look.fits(main, filled.parts.length, true, house);
    // One outlet is not the power strip.
    return score > 0 ? [offer(look, filled, main.deviceId === device.id ? score : score / 2)] : [];
  });
}

// Every look this can have, the first guess first. A device gives panes about the device,
// an entity panes about itself.
export function looksFor(subject: Thing | Device, house: House, looks: readonly Look[] = LOOKS): Offer[] {
  const offers = isDevice(subject)
    ? offersForDevice(subject, house, looks)
    : offersForThing(subject, house, looks);
  return offers.sort((a, b) => b.score - a.score);
}

// The other way round, for the gallery: what there is in the house for one look, best
// first. A pane about several things at once, or about none, comes ready made.
export function offersOf(look: Look, house: House): Offer[] {
  const label = look.name;
  const people = look.id === 'people' ? [...house.things.values()].filter((t) => isA(t, 'person')) : [];
  const ready =
    people.length > 0
      ? fillList(look, people, label, house).props
      : look.compose?.([...house.things.values()], house);
  const whole = ready
    ? [{ ...offer(look, { props: { label, icon: look.icon, ...ready }, parts: [] }, 200), isWhole: true }]
    : [];
  const devices = house.devices.flatMap((device) => looksFor(device, house, [look]));
  // Then every entity it can be about that is not in there yet. A pane about a whole
  // machine once per machine: a hybrid is one car, with its battery and with its tank.
  const isWhole = look.slots.some((slot) => slot.from === 'device');
  const taken = new Set(devices.flatMap((o) => [o.main?.id, isWhole ? o.main?.deviceId : undefined]));
  const things = [...house.things.values()].flatMap((thing) =>
    taken.has(thing.id) || (thing.deviceId && taken.has(thing.deviceId))
      ? []
      : looksFor(thing, house, [look]).filter((o) => o.main === thing),
  );
  return [...whole, ...[...devices, ...things].sort((a, b) => b.score - a.score)];
}

export const firstLook = (subject: Thing | Device, house: House): Offer | undefined =>
  looksFor(subject, house)[0];

// For the store: the pane at its size.
export function specOf({ look, props, size }: Pick<Offer, 'look' | 'props' | 'size'>): NewTileSpec {
  return { type: look.type, ...SIZE[size], props: structuredClone(props) };
}
