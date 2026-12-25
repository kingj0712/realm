import { describe, expect, it } from 'vitest';
import { beganAt, endOf, leftParts, parseRemaining, phaseOf, phaseWith, programOf, readCycle } from './cycle';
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

  it('takes the minutes left for what they are, not for a year', () => {
    const left = (state: string, unit?: string) => ({
      ...washer({ unit_of_measurement: unit }, 3),
      entity_id: 'sensor.washer_left',
      state,
    });
    // Said three minutes ago.
    expect(read(washer({}), null, left('48', 'min'))?.minutesLeft).toBe(45);
    expect(read(washer({}), null, left('1.5', 'h'))?.minutesLeft).toBe(87);
    // Without a unit nobody knows what 48 is. It is not 2048.
    expect(read(washer({}), null, left('48'))).toBeNull();
    expect(read(washer({ completion_time: '48' }))).toBeNull();
    expect(endOf(left('5', 'min'))).toBe(NOW + 2 * MINUTE_MS);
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

it('knows the words of the makers', () => {
  const all = (...states: string[]) => [...new Set(states.map(phaseOf))];
  // miele, whirlpool, smartthings, home_connect, and somebody's template.
  expect(
    all('in_use', 'running_maincycle', 'cycle_washing', 'wash', 'rinse', 'ai_spin', 'run', 'Running'),
  ).toEqual(['working']);
  expect(all('program_ended', 'complete', 'finish', 'Finished')).toEqual(['done']);
  expect(all('failure', 'hard_stop_or_error', 'Error')).toEqual(['fault']);
  expect(all('waiting_to_start', 'standby', 'delay_wash', 'ready', 'pause')).toEqual(['rest']);
});

it('takes an end that is still to come for a program that runs', () => {
  const done = (minutes: number) => ({ ...washer({}), entity_id: 'sensor.done', state: at(minutes) });
  expect(phaseWith('werkend', done(30), NOW)).toBe('working');
  expect(phaseWith('werkend', done(-30), NOW)).toBe('rest');
  expect(phaseWith('werkend', null, NOW)).toBe('rest');
  // These have one too, and stand still.
  for (const state of ['delay_wash', 'waiting_to_start', 'paused', 'off']) {
    expect(phaseWith(state, done(30), NOW)).toBe('rest');
  }
  expect(phaseWith('failure', done(30), NOW)).toBe('fault');
});

it('counts a program from its first stage, not from the one it is in', () => {
  const stage = (state: string, from: number, to: number) => ({
    state,
    start: NOW + from * MINUTE_MS,
    end: NOW + to * MINUTE_MS,
  });
  const segments = [
    stage('standby', -300, -40),
    stage('cycle_filling', -40, -35),
    stage('cycle_washing', -35, -10),
    stage('cycle_rinsing', -10, 0),
  ];
  const rinsing = { ...washer({}), state: 'cycle_rinsing', last_changed: at(-10) };
  expect(beganAt(rinsing, segments)).toBe(NOW - 40 * MINUTE_MS);
  // The history does not go back to the start of it.
  expect(beganAt(rinsing, segments.slice(1))).toBeNull();
});

it('does not take a dash for a program', () => {
  expect(programOf(washer({ cycle: 'Heavy Duty' }))).toBe('Heavy Duty');
  expect(programOf(washer({ cycle: '\u2014' }))).toBeNull();
  expect(programOf(washer({}))).toBeNull();
});
