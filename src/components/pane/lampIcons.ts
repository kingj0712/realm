import { isValidElement, type ReactNode } from 'react';
import {
  mdiDoorOpen,
  mdiFan,
  mdiGarage,
  mdiGarageOpen,
  mdiLightbulbOn,
  mdiLockOutline,
  mdiPowerPlug,
} from '@mdi/js';
import {
  BULB,
  DOOR,
  FAN,
  GARAGE,
  PADLOCK,
  PLUG,
  entityIcons,
  pair,
  type Known,
  type LampIcons,
} from './entityIcons';

// The icons people pick for something they switch, as the pair a lamp needs:
// hollow or shut when it is off, filled or open when it is on (spec 6.4).
const PAIRS = new Map<string, LampIcons>([
  [mdiLightbulbOn, BULB],
  [mdiPowerPlug, PLUG],
  [mdiFan, FAN],
  [mdiGarage, GARAGE],
  [mdiGarageOpen, GARAGE],
  [mdiDoorOpen, DOOR],
  [mdiLockOutline, PADLOCK],
]);

// A tile gets its icon as a finished <Icon>, and a lamp wants two paths. An icon
// with no partner is used for both: the lit square already says which it is.
export function lampIcons(icon: ReactNode, entity: Known): LampIcons {
  const path = isValidElement<{ path?: unknown }>(icon) ? icon.props.path : undefined;
  return typeof path === 'string' ? (PAIRS.get(path) ?? pair(path)) : entityIcons(entity);
}
