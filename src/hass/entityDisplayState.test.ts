import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HassEntity } from '../types';
import { getEntityDisplayState } from './entityDisplayState';
import { HassStore } from './HassStore';

// Thursday, December 24 2026, 15:00 local. Local parts on purpose, so the
// "since" text is the same in every time zone.
const NOW = new Date(2026, 11, 24, 15, 0, 0);

function entity(
  id: string,
  state: string,
  attributes: Record<string, unknown> = {},
  changed: Date = NOW,
): HassEntity {
  return {
    entity_id: id,
    state,
    attributes,
    last_changed: changed.toISOString(),
    last_updated: changed.toISOString(),
    context: { id: 'ctx', user_id: null, parent_id: null },
  };
}

function storeWith(...entities: HassEntity[]): HassStore {
  const store = new HassStore(Object.fromEntries(entities.map((e) => [e.entity_id, e])));
  store.setEnv({ locale: { language: 'en', time_format: '24' } });
  return store;
}

const classify = (store: HassStore, id: string | null | undefined) =>
  getEntityDisplayState(id, id ? store.getEntity(id) : null, store);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

describe('getEntityDisplayState, something to show', () => {
  it('returns the entity and no missing state', () => {
    const temp = entity('sensor.outdoor_temperature', '54.3');
    const display = classify(storeWith(temp), temp.entity_id);
    expect(display.missing).toBeNull();
    expect(display.entity).toBe(temp);
    expect(display.kind).toBe('live-ok');
  });

  it('treats a calm Off or Closed as a reading, not as missing', () => {
    const door = entity('binary_sensor.garage_door', 'off', { device_class: 'garage_door' });
    expect(classify(storeWith(door), door.entity_id).missing).toBeNull();
    const zero = entity('sensor.rain_today', '0');
    expect(classify(storeWith(zero), zero.entity_id).missing).toBeNull();
  });
});

