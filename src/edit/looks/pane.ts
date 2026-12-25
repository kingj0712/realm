// What the inspector knows about a pane that is on the page: what it is about, which
// places are empty, what is left on the device, and what a thing dropped on it does. Pure.
import type { House, Thing } from '../../house';
import { findEntityIds } from '../entityRemap';
import { deviceOf } from './about';
import { fillLook, looksFor, optionsFor, thingsOfDevice } from './fill';
import { labelsFor } from './labels';
import { lookOfType } from './table';
import type { Look, Pane, Props, Slot } from './types';

const idIn = (props: Props, prop: string | undefined): string | undefined => {
  const id = prop && props[prop];
  return typeof id === 'string' && id !== '' ? id : undefined;
};

export function membersOf(look: Look, props: Props): Array<{ entityId: string; label?: string }> {
  const list = look.members && props[look.members.prop];
  if (!Array.isArray(list)) return [];
  return list.flatMap((entry) => {
    if (typeof entry === 'string') return [{ entityId: entry }];
    // Out of a file that somebody has edited by hand.
    if (typeof entry !== 'object' || entry === null) return [];
    const { entityId, label, cells } = entry as {
      entityId?: string;
      label?: string;
      cells?: Array<{ entityId?: string } | null>;
    };
    const id = entityId ?? cells?.find((cell) => cell?.entityId)?.entityId;
    return id ? [{ entityId: id, label }] : [];
  });
}

// What a pane is about. Of a list, its first row. Undefined when that is not in the house
// (any more), or when the pane is about nothing in particular.
export function mainOf({ type, props }: Pane, house: House): Thing | undefined {
  const look = lookOfType(type);
  const id = look && (idIn(props, look.mainProp) ?? membersOf(look, props)[0]?.entityId);
  return id ? house.things.get(id) : undefined;
}

export interface Place {
  slot: Slot;
  // What stands there. The id also when it is not in the house, so that it can be shown.
  id?: string;
  thing?: Thing;
  // Where that came from: "From the same device".
  from?: 'device' | 'area' | 'elsewhere';
  // What could stand there, best first.
  options: Thing[];
}

// A row per place, filled or not.
export function placesOf(pane: Pane, house: House): Place[] {
  const look = lookOfType(pane.type);
  const main = mainOf(pane, house);
  return (look?.slots ?? []).map((slot) => {
    const id = idIn(pane.props, slot.prop);
    const thing = id ? house.things.get(id) : undefined;
    const from =
      thing &&
      (main?.deviceId && thing.deviceId === main.deviceId
        ? 'device'
        : main?.areaId && thing.areaId === main.areaId
          ? 'area'
          : 'elsewhere');
    return { slot, id, thing, from, options: main ? optionsFor(slot, main, house) : [] };
  });
}

// "Also on this device": everything on it that is not in the pane.
export function alsoOnDevice(pane: Pane, house: House): Thing[] {
  const main = mainOf(pane, house);
  const device = main && deviceOf(main, house);
  if (!device) return [];
  const used = new Set(findEntityIds(pane.props));
  return thingsOfDevice(device, house).filter(({ id }) => !used.has(id));
}

// The looks this pane can have, the best first and its own among them.
export function looksForPane(pane: Pane, house: House): Look[] {
  const own = lookOfType(pane.type);
  const main = mainOf(pane, house);
  if (!own || !main) return own ? [own] : [];
  const device = deviceOf(main, house);
  const about = looksFor(main, house);
  // Of the device only what puts several of its entities together. The other panes of it
  // would be about something else than this one.
  const whole = device ? looksFor(device, house).filter((o) => o.parts.length > 0 || o.look.members) : [];
  const offers = [...about, ...whole].sort((a, b) => b.score - a.score).map((o) => o.look);
  return [...new Set(offers.includes(own) ? offers : [own, ...offers])];
}

// Somebody dropped a thing on a pane: "Use here". The pane keeps its look and its size.
// Null when it has no use for it.
export function dropOn(pane: Pane, thing: Thing, house: House): Props | null {
  const look = lookOfType(pane.type);
  if (!look || findEntityIds(pane.props).includes(thing.id)) return null;
  if (look.members) {
    if (look.members.match(thing, house) <= 0) return null;
    const list = pane.props[look.members.prop];
    const before = membersOf(look, pane.props).flatMap(({ entityId }) => house.things.get(entityId) ?? []);
    const [label] = labelsFor([thing, ...before]);
    return {
      ...pane.props,
      [look.members.prop]: [...(Array.isArray(list) ? list : []), look.members.entry(thing, label, house)],
    };
  }
  // The battery of this robot goes to its place. The battery of another one does not: that
  // is somebody who wants the other robot, and dropped the wrong half of it.
  const main = mainOf(pane, house);
  const place = look.slots.find(
    (slot) =>
      slot.match(thing, house, main) > 0 &&
      (slot.from !== 'device' || (main?.deviceId != null && main.deviceId === thing.deviceId)),
  );
  const other = aboutOther(pane, thing, house);
  if (other) return other;
  return place ? { ...pane.props, [place.prop]: thing.id } : null;
}

// The same pane about another thing, or null when its look cannot show that. The places
// beside it are filled from the device of the new one. On the same device they stay as
// somebody has them: the range of a car can be the number in the middle without the charger
// going back to the one Realm would have guessed.
export function aboutOther(pane: Pane, thing: Thing, house: House): Props | null {
  const look = lookOfType(pane.type);
  const filled = look?.main && look.main(thing, house) > 0 ? fillLook(look, thing, house) : null;
  if (!look || !filled) return null;
  const main = mainOf(pane, house);
  const isSameDevice = main?.deviceId !== undefined && main.deviceId === thing.deviceId;
  if (!isSameDevice) return { ...filled.props, ...withoutEntities(look, pane.props) };
  const props = { ...filled.props };
  for (const { prop, role } of look.slots) {
    const id = idIn(pane.props, prop);
    if (id && (id !== thing.id || role === look.mainRole)) props[prop] = id;
    // Also the ones somebody has emptied: the lock of a car that was taken out would come back
    // with its Unlock button.
    else if (!id && !look.needs?.includes(prop)) delete props[prop];
  }
  return { ...props, ...withoutEntities(look, pane.props) };
}

// How a pane draws, whatever it is about: how many decimals and days, what is shown.
//
// Notes to self: everything else goes with the old entity, also a prop that comes later and
// is forgotten here. A button kept the action of the lock it was made for once, and an
// alarm the word that means danger: losing a setting is a nuisance, and that is not.
const OF_THE_PANE = /^(show[A-Z]\w*|precision|points|hours|bars|cols|columns|max|refreshSeconds|slatCount)$/;

// The settings of a pane without what they were made for.
function withoutEntities(look: Look | undefined, props: Props): Props {
  // The `max` of a calendar is how many lines it has, that of a dial the end of its scale.
  const isScale = look?.takes?.includes('scale') ?? false;
  return Object.fromEntries(
    Object.entries(props).filter(([key]) => OF_THE_PANE.test(key) && !(isScale && key === 'max')),
  );
}

// The same pane about an id that is not in the house: hidden in Home Assistant, or not
// there yet. Nothing can be guessed about it.
export function pointAt({ type, props }: Pane, prop: string, id: string): Props {
  return { ...withoutEntities(lookOfType(type), props), [prop]: id };
}
