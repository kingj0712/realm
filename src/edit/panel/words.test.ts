import { expect, it } from 'vitest';
import { saidIn, statesOf, withSaid } from './words';

const usual = { text: 'Open', status: 'warn' as const };

it('knows the states of a thing, and the one it is in', () => {
  expect(statesOf('binary_sensor', 'on', {})).toEqual(['on', 'off']);
  expect(statesOf('lock', 'jammed', {})).toEqual(['unlocked', 'locked', 'jammed']);
  expect(statesOf('sensor', 'unavailable', { idle: {} })).toEqual(['on', 'off', 'idle']);
  // The moment a button was pressed is no state.
  expect(statesOf('button', '2026-12-25T10:00:00+00:00', {})).toEqual(['on', 'off']);
});

it('writes down both halves for a status pane, which draws nothing without', () => {
  const saved = withSaid('word', {}, 'on', { text: 'Ajar' }, usual);
  expect(saved).toEqual({ on: { text: 'Ajar', status: 'warn' } });
  expect(saidIn('word', saved!, 'on')).toEqual({ text: 'Ajar', status: 'warn', button: undefined });
});

it('keeps only what somebody said about a button', () => {
  expect(withSaid('button', {}, 'open', { button: 'Shut it' }, usual)).toEqual({
    open: { buttonText: 'Shut it' },
  });
  expect(saidIn('button', { open: { pill: 'UP', status: 'warn' } }, 'open')).toMatchObject({ text: 'UP' });
});

it('leaves nothing behind when the last word goes', () => {
  expect(withSaid('plain', { on: 'Ajar' }, 'on', {}, usual)).toBeUndefined();
  expect(withSaid('plain', { on: 'Ajar', off: 'Shut' }, 'on', {}, usual)).toEqual({ off: 'Shut' });
});
