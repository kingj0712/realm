// What the Vehicle pane reads from its entities, and which service its Start button
// calls.
//
// Notes to self: the old default was button.press aimed at the vehicle's
// status SENSOR. A sensor is not a button, so Home Assistant rejected the call
// after the user had already confirmed it. Start needs a target of its own.
// When nothing is wired this returns null and the tile disables the button
// instead of sending a call that cannot work.

import type { HassEntity } from '../../types';
import { formatNumber } from '../../format/value';
import type { HassEnv } from '../../hass';
import type { CommandSpec } from '../pane/command';
import { readingOf } from '../pane/reading';
import { isKnownState } from '../pane/spells';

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

// A number and what it is in.
export interface Amount {
  text: string;
  unit: string;
}

export interface Vehicle {
  // How full, in percent, and of what. Null when it says neither.
  level: number | null;
  kind: 'battery' | 'fuel';
  // The tank of a hybrid, beside its battery.
  fuel: number | null;
  range: Amount | null;
  charging: boolean;
  odometer: Amount | null;
  tires: Amount | null;
}

// The sensors a real car has beside its battery, each an entity of its own. Every one of
// them wins over the attribute of the same name.
export interface VehicleSensors {
  range?: HassEntity | null;
  charging?: HassEntity | null;
  odometer?: HassEntity | null;
  tires?: HassEntity | null;
}

// A plug sensor says on, a charging sensor says charging. Complete, stopped and
// disconnected are not.
const CHARGING = new Set(['on', 'charging', 'starting']);

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

// What the status entity says about the car. An entity that is the battery sensor
// itself says it with its state.
export function readVehicle(
  { state, attributes: a }: HassEntity,
  sensors: VehicleSensors = {},
  env: HassEnv = {},
): Vehicle {
  const own = a.unit_of_measurement === '%' && state.trim() !== '' ? num(Number(state)) : null;
  const battery = num(a.battery_level) ?? own;
  const fuel = num(a.fuel_level);
  // The attributes are in the units of whoever made the template: miles and psi.
  // Nobody reads the tenths of a range or an odometer, unless they were asked for.
  const amount = (
    sensor: HassEntity | null | undefined,
    attribute: unknown,
    unit: string,
    decimals?: number,
  ): Amount | null => {
    const set = sensor && env.entities?.[sensor.entity_id]?.display_precision;
    const reading = sensor && readingOf(sensor, env, set ?? decimals);
    if (reading) return { text: reading.text, unit: reading.unit };
    const value = num(attribute);
    return value == null ? null : { text: formatNumber(value, 0, env.locale), unit };
  };
  const plug = sensors.charging?.state.toLowerCase();
  return {
    level: battery ?? fuel,
    kind: battery == null && fuel != null ? 'fuel' : 'battery',
    fuel,
    range: amount(sensors.range, a.range_miles, 'mi', 0),
    charging:
      plug != null && isKnownState(plug) ? CHARGING.has(plug) : a.charging === true || state === 'charging',
    odometer: amount(sensors.odometer, a.odometer, 'mi', 0),
    tires: amount(sensors.tires, a.tire_pressure, 'psi'),
  };
}

export const climateCommand = (on: boolean): CommandSpec => ({
  domain: 'climate',
  service: on ? 'turn_on' : 'turn_off',
  says: on ? 'Climate on' : 'Climate off',
  done: (e) => isClimateOn(e.state) === on,
});
