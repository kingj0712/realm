// Switching the look of a pane. Everything goes along by its role: what the pane is about,
// the places both have, the name, the icon, the limits, the scale. Pure.
//
// What the new look has no place for stays in the `Kept` that comes back with it. The
// editor holds on to that until the pane is deselected and hands it in again, so that
// going back brings everything back.
import { LOW_MARKS, type Thresholds, type ThresholdSide } from '../../components/pane/thresholds';
import type { House } from '../../house';
import { sameJson } from '../../state/sync/content';
import { SIZE, type LayoutItem, type SizeClass } from '../types';
import { deviceOf, interestOf } from './about';
import { fillList, listOfDevice, partsFor, sizesOf } from './fill';
import { membersOf } from './pane';
import { iconFor } from './scales';
import { lookOfType } from './table';
import type { Look, Pane, Props } from './types';

export interface Kept {
  main?: string;
  // By role: battery, download, lock.
  parts: Record<string, string>;
  // The rows of a list.
  members?: string[];
  // Only what somebody chose. A name or an icon that came with the look goes with it.
  label?: string;
  icon?: string;
  precision?: number;
  // Null when it has none on purpose.
  limits?: Thresholds | null;
  scale?: { min: number; max: number };
  // Every type this pane has been, as it was.
  was: Record<string, Props>;
  // What the last switch made, and the types whose `was` is still all there is to say:
  // nobody has changed anything since. Then going back is going back, to the letter.
  made?: Props;
  fresh: string[];
}

export interface Carried {
  type: string;
  props: Props;
  w: number;
  h: number;
  kept: Kept;
}

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined;
const number = (value: unknown): number | undefined => (typeof value === 'number' ? value : undefined);

const side = (gt: number | undefined, lt: number | undefined): ThresholdSide | undefined =>
  gt == null && lt == null ? undefined : { ...(lt != null && { lt }), ...(gt != null && { gt }) };

// Undefined when the pane has no opinion about it, null when it has none on purpose.
function limitsIn(look: Look, props: Props, before: Kept['limits']): Kept['limits'] {
  if (look.takes?.includes('limits')) {
    const own = props.thresholds as Thresholds | undefined;
    return own ? (own.warn || own.alarm ? own : null) : before;
  }
  if (!look.takes?.includes('low')) return before;
  const mark = (prop: string, name: 'warn' | 'alarm') =>
    props[prop] === undefined ? LOW_MARKS[name] : number(props[prop]);
  // It has no place for limits above, so the ones from before are still true.
  const warn = side(before?.warn?.gt, mark('warnBelow', 'warn'));
  const alarm = side(before?.alarm?.gt, mark('alarmBelow', 'alarm'));
  if (!warn && !alarm) return null;
  // The same marks as before the ring.
  if (before && before.warn?.lt === warn?.lt && before.alarm?.lt === alarm?.lt) return before;
  return { ...(warn && { warn }), ...(alarm && { alarm }), inclusive: true };
}

function read({ type, props }: Pane, look: Look, before: Kept, house: House): Kept {
  const members = look.members && membersOf(look, props).map((m) => m.entityId);
  const main = look.mainProp ? text(props[look.mainProp]) : (before.main ?? members?.[0]);
  const thing = main ? house.things.get(main) : undefined;

  const parts = { ...before.parts };
  for (const { prop, role } of look.slots) {
    const id = text(props[prop]);
    if (id) parts[role] = id;
    // Somebody took it out of here, so it does not come back somewhere else.
    else delete parts[role];
  }
  if (look.mainRole && main) parts[look.mainRole] = main;

  // What a look writes by itself is not somebody's choice.
  const label = text(props.label);
  const icon = text(props.icon);
  // The name of the device is, where the pane is about one of its
  // entities: without it a contact is called "Front door Door" again.
  const names = thing
    ? [
        thing.name,
        look.props?.(thing, house).label,
        look.named || look.members ? deviceOf(thing, house)?.name : undefined,
      ]
    : [];
  const first = members?.[0] ? house.things.get(members[0]) : undefined;
  const icons = [look.icon, thing && iconFor(thing), first && iconFor(first)];
  return {
    main,
    parts,
    members: members ?? before.members,
    label: label && !names.includes(label) ? label : before.label,
    icon: icon && !icons.includes(icon) ? icon : before.icon,
    precision: look.takes?.includes('precision') ? number(props.precision) : before.precision,
    limits: limitsIn(look, props, before.limits),
    scale:
      look.takes?.includes('scale') && number(props.min) != null && number(props.max) != null
        ? { min: props.min as number, max: props.max as number }
        : before.scale,
    was: { ...before.was, [type]: props },
    fresh: before.made && sameJson(before.made, props) ? [...before.fresh, type] : [type],
  };
}