describe('getEntityDisplayState, nothing to show', () => {
  it('no-entity when the slot is empty', () => {
    const store = storeWith();
    for (const id of ['', null, undefined]) {
      const display = classify(store, id);
      expect(display.missing).toEqual({
        kind: 'no-entity',
        status: 'idle',
        line: 'No device chosen',
        action: 'Choose device',
      });
      expect(display.entity).toBeNull();
    }
  });

  it('not-found when the id is not in the store, naming the id', () => {
    const display = classify(storeWith(), 'sensor.outdoor_humidity');
    expect(display.missing).toMatchObject({
      kind: 'not-found',
      pill: 'Not found',
      status: 'idle',
      line: 'sensor.outdoor_humidity is missing',
      entityId: 'sensor.outdoor_humidity',
      action: 'Remap',
    });
    expect(display.entity).toBeNull();
  });

  it('offline when the state is unavailable, with the time it went offline', () => {
    const wentOffline = new Date(2026, 11, 24, 14, 2);
    const temp = entity('sensor.outdoor_temperature', 'unavailable', {}, wentOffline);
    const display = classify(storeWith(temp), temp.entity_id);
    expect(display.missing).toEqual({
      kind: 'offline',
      pill: 'Offline',
      status: 'stale',
      line: 'Offline since 14:02',
    });
    // The entity is still handed back: its friendly name and icon are valid.
    expect(display.entity).toBe(temp);
  });

  it('writes the offline time in the dashboard clock format', () => {
    const temp = entity('sensor.outdoor_temperature', 'unavailable', {}, new Date(2026, 11, 24, 14, 2));
    const store = storeWith(temp);
    store.setEnv({ locale: { language: 'en', time_format: '12' } });
    expect(classify(store, temp.entity_id).missing?.line.replace(/\s/g, ' ')).toBe('Offline since 2:02 PM');
  });

  it('takes the locale as an argument when the caller has a fresher one', () => {
    const temp = entity('sensor.outdoor_temperature', 'unavailable', {}, new Date(2026, 11, 24, 14, 2));
    const store = storeWith(temp); // the store says 24-hour
    const display = getEntityDisplayState(temp.entity_id, temp, store, { language: 'en', time_format: '12' });
    expect(display.missing?.line.replace(/\s/g, ' ')).toBe('Offline since 2:02 PM');
  });

  it('says just "Offline" when the entity carries no usable timestamp', () => {
    const temp = entity('sensor.outdoor_temperature', 'unavailable');
    temp.last_changed = '';
    expect(classify(storeWith(temp), temp.entity_id).missing?.line).toBe('Offline');
  });

  it('adds the day when it went offline before today', () => {
    const yesterday = entity('sensor.pond', 'unavailable', {}, new Date(2026, 11, 23, 9, 30));
    expect(classify(storeWith(yesterday), yesterday.entity_id).missing?.line).toBe('Offline since Wed 09:30');
    const longAgo = entity('sensor.pond', 'unavailable', {}, new Date(2026, 4, 14, 9, 30));
    expect(classify(storeWith(longAgo), longAgo.entity_id).missing?.line).toBe('Offline since May 14');
  });

  it('is a warning when an offline entity guards something', () => {
    const smoke = entity('binary_sensor.smoke_basement', 'unavailable', { device_class: 'smoke' });
    expect(classify(storeWith(smoke), smoke.entity_id).missing?.status).toBe('warn');
    const lock = entity('lock.front_door', 'unavailable');
    expect(classify(storeWith(lock), lock.entity_id).missing?.status).toBe('warn');
    const motion = entity('binary_sensor.basement_motion', 'unavailable', { device_class: 'motion' });
    expect(classify(storeWith(motion), motion.entity_id).missing?.status).toBe('stale');
  });

  it('no-data when the state is unknown', () => {
    const fresh = entity('sensor.new_probe', 'unknown');
    const display = classify(storeWith(fresh), fresh.entity_id);
    expect(display.missing).toEqual({
      kind: 'no-data',
      pill: 'No data',
      status: 'stale',
      line: 'Waiting for first reading',
    });
  });

  it('is never ok or alarm, whatever the entity is', () => {
    const leak = entity('binary_sensor.water_leak', 'unavailable', { device_class: 'moisture' });
    const store = storeWith(leak, entity('binary_sensor.co', 'unknown', { device_class: 'carbon_monoxide' }));
    for (const id of ['binary_sensor.water_leak', 'binary_sensor.co', 'binary_sensor.gone', '']) {
      expect(['idle', 'stale', 'warn']).toContain(classify(store, id).missing?.status);
    }
  });

  it('does not turn sample data into a missing state (that is a later change)', () => {
    const store = storeWith(entity('sensor.demo_only', '12'));
    store.syncFromLive({ 'sensor.real': entity('sensor.real', '7') });
    const display = classify(store, 'sensor.demo_only');
    expect(display.source).toBe('demo');
    expect(display.missing).toBeNull();
  });
});

describe('getEntityDisplayState, the old fields', () => {
  // Tank, Gauge and Bar still read kind, pill and text. These values must
  // not move until those tiles have.
  it('keeps the old vocabulary for the tiles that still use it', () => {
    const store = storeWith(
      entity('sensor.a', 'unavailable'),
      entity('sensor.b', 'unknown'),
      entity('sensor.c', '5'),
    );
    expect(classify(store, '')).toMatchObject({
      kind: 'no-id',
      pill: 'NO ENTITY',
      text: '\u2014',
      source: 'none',
    });
    expect(classify(store, 'sensor.nope')).toMatchObject({
      kind: 'unmapped',
      pill: 'UNMAPPED',
      text: 'unmapped',
      source: 'none',
    });
    expect(classify(store, 'sensor.a')).toMatchObject({
      kind: 'live-unavailable',
      pill: 'UNAVAILABLE',
      text: 'unavailable',
      source: 'demo',
    });
    expect(classify(store, 'sensor.b')).toMatchObject({ kind: 'live-unavailable', pill: 'UNAVAILABLE' });
    expect(classify(store, 'sensor.c')).toMatchObject({
      kind: 'live-ok',
      pill: '5',
      text: '5',
      source: 'demo',
    });
  });

  it('reports live for an entity HA owns', () => {
    const store = storeWith();
    store.syncFromLive({ 'sensor.real': entity('sensor.real', '7') });
    expect(classify(store, 'sensor.real').source).toBe('live');
  });
});
