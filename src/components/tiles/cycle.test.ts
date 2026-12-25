import { describe, expect, it } from 'vitest';
import { leftParts, parseRemaining, phaseOf, programOf, readCycle } from './cycle';
import { MINUTE_MS } from '../../hass/historySeries';
import type { HassEntity } from '../../types';

const NOW = Date.UTC(2026, 11, 24, 18, 0);
const at = (minutes: number) => new Date(NOW + minutes * MINUTE_MS).toISOString();

const washer = (attributes: Record<string, unknown>, updatedMinsAgo = 0): HassEntity => ({
  entity_id: 'sensor.washer',
  state: 'running',
  attributes,
  last_changed: at(-22),
  last_updated: at(-updatedMinsAgo),
  context: { id: 'ctx', user_id: null, parent_id: null },
});

describe('parseRemaining', () => {
  it('reads the ways machines write a time', () => {
    const minutes = (raw: unknown) => (parseRemaining(raw) ?? NaN) / MINUTE_MS;
    expect(minutes('0:48')).toBe(48);
    expect(minutes('1:05')).toBe(65);
    expect(minutes('01:05:30')).toBe(65.5);
    expect(minutes(48)).toBe(48);
    expect(minutes('48')).toBe(48);
    expect(minutes('48 min')).toBe(48);
    expect(minutes('1 h 5 min')).toBe(65);
    expect(minutes('2 hours')).toBe(120);
  });

  it('knows when nothing is left, and when it is not a time', () => {
    for (const raw of ['0:00', '00:00', '0', 0, '', '-', 'Done', undefined, null, -3]) {
      expect(parseRemaining(raw)).toBeNull();
    }
  });
});

describe('readCycle', () => {
  const read = (entity: HassEntity, startedAt: number | null = NOW - 22 * MINUTE_MS, finish?: HassEntity) =>
    readCycle({ entity, startedAt, now: NOW, finish });

  it('takes the end from the device, and works out the rest', () => {
    const cycle = read(washer({ time_remaining: '0:10', completion_time: at(48) }));
    expect(cycle).toEqual({ minutesLeft: 48, finishAt: NOW + 48 * MINUTE_MS, share: 22 / 70 });
  });

  it('prefers a sensor with the end', () => {
    const finish = { ...washer({}), entity_id: 'sensor.washer_completion', state: at(30) };
    expect(read(washer({ completion_time: at(48) }), null, finish)?.minutesLeft).toBe(30);
  });

  it('counts down a remaining time from when the device said it', () => {
    expect(read(washer({ time_remaining: '0:48' }, 8))?.minutesLeft).toBe(40);
  });

  it('gives no end and no share for a remaining time that has long passed', () => {
    expect(read(washer({ time_remaining: '0:48' }, 120))).toEqual({
      minutesLeft: 48,
      finishAt: null,
      share: null,
    });
  });

  it('draws no progress when nobody knows when it began', () => {
    expect(read(washer({ completion_time: at(48) }), null)?.share).toBeNull();
  });

  it('says nothing about a program that ended yesterday, or has no end', () => {
    expect(read(washer({ completion_time: at(-24 * 60) }))).toBeNull();
    expect(read(washer({ time_remaining: '0:00' }))).toBeNull();
    expect(read(washer({}))).toBeNull();
  });
});

it('writes what is left as a number and its unit', () => {
  expect(leftParts(48)).toEqual({ value: '48', unit: 'min' });
  expect(leftParts(85)).toEqual({ value: '85', unit: 'min' });
  expect(leftParts(150)).toEqual({ value: '2.5', unit: 'h' });
  expect(leftParts(481)).toEqual({ value: '8', unit: 'h' });
  // The last minute, not "0 min".
  expect(leftParts(0)).toEqual({ value: '1', unit: 'min' });
});

it('sorts states into what they mean for a machine', () => {
  expect(['running', 'drying', 'finished', 'error', 'idle', 'off', 'delay_wash'].map(phaseOf)).toEqual([
    'working',
    'working',
    'done',
    'fault',
    'rest',
    'rest',
    'rest',
  ]);
});

it('does not take a dash for a program', () => {
  expect(programOf(washer({ cycle: 'Heavy Duty' }))).toBe('Heavy Duty');
  expect(programOf(washer({ cycle: '\u2014' }))).toBeNull();
  expect(programOf(washer({}))).toBeNull();
});