// `own` is what the look would have by itself.
function settings({ takes = [] }: Look, { limits, precision, scale }: Kept, own: Props): Props {
  return {
    ...(takes.includes('precision') && precision != null && { precision }),
    ...(takes.includes('limits') && limits && { thresholds: limits }),
    // None on purpose has to be said where there would be some.
    ...(takes.includes('limits') && limits === null && own.thresholds != null && { thresholds: {} }),
    ...(takes.includes('low') &&
      limits !== undefined && {
        warnBelow: limits?.warn?.lt ?? null,
        alarmBelow: limits?.alarm?.lt ?? null,
      }),
    ...(takes.includes('scale') && scale),
  };
}

// The class it has when the new look has that as well, else the one that changes least.
export function nearestSize(look: Look, props: Props, { w, h }: Pick<LayoutItem, 'w' | 'h'>) {
  const sizes = sizesOf(look, props).map((size: SizeClass) => SIZE[size]);
  const far = (size: { w: number; h: number }) => Math.abs(size.w - w) * 4 + Math.abs(size.h - h);
  return sizes.reduce((best, size) => (far(size) < far(best) ? size : best));
}

// What it is about, by its props alone.
const aboutIn = (look: Look, props: Props): readonly string[] =>
  look.mainProp ? [text(props[look.mainProp]) ?? ''] : membersOf(look, props).map((m) => m.entityId);

// Is it still about what the last switch made? Somebody may have chosen another car in the
// meantime, and then the lock, the name and the limits of the first one are not its own.
function isAboutTheSame(look: Look, props: Props, { made }: Kept): boolean {
  if (!made) return true;
  const [now, then] = [aboutIn(look, props), aboutIn(look, made)];
  return then.length === 0 || now.some((id) => then.includes(id));
}

const NOTHING_KEPT: Kept = { parts: {}, was: {}, fresh: [] };

// The pane in another look, or null when that look cannot show what it is about.
export function carry(
  item: Pick<LayoutItem, 'type' | 'props' | 'w' | 'h'>,
  to: Look,
  house: House,
  held: Kept = NOTHING_KEPT,
): Carried | null {
  const from = lookOfType(item.type);
  if (!from) return null;
  const before = isAboutTheSame(from, item.props, held) ? held : NOTHING_KEPT;
  if (from === to) return { type: item.type, props: item.props, w: item.w, h: item.h, kept: before };
  const kept = read(item, from, before, house);
  const was = kept.was[to.type];
  const done = (props: Props): Carried => ({
    type: to.type,
    props,
    ...nearestSize(to, props, item),
    kept: { ...kept, made: props },
  });
  if (was && kept.fresh.includes(to.type)) return done(was);
  const main = kept.main ? house.things.get(kept.main) : undefined;
  if (!main) return null;
  const device = deviceOf(main, house);
  const said = { ...(kept.label && { label: kept.label }), ...(kept.icon && { icon: kept.icon }) };

  if (to.members) {
    if (was) return done({ ...was, ...said });
    const rows = (kept.members ?? []).flatMap((id) => house.things.get(id) ?? []);
    const fitting = rows.filter((thing) => to.members!.match(thing, house) > 0);
    const name = device?.name ?? main.name;
    const list =
      fitting.length >= 2
        ? fillList(to, fitting, name, house)
        : (device && listOfDevice(to, device, house)) || null;
    return list && done({ ...list.props, ...said });
  }

  if (!to.main || !to.mainProp) return null;
  // The same entity, or one of the places: from a car to its thermostat.
  const candidates = [main, ...Object.values(kept.parts).flatMap((id) => house.things.get(id) ?? [])];
  const about =
    candidates.find((thing) => to.main!(thing, house) > 0) ??
    // It has been that before, whatever we think of it: a tank about a humidity.
    (was && house.things.get(text(was[to.mainProp]) ?? '')) ??
    // Else what somebody looks at on the device, and not what comes first in the alphabet.
    device?.things
      .filter((thing) => to.main!(thing, house) > 0)
      .sort((a, b) => interestOf(b) - interestOf(a))[0];
  if (!about) return null;

  const parts = partsFor(to, about, house);
  const slots: Props = {};
  for (const slot of to.slots) {
    const before = kept.parts[slot.role];
    const same = before ? house.things.get(before) : undefined;
    // The same word can mean another thing: the temperature of a room is not that of a
    // hive. One that is not in the house was typed by somebody, who will know.
    const id =
      before && (!same || slot.match(same, house, about) > 0)
        ? before
        : was
          ? text(was[slot.prop])
          : parts.find((p) => p.slot === slot)?.thing.id;
    if (id && (id !== about.id || slot.role === to.mainRole)) slots[slot.prop] = id;
  }
  if (to.needs?.some((prop) => !slots[prop])) return null;
  const slotProps = new Set(to.slots.map((slot) => slot.prop));
  const old = was && Object.fromEntries(Object.entries(was).filter(([key]) => !slotProps.has(key)));
  const own: Props = {
    icon: to.icon ?? iconFor(about),
    ...(to.named && { label: device?.name ?? about.name }),
    ...to.props?.(about, house),
  };
  return done({
    ...own,
    ...old,
    [to.mainProp]: about.id,
    ...slots,
    ...(about === main && settings(to, kept, own)),
    ...said,
  });
}
