// What the Vehicle pane reads from its entities, and which service its Start button
// calls.
//
// Notes to self: the old default was button.press aimed at the vehicle's
// status SENSOR. A sensor is not a button, so Home Assistant rejected the call
// after the user had already confirmed it. Start needs a target of its own.
// When nothing is wired this returns null and the tile disables the button
// instead of sending a call that cannot work.

import type { HassEntity } from '../../types';
import type { CommandSpec } from '../pane/command';

export interface StartService {
  domain: string;
  service: string;
}

export interface StartCall extends StartService {
  // entity_id the service is sent to.
  target: string;
}

// Domains whose "do it" service is press. Everything else we accept as a
// start entity (script, switch, scene, input_boolean) answers to turn_on.
const PRESS_DOMAINS = new Set(['button', 'input_button']);

export function resolveStartCall(
  vehicleEntityId: string,
  startEntityId: string | undefined,
  startService: StartService | undefined,
): StartCall | null {
  // An explicit service wins: vendor integrations ship their own start
  // service, and those usually take the vehicle entity itself.
  if (startService?.domain && startService.service) {
    return {
      domain: startService.domain,
      service: startService.service,
      target: startEntityId || vehicleEntityId,
    };
  }
  if (!startEntityId) return null;
  const domain = startEntityId.split('.')[0];
  return {
    domain,
    service: PRESS_DOMAINS.has(domain) ? 'press' : 'turn_on',
    target: startEntityId,
  };
}

// A climate entity is "on" in every hvac mode except off. Its state is never
// the literal 'on' (it is heat, cool, auto and so on), which is why comparing
// against 'on' never lit the button.
export function isClimateOn(state: string | undefined): boolean {
  return state != null && state !== 'off' && state !== 'unavailable' && state !== 'unknown';
}

// Which of the Lock and Unlock buttons to highlight. null means neither.
export type LockDisplay = 'locked' | 'unlocked' | null;

// Notes to self: only a state we actually know lights a button. A lock entity
// also reports locking, unlocking, jammed, open, unknown and unavailable. None
// of those is "unlocked", and reading them that way lit Unlock on a car whose
// lock had only dropped offline. When there is a lock entity its state is the
// only input, because it is what a command changes. The sensor's `locked`
// attribute is the fallback for setups with no lock entity at all, and there
// too a missing value lights nothing.
export function lockDisplay(lockState: string | undefined, sensorLocked: unknown): LockDisplay {
  if (lockState !== undefined) {
    return lockState === 'locked' ? 'locked' : lockState === 'unlocked' ? 'unlocked' : null;
  }
  if (typeof sensorLocked === 'boolean') return sensorLocked ? 'locked' : 'unlocked';
  return null;
}

export interface Vehicle {
  // How full, in percent, and of what. Null when it says neither.
  level: number | null;
  kind: 'battery' | 'fuel';
  // The tank of a hybrid, beside its battery.
  fuel: number | null;
  // In miles, as the attribute's name says.
  range: number | null;
  charging: boolean;
  odometer: number | null;
  tires: number | null;
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

// What the status entity says about the car. An entity that is the battery sensor
// itself says it with its state.
export function readVehicle({ state, attributes: a }: HassEntity): Vehicle {
  const own = a.unit_of_measurement === '%' && state.trim() !== '' ? num(Number(state)) : null;
  const battery = num(a.battery_level) ?? own;
  const fuel = num(a.fuel_level);
  return {
    level: battery ?? fuel,
    kind: battery == null && fuel != null ? 'fuel' : 'battery',
    fuel,
    range: num(a.range_miles),
    charging: a.charging === true || state === 'charging',
    odometer: num(a.odometer),
    tires: num(a.tire_pressure),
  };
}

export const climateCommand = (on: boolean): CommandSpec => ({
  domain: 'climate',
  service: on ? 'turn_on' : 'turn_off',
  says: on ? 'Climate on' : 'Climate off',
  done: (e) => isClimateOn(e.state) === on,
});
