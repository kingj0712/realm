import { isValidElement, type ReactNode } from 'react';
import {
  mdiDoorClosed,
  mdiDoorOpen,
  mdiFan,
  mdiFanOff,
  mdiGarage,
  mdiGarageOpen,
  mdiLightbulb,
  mdiLightbulbOutline,
  mdiLockOpenVariant,
  mdiLockOutline,
  mdiPackageDown,
  mdiPower,
  mdiPowerPlug,
  mdiPowerPlugOutline,
  mdiLightbulbOn,
  mdiValveClosed,
  mdiValveOpen,
} from '@mdi/js';

export interface LampIcons {
  icon: string;
  iconOn: string;
}

const pair = (icon: string, iconOn: string): LampIcons => ({ icon, iconOn });

const BULB = pair(mdiLightbulbOutline, mdiLightbulb);
const PLUG = pair(mdiPowerPlugOutline, mdiPowerPlug);

// The icons people pick for something they switch, as the pair a lamp needs:
// hollow or shut when it is off, filled or open when it is on (spec 6.4).
const PAIRS = new Map<string, LampIcons>([
  [mdiLightbulbOn, BULB],
  [mdiPowerPlug, PLUG],
  [mdiFan, pair(mdiFanOff, mdiFan)],
  [mdiGarage, pair(mdiGarage, mdiGarageOpen)],
  [mdiGarageOpen, pair(mdiGarage, mdiGarageOpen)],
  [mdiDoorOpen, pair(mdiDoorClosed, mdiDoorOpen)],
  [mdiLockOutline, pair(mdiLockOutline, mdiLockOpenVariant)],
]);

const BY_DOMAIN: Record<string, LampIcons> = {
  light: BULB,
  fan: pair(mdiFanOff, mdiFan),
  lock: pair(mdiLockOutline, mdiLockOpenVariant),
  switch: PLUG,
  valve: pair(mdiValveClosed, mdiValveOpen),
  // Not the power sign: pressing it installs something.
  update: pair(mdiPackageDown, mdiPackageDown),
};

// A tile gets its icon as a finished <Icon>, and a lamp wants two paths. An icon
// with no partner is used for both: the lit square already says which it is.
export function lampIcons(icon: ReactNode, entityId: string): LampIcons {
  const path = isValidElement<{ path?: unknown }>(icon) ? icon.props.path : undefined;
  if (typeof path === 'string') return PAIRS.get(path) ?? pair(path, path);
  const domain = entityId.slice(0, entityId.indexOf('.'));
  return BY_DOMAIN[domain] ?? pair(mdiPower, mdiPower);
}
