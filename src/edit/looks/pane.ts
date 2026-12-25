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
    const { entityId, label, cells } = entry as {
      entityId?: string;
      label?: string;
      cells?: Array<{ entityId?: string }>;
    };
    const id = entityId ?? cells?.find((cell) => cell.entityId)?.entityId;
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
  if (look.main && look.main(thing, house) > 0) {
    const filled = fillLook(look, thing, house);
    if (filled) return { ...withoutEntities(look, pane.props), ...filled.props };
  }
  return place ? { ...pane.props, [place.prop]: thing.id } : null;
}

// The settings of a pane without what they were made for: another entity has another
// name, another scale and other limits.
function withoutEntities(look: Look, props: Props): Props {
  const gone = new Set(
    [
      'label',
      'icon',
      'min',
      'max',
      'thresholds',
      'warnBelow',
      'alarmBelow',
      'capacity',
      look.mainProp,
    ].concat(look.slots.map((slot) => slot.prop)),
  );
  return Object.fromEntries(Object.entries(props).filter(([key]) => !gone.has(key)));
}
