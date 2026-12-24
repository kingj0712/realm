// Works out which service the Vehicle tile's Start button should call.
//
// Notes to self: the old default was button.press aimed at the vehicle's
// status SENSOR. A sensor is not a button, so Home Assistant rejected the call
// after the user had already confirmed it. Start needs a target of its own.
// When nothing is wired this returns null and the tile disables the button
// instead of sending a call that cannot work.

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
