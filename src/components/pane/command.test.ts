import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HassStore } from '../../hass';
import type { ServiceEvent } from '../../hass/HassStore';
import type { HassEntity } from '../../types';
import { subscribeToasts, type ToastRequest } from '../toasts';
import { CommandTracker, answeredByPane } from './command';
import { coverCommand, dimCommand, lockCommand, switchCommand } from './commands';

const LIGHT = 'light.hall';

const entity = (id: string, state: string, attributes: Record<string, unknown> = {}): HassEntity => ({
  entity_id: id,
  state,
  attributes: { friendly_name: 'Hall', ...attributes },
  last_changed: new Date().toISOString(),
  last_updated: new Date().toISOString(),
  context: { id: 'c', user_id: null, parent_id: null },
});

type Handler = Parameters<HassStore['setServiceHandler']>[0];

function setup(handler: Handler, first = entity(LIGHT, 'off')) {
  const store = new HassStore({ [first.entity_id]: first });
  store.setServiceHandler(handler);
  const events: ServiceEvent[] = [];
  store.subscribeServiceEvents((e) => events.push(e));
  const toasts: ToastRequest[] = [];
  offs.push(subscribeToasts((t) => toasts.push(t)));
  const tracker = new CommandTracker(store, first.entity_id);
  const phases: string[] = [];
  const leave = tracker.subscribe(() => phases.push(tracker.get().phase));
  return { store, tracker, phases, events, toasts, leave };
}

