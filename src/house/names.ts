// What things are called. Pure.
//
// Notes to self: these are the rules of Home Assistant's own frontend (2026.12.3,
// compute_device_name, compute_entity_name and compute_area_name in its bundle), so that
// a sensor has the same name here as on every other page. fixtures/demo-house.json holds
// what that frontend answers for a whole house, and house.test.ts compares.
import type { HassDevice, HassEntity, HassEntityRegistryEntry } from '../types';

// The name somebody typed, else the one the device came with.
export const deviceName = ({ name_by_user, name }: HassDevice): string | undefined =>
  String(name_by_user || name || '').trim() || undefined;

// The full name, with the device in front: "Bedroom climate Temperature".
export function fullName(id: string, { attributes }: Pick<HassEntity, 'attributes'>): string {
  const friendly = attributes.friendly_name;
  if (friendly !== undefined && friendly !== null && String(friendly).trim()) return String(friendly).trim();
  return id.slice(id.indexOf('.') + 1).replace(/_/g, ' ');
}

const upperFirst = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

// "levelValue" and "PM2.5" keep their letters, "temperature" becomes "Temperature".
const asName = (rest: string): string => {
  const first = rest.split(' ', 1)[0];
  return first === first.toLowerCase() ? upperFirst(rest) : rest;
};

// What is left of a name without the words in front of it, or null when it does not begin
// with them. There has to be something between the two: "Bed" is not in front of "Bedroom".
export function withoutPrefix(name: string, prefix: string | undefined): string | null {
  if (!prefix || name.length <= prefix.length) return null;
  if (name.slice(0, prefix.length).toLowerCase() !== prefix.toLowerCase()) return null;
  const rest = name.slice(prefix.length).replace(/^[\s:,-]+/, '');
  return rest && rest.length < name.length - prefix.length ? asName(rest) : null;
}

// An entity's own name. Undefined when it has none, which is Home Assistant's way of
// saying that it is the device: the light of a lamp.
export function ownName(entry: HassEntityRegistryEntry, device: string | undefined): string | undefined {
  const name = entry.name?.trim();
  if (!name || (device && name.toLowerCase() === device.toLowerCase())) return undefined;
  // Home Assistant has done it already. A second time would turn the "Backup Manager
  // state" of Backup into "Manager state".
  if (entry.next_name_part || entry.has_entity_name) return name;
  return withoutPrefix(name, device) ?? name;
}

// A name in a place that says the area already: "Kitchen lights" in the kitchen is
// "Lights", and "Lamp (Kitchen)" is "Lamp".
//
// A name keeps the area when too little is left: a device that is called Kitchen, and
// "Bedroom 2", which is not "2".
export function withoutArea(name: string, area: string | undefined): string {
  if (!area) return name;
  const front = withoutPrefix(name, area);
  if (front && isEnough(front) && !SIDES.test(front)) return front;
  const tail = name.toLowerCase().lastIndexOf(area.toLowerCase());
  if (tail > 0 && /^[\s)\]]*$/.test(name.slice(tail + area.length))) {
    const before = name.slice(0, tail);
    const rest = before.replace(/(\s+(in|of|im|in der|in the|de la|du))?[\s:,([-]+$/i, '');
    if (rest.length < before.length && isEnough(rest) && !SIDES.test(rest)) return rest;
  }
  return name;
}

// The front porch is a porch, and not something that is called Front. The main light of
// the kitchen is not called Main.
const SIDES =
  /^(the )?(front|back|side|left|right|upper|lower|main|small|big|old|new|north|south|east|west|guest|master)$/i;

// More than a number or a letter: "2", "A", "1 (left)".
const isEnough = (rest: string): boolean => rest.length > 1 && !/^\d/.test(rest);
