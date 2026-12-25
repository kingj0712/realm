import { describe, expect, it } from 'vitest';
import { isClimateOn, lockDisplay, resolveStartCall } from './vehicleStart';

const CAR = 'sensor.tesla_model3';

describe('resolveStartCall', () => {
  it('returns null when nothing is wired, so no call goes to the sensor', () => {
    expect(resolveStartCall(CAR, undefined, undefined)).toBeNull();
    expect(resolveStartCall(CAR, '', undefined)).toBeNull();
  });

  it('presses a button entity', () => {
    expect(resolveStartCall(CAR, 'button.car_remote_start', undefined)).toEqual({
      domain: 'button',
      service: 'press',
      target: 'button.car_remote_start',
    });
    expect(resolveStartCall(CAR, 'input_button.start_car', undefined)).toMatchObject({
      domain: 'input_button',
      service: 'press',
    });
  });

  it('turns on a script or switch', () => {
    expect(resolveStartCall(CAR, 'script.start_car', undefined)).toEqual({
      domain: 'script',
      service: 'turn_on',
      target: 'script.start_car',
    });
    expect(resolveStartCall(CAR, 'switch.car_engine', undefined)).toMatchObject({
      domain: 'switch',
      service: 'turn_on',
    });
  });

  it('uses an explicit service against the vehicle entity', () => {
    expect(resolveStartCall(CAR, undefined, { domain: 'kia_uvo', service: 'start_climate' })).toEqual({
      domain: 'kia_uvo',
      service: 'start_climate',
      target: CAR,
    });
  });

  it('sends an explicit service to the start entity when both are set', () => {
    expect(resolveStartCall(CAR, 'button.car_start', { domain: 'button', service: 'press' })).toEqual({
      domain: 'button',
      service: 'press',
      target: 'button.car_start',
    });
  });

  it('ignores a half-filled service override', () => {
    expect(resolveStartCall(CAR, undefined, { domain: 'button', service: '' })).toBeNull();
  });
});

describe('isClimateOn', () => {
  it('is on for every hvac mode except off', () => {
    expect(isClimateOn('heat')).toBe(true);
    expect(isClimateOn('cool')).toBe(true);
    expect(isClimateOn('heat_cool')).toBe(true);
    expect(isClimateOn('fan_only')).toBe(true);
    expect(isClimateOn('off')).toBe(false);
  });

  it('is off when the entity is missing or not reporting', () => {
    expect(isClimateOn(undefined)).toBe(false);
    expect(isClimateOn('unavailable')).toBe(false);
    expect(isClimateOn('unknown')).toBe(false);
  });
});

describe('lockDisplay', () => {
  it('follows the lock entity when it is locked or unlocked', () => {
    expect(lockDisplay('locked', undefined)).toBe('locked');
    expect(lockDisplay('unlocked', undefined)).toBe('unlocked');
  });

  it('lights neither button for any other lock state', () => {
    // 'unavailable' used to read as "not locked" and lit Unlock.
    for (const state of ['unavailable', 'unknown', 'locking', 'unlocking', 'jammed', 'open', '']) {
      expect(lockDisplay(state, undefined), state).toBeNull();
    }
  });

  it('does not let the sensor attribute overrule the lock entity', () => {
    // The entity is what a command changes, so it wins in both directions.
    expect(lockDisplay('unlocked', true)).toBe('unlocked');
    expect(lockDisplay('locked', false)).toBe('locked');
    expect(lockDisplay('unavailable', true)).toBeNull();
  });

  it('falls back to the sensor attribute when there is no lock entity', () => {
    expect(lockDisplay(undefined, true)).toBe('locked');
    expect(lockDisplay(undefined, false)).toBe('unlocked');
  });

  it('lights neither button when nothing is known', () => {
    expect(lockDisplay(undefined, undefined)).toBeNull();
    expect(lockDisplay(undefined, 'yes')).toBeNull();
  });
});