let offs: Array<() => void> = [];
beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  offs.forEach((off) => off());
  offs = [];
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('a command on its way', () => {
  it('says what was asked at once, PENDING after a second, and confirms when the device reports', async () => {
    const { store, tracker } = setup(() => {});
    tracker.send(switchCommand(LIGHT, true));
    expect(tracker.get()).toEqual({ phase: 'asked', says: 'Turning on', value: 'on' });
    await vi.advanceTimersByTimeAsync(999);
    expect(tracker.get().phase).toBe('asked');
    await vi.advanceTimersByTimeAsync(1);
    expect(tracker.get()).toEqual({ phase: 'pending', says: 'Turning on', value: 'on' });
    // The call has long been accepted. Only the device's own report counts.
    await vi.advanceTimersByTimeAsync(3000);
    expect(tracker.get().phase).toBe('pending');
    store.setEntity(LIGHT, { state: 'on' });
    expect(tracker.get()).toEqual({ phase: 'confirmed' });
    await vi.advanceTimersByTimeAsync(600);
    expect(tracker.get().phase).toBe('idle');
  });

  it('goes straight to confirmed when the device answers during the call', () => {
    const { store, tracker, phases, toasts } = setup(() => store.setEntity(LIGHT, { state: 'on' }));
    tracker.send(switchCommand(LIGHT, true));
    expect(tracker.get().phase).toBe('confirmed');
    expect(phases).toEqual(['asked', 'confirmed']);
    expect(toasts).toEqual([]);
  });

  it('gives up after ten seconds without a report, for ten seconds, with a way to retry', async () => {
    const calls = vi.fn();
    const { tracker, toasts } = setup(calls);
    tracker.send(switchCommand(LIGHT, true));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(tracker.get()).toEqual({ phase: 'failed', reason: 'No response' });
    expect(toasts).toHaveLength(1);
    expect(toasts[0]).toMatchObject({ kind: 'error', title: 'Hall', detail: 'Turning on: No response' });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(tracker.get().phase).toBe('idle');
    toasts[0].action!.run();
    expect(calls).toHaveBeenCalledTimes(2);
    expect(tracker.get().phase).toBe('asked');
  });

  it('waits a minute for a garage door', async () => {
    const door = entity('cover.garage', 'closed');
    const { store, tracker } = setup(() => {}, door);
    tracker.send(coverCommand('open', door));
    await vi.advanceTimersByTimeAsync(59_000);
    expect(tracker.get().phase).toBe('pending');
    // Moving the right way is the answer. The rest is the device's own word.
    store.setEntity('cover.garage', { state: 'opening' });
    expect(tracker.get().phase).toBe('confirmed');
  });

  it('fails at once when Home Assistant refuses, and prints its reason', async () => {
    const refuse = () => Promise.reject({ code: 'not_found', message: 'Service not found' });
    const { tracker, toasts } = setup(refuse);
    tracker.send(switchCommand(LIGHT, true));
    await vi.advanceTimersByTimeAsync(0);
    expect(tracker.get()).toEqual({ phase: 'failed', reason: 'Service not found' });
    expect(toasts[0].detail).toBe('Turning on: Service not found');
  });

  it('says Sent for a scene, which never reports anything', async () => {
    const { tracker } = setup(() => {}, entity('scene.movie', 'unknown'));
    tracker.send({ domain: 'scene', service: 'turn_on' });
    await vi.advanceTimersByTimeAsync(0);
    expect(tracker.get().phase).toBe('delivered');
    await vi.advanceTimersByTimeAsync(2000);
    expect(tracker.get().phase).toBe('idle');
  });

  it('takes what the device says for a number it rounded or limited', async () => {
    const { store, tracker, toasts } = setup(() => {}, entity(LIGHT, 'on', { brightness: 128 }));
    tracker.send(dimCommand(1));
    await vi.advanceTimersByTimeAsync(500);
    // It does not go under 10%.
    store.setEntity(LIGHT, { attributes: { brightness: 26 } });
    expect(tracker.get().phase).toBe('asked');
    await vi.advanceTimersByTimeAsync(9500);
    expect(tracker.get().phase).toBe('idle');
    expect(toasts).toEqual([]);
  });

  it('lets a new command replace the one that is out', async () => {
    const answers: Array<(e?: unknown) => void> = [];
    const { tracker, toasts } = setup(() => new Promise<void>((_ok, fail) => answers.push(fail)));
    tracker.send(switchCommand(LIGHT, true));
    tracker.send(switchCommand(LIGHT, false));
    expect(tracker.get()).toEqual({ phase: 'asked', says: 'Turning off', value: 'off' });
    // The first one's refusal is no longer news.
    answers[0]({ message: 'Too late' });
    await vi.advanceTimersByTimeAsync(0);
    expect(tracker.get().phase).toBe('asked');
    expect(toasts).toEqual([]);
  });

  it('still reports a refusal after its pane is gone', async () => {
    let refuse: (e: unknown) => void = () => {};
    const { tracker, toasts, leave } = setup(() => new Promise<void>((_ok, fail) => (refuse = fail)));
    tracker.send(switchCommand(LIGHT, true));
    leave();
    refuse({ message: 'Unavailable' });
    await vi.advanceTimersByTimeAsync(0);
    expect(toasts).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('marks its own calls, so the toasts leave them to the pane', async () => {
    const { store, tracker, events } = setup(() => {});
    tracker.send(switchCommand(LIGHT, true));
    await store.callService('light', 'turn_on', undefined, { entity_id: LIGHT });
    expect(events.map(answeredByPane)).toEqual([true, false]);
  });
});

describe('the ready-made commands', () => {
  it('ask for a state, not for the other one', () => {
    expect(switchCommand('fan.attic', false)).toMatchObject({ domain: 'fan', service: 'turn_off' });
    // No turn_on to call.
    expect(switchCommand('valve.garden', true)).toMatchObject({ domain: 'valve', service: 'toggle' });
  });

  it('turn a light off at 0 and allow for its rounding', () => {
    expect(dimCommand(0)).toMatchObject({ service: 'turn_off' });
    const half = dimCommand(50);
    expect(half.data).toEqual({ brightness_pct: 50 });
    expect(half.done!(entity(LIGHT, 'on', { brightness: 127 }))).toBe(true);
    expect(half.done!(entity(LIGHT, 'on', { brightness: 200 }))).toBe(false);
  });

  it('know when a cover that was half open is moving', () => {
    const blinds = entity('cover.blinds', 'open', { current_position: 60 });
    const close = coverCommand('close', blinds);
    expect(close.done!(blinds)).toBe(false);
    expect(close.done!({ ...blinds, attributes: { current_position: 40 } })).toBe(true);
    expect(close.done!({ ...blinds, state: 'closing' })).toBe(true);
    expect(close.done!({ ...blinds, state: 'opening' })).toBe(false);
  });

  it('take a lock on its way for an answer', () => {
    expect(lockCommand(true).done!(entity('lock.door', 'locking'))).toBe(true);
    expect(lockCommand(true).done!(entity('lock.door', 'jammed'))).toBe(false);
  });
});
