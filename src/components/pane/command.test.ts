import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HassStore } from '../../hass';
import type { ServiceEvent } from '../../hass/HassStore';
import type { HassEntity } from '../../types';
import { subscribeToasts, type ToastRequest } from '../toasts';
import { modeCommand, rangeCommand, setpointCommand } from '../tiles/climate';
import { colorCommand } from '../tiles/lightColor';
import {
  CommandTracker,
  answeredByPane,
  askedNumber,
  askedText,
  isPending,
  type CommandSpec,
} from './command';
import {
  canSwitch,
  coverCan,
  coverCommand,
  coverIdle,
  dimCommand,
  lockCommand,
  switchCommand,
} from './commands';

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
  const withdrawn: ToastRequest[] = [];
  offs.push(
    subscribeToasts(
      (t) => toasts.push(t),
      (t) => withdrawn.push(t),
    ),
  );
  const tracker = new CommandTracker(store, first.entity_id);
  const phases: string[] = [];
  const leave = tracker.subscribe(() => phases.push(tracker.get().phase));
  return { store, tracker, phases, events, toasts, withdrawn, leave };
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
    const on = (pending: boolean) => [{ topic: 'power', value: 'on', pending }];
    expect(tracker.get()).toEqual({ phase: 'asked', says: 'Turning on', requests: on(false) });
    await vi.advanceTimersByTimeAsync(999);
    expect(tracker.get().phase).toBe('asked');
    await vi.advanceTimersByTimeAsync(1);
    expect(tracker.get()).toEqual({ phase: 'pending', says: 'Turning on', requests: on(true) });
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
    expect(tracker.get()).toEqual({ phase: 'failed', reason: 'No response', failed: 'Turning on' });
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
    expect(tracker.get()).toEqual({
      phase: 'failed',
      reason: 'Service not found',
      failed: 'Turning on',
    });
    expect(toasts[0].detail).toBe('Turning on: Service not found');
  });

  it('says Sent for a scene, which never reports anything', async () => {
    const { tracker } = setup(() => {}, entity('scene.movie', 'unknown'));
    tracker.send({ domain: 'scene', service: 'turn_on', says: 'Setting the scene' });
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
    expect(tracker.get()).toMatchObject({ phase: 'asked', says: 'Turning off' });
    expect(askedText(tracker.get(), 'power')).toBe('off');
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

describe('more than one thing at a time', () => {
  const thermostat = () => entity('climate.den', 'heat', { temperature: 68, fan_mode: 'auto' });
  const fan = (mode: string) => ({
    domain: 'climate',
    service: 'set_fan_mode',
    topic: 'fan',
    what: `Fan ${mode}`,
    value: mode,
    done: (e: HassEntity) => e.attributes.fan_mode === mode,
  });

  it('keeps the setpoint that is out when a fan mode is picked after it', async () => {
    const { store, tracker, toasts } = setup(() => {}, thermostat());
    tracker.send(setpointCommand(72));
    await vi.advanceTimersByTimeAsync(1200);
    tracker.send(fan('on'));
    expect(askedNumber(tracker.get(), 'setpoint')).toBe(72);
    expect(askedText(tracker.get(), 'fan')).toBe('on');
    expect(isPending(tracker.get(), 'setpoint')).toBe(true);
    expect(isPending(tracker.get(), 'fan')).toBe(false);
    // Each is answered by itself.
    store.setEntity('climate.den', { attributes: { fan_mode: 'on' } });
    expect(tracker.get().phase).toBe('confirmed');
    expect(askedNumber(tracker.get(), 'setpoint')).toBe(72);
    await vi.advanceTimersByTimeAsync(600);
    expect(tracker.get().phase).toBe('pending');
    store.setEntity('climate.den', { attributes: { temperature: 72 } });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(tracker.get()).toEqual({ phase: 'idle' });
    expect(toasts).toEqual([]);
  });

  it('reports the refusal of a setpoint although something else was asked for since', async () => {
    const answers: Array<(e: unknown) => void> = [];
    const { tracker, toasts } = setup(() => new Promise<void>((_ok, no) => answers.push(no)), thermostat());
    tracker.send(setpointCommand(72));
    await vi.advanceTimersByTimeAsync(400);
    tracker.send(modeCommand('off'));
    answers[0]({ message: 'Setpoint out of range' });
    await vi.advanceTimersByTimeAsync(0);
    expect(tracker.get().reason).toBe('Setpoint out of range');
    expect(toasts.map((t) => t.detail)).toEqual(['Target 72\u00b0: Setpoint out of range']);
    expect(askedText(tracker.get(), 'mode')).toBe('off');
  });

  it('starts the clock again for a command that takes the place of another', async () => {
    const { tracker, toasts } = setup(() => {}, entity(LIGHT, 'on', { brightness: 26 }));
    tracker.send(dimCommand(50));
    await vi.advanceTimersByTimeAsync(900);
    tracker.send(dimCommand(80));
    // One second after the first press the second one is a tenth old.
    await vi.advanceTimersByTimeAsync(200);
    expect(tracker.get().phase).toBe('asked');
    // And its own ten seconds are not over with those of the first.
    await vi.advanceTimersByTimeAsync(9000);
    expect(tracker.get().phase).toBe('pending');
    await vi.advanceTimersByTimeAsync(800);
    expect(toasts).toHaveLength(1);
  });

  it('forgets what a light will never report once it is turned off', async () => {
    const { store, tracker, toasts } = setup(() => {}, entity(LIGHT, 'on', { brightness: 128 }));
    tracker.send(colorCommand([120, 100]));
    tracker.send(dimCommand(80));
    expect(tracker.get().requests).toHaveLength(2);
    tracker.send(switchCommand(LIGHT, false));
    expect(tracker.get().requests).toHaveLength(1);
    store.setEntity(LIGHT, { state: 'off' });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(toasts).toEqual([]);
  });
});

describe('an answer that comes late', () => {
  it('takes "No response" off the pane, and the toast with it', async () => {
    const { store, tracker, withdrawn, toasts } = setup(() => {});
    tracker.send(switchCommand(LIGHT, true));
    await vi.advanceTimersByTimeAsync(10_600);
    expect(tracker.get().phase).toBe('failed');
    store.setEntity(LIGHT, { state: 'on' });
    expect(tracker.get()).toEqual({ phase: 'confirmed' });
    expect(withdrawn).toEqual(toasts);
    await vi.advanceTimersByTimeAsync(600);
    expect(tracker.get().phase).toBe('idle');
  });

  it('takes the toast down also when the pane has stopped talking about it', async () => {
    const { store, tracker, withdrawn, phases } = setup(() => {});
    tracker.send(switchCommand(LIGHT, true));
    await vi.advanceTimersByTimeAsync(25_000);
    expect(tracker.get().phase).toBe('idle');
    const before = phases.length;
    store.setEntity(LIGHT, { state: 'on' });
    expect(withdrawn).toHaveLength(1);
    expect(phases).toHaveLength(before);
  });

  it('is not told twice when the refusal comes after the time was up', async () => {
    let refuse: (e: unknown) => void = () => {};
    const { tracker, toasts } = setup(() => new Promise<void>((_ok, no) => (refuse = no)));
    tracker.send(switchCommand(LIGHT, true));
    await vi.advanceTimersByTimeAsync(12_000);
    refuse({ message: 'Failed to send request: device did not respond' });
    await vi.advanceTimersByTimeAsync(0);
    expect(toasts).toHaveLength(1);
  });

  it('does not make a failure of what the device has already done', async () => {
    let refuse: (e: unknown) => void = () => {};
    const { store, tracker, toasts } = setup(() => new Promise<void>((_ok, no) => (refuse = no)));
    tracker.send(switchCommand(LIGHT, true));
    store.setEntity(LIGHT, { state: 'on' });
    await vi.advanceTimersByTimeAsync(5000);
    refuse({ message: 'Timed out' });
    await vi.advanceTimersByTimeAsync(0);
    expect(toasts).toEqual([]);
    expect(tracker.get().phase).toBe('idle');
  });
});

describe('a command about something that is not in the state of the entity', () => {
  // A list whose tasks come by another way.
  const LIST = 'todo.shopping';
  function list(handler: Handler = () => {}) {
    const done = new Set<string>();
    const watchers = new Set<() => void>();
    const follows = (id: string) => ({
      watch: (look: () => void) => {
        watchers.add(look);
        return () => watchers.delete(look);
      },
      done: () => done.has(id),
    });
    const tick = (id: string): CommandSpec => ({
      domain: 'todo',
      service: 'update_item',
      data: { item: id },
      what: `Ticking off, ${id}`,
      topic: id,
      value: 'completed',
      follows: follows(id),
    });
    const report = (...ids: string[]) => {
      ids.forEach((id) => done.add(id));
      [...watchers].forEach((look) => look());
    };
    return { ...setup(handler, entity(LIST, '2')), tick, report, watchers };
  }

  it('is done when that says so, and not when the entity changes', async () => {
    const { store, tracker, tick, report, watchers } = list();
    tracker.send(tick('milk'));
    tracker.send(tick('eggs'));
    await vi.advanceTimersByTimeAsync(1000);
    store.setEntity(LIST, { state: '1' });
    expect(tracker.get().requests?.map((r) => r.topic)).toEqual(['milk', 'eggs']);
    // News about something else.
    report();
    expect(tracker.get().requests).toHaveLength(2);
    report('milk');
    expect(tracker.get()).toEqual({
      phase: 'confirmed',
      requests: [{ topic: 'eggs', value: 'completed', pending: true }],
    });
    report('eggs');
    await vi.advanceTimersByTimeAsync(600);
    expect(tracker.get().phase).toBe('idle');
    expect(watchers.size).toBe(0);
  });

  it('may be done by the time the call returns', () => {
    const { tracker, tick, report, phases } = list(() => report('milk'));
    tracker.send(tick('milk'));
    expect(phases).toEqual(['asked', 'confirmed']);
  });

  it('fails like any other, takes a late answer, and can be sent again', async () => {
    const calls = vi.fn();
    const { tracker, tick, report, toasts, withdrawn, watchers } = list(calls);
    tracker.send(tick('milk'));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(tracker.get()).toMatchObject({ phase: 'failed', reason: 'No response' });
    expect(toasts[0].detail).toBe('Ticking off, milk: No response');
    toasts[0].action!.run();
    expect(calls).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(10_000);
    report('milk');
    expect(tracker.get().phase).toBe('confirmed');
    expect(withdrawn).toEqual(toasts);
    expect(watchers.size).toBe(0);
  });

  it('is not done by a list that has gone', () => {
    const { store, tracker, tick, report } = list();
    tracker.send(tick('milk'));
    store.setEntity(LIST, { state: 'unavailable' });
    report('milk');
    expect(tracker.get().phase).toBe('asked');
  });

  it('stops looking when the pane goes', () => {
    const { tracker, tick, leave, watchers } = list();
    tracker.send(tick('milk'));
    expect(watchers.size).toBe(1);
    leave();
    expect(watchers.size).toBe(0);
  });
});

describe('a command about the house', () => {
  const dismiss: CommandSpec = {
    domain: 'persistent_notification',
    service: 'dismiss',
    data: { notification_id: 'backup' },
    what: 'Dismissing, Backup failed',
    follows: { watch: () => () => {}, done: () => false },
  };

  it('has no target, and goes to Home Assistant when there is one', async () => {
    const store = new HassStore();
    const [demo, live] = [vi.fn(), vi.fn()];
    store.setServiceHandler(demo);
    store.setLiveServiceHandler(live);
    const tracker = new CommandTracker(store, '');
    tracker.send(dismiss);
    expect(demo).toHaveBeenCalledWith('persistent_notification', 'dismiss', dismiss.data, {});
    store.syncFromLive({ [LIGHT]: entity(LIGHT, 'on') });
    tracker.send(dismiss);
    expect(live).toHaveBeenCalledTimes(1);
    expect(demo).toHaveBeenCalledTimes(1);
  });

  it('says who did not answer', async () => {
    const { toasts } = setup(() => {});
    const store = new HassStore();
    store.setServiceHandler(() => {});
    const tracker = new CommandTracker(store, '');
    tracker.subscribe(() => {});
    tracker.send(dismiss);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(toasts[0]).toMatchObject({
      title: 'Home Assistant',
      detail: 'Dismissing, Backup failed: No response',
    });
  });
});

describe('what counts as done', () => {
  it('is not dropping off the network', async () => {
    const { store, tracker, toasts } = setup(() => {});
    tracker.send(switchCommand(LIGHT, true));
    store.setEntity(LIGHT, { state: 'unavailable' });
    expect(tracker.get().phase).toBe('asked');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(toasts).toHaveLength(1);
  });

  it('is a range the thermostat rounded, or held to its own limits', async () => {
    const first = entity('climate.den', 'heat_cool', { target_temp_low: 68, target_temp_high: 76 });
    const { store, tracker, toasts } = setup(() => {}, first);
    tracker.send(rangeCommand(69, 76));
    store.setEntity('climate.den', { attributes: { target_temp_low: 68.9, target_temp_high: 76.1 } });
    expect(tracker.get().phase).toBe('confirmed');
    await vi.advanceTimersByTimeAsync(600);
    // It does not go under 75.
    tracker.send(rangeCommand(69, 72));
    store.setEntity('climate.den', { attributes: { target_temp_high: 75 } });
    expect(tracker.get().phase).toBe('asked');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(tracker.get().phase).toBe('idle');
    expect(toasts).toEqual([]);
  });
});

describe('the ready-made commands', () => {
  it('ask for a state, not for the other one', () => {
    expect(switchCommand('fan.attic', false)).toMatchObject({ domain: 'fan', service: 'turn_off' });
    // By the names they have. None of these has a toggle of its own.
    expect(switchCommand('valve.garden', true)).toMatchObject({ domain: 'valve', service: 'open_valve' });
    expect(switchCommand('lock.shed', false)).toMatchObject({ domain: 'lock', service: 'lock' });
    expect(switchCommand('group.downstairs', false)).toMatchObject({
      domain: 'homeassistant',
      service: 'turn_off',
    });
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

  it('press a cover the way Home Assistant does', () => {
    const cover = (state: string, attributes: Record<string, unknown> = {}) =>
      entity('cover.den', state, attributes);
    const idle = (e: HassEntity) => (['open', 'stop', 'close'] as const).map((a) => coverIdle(e, a));
    // Says open and has no position: it may be half open. Stop works always.
    expect(idle(cover('open', { supported_features: 11 }))).toEqual([false, false, false]);
    expect(idle(cover('closed', { supported_features: 11 }))).toEqual([false, false, true]);
    expect(idle(cover('open', { current_position: 100 }))).toEqual([true, false, false]);
    expect(idle(cover('closed', { current_position: 0 }))).toEqual([false, false, true]);
    // A guess is never sure.
    expect(idle(cover('closed', { assumed_state: true }))).toEqual([false, false, false]);
    expect(coverCan(cover('open', { supported_features: 3 }), 'stop')).toBe(false);
  });

  it('do not wait for a cover that has nothing to report', async () => {
    const shade = entity('cover.shade', 'open', { supported_features: 11 });
    const { tracker, toasts } = setup(() => {}, shade);
    // It does not say that it moves, so standing still is no news.
    tracker.send(coverCommand('stop', shade));
    await vi.advanceTimersByTimeAsync(0);
    expect(tracker.get().phase).toBe('delivered');
    // Half open, as far as anybody knows, and still open afterwards.
    tracker.send(coverCommand('open', shade));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(toasts).toEqual([]);
    expect(coverCommand('stop', { ...shade, state: 'opening' }).done).toBeDefined();
  });

  it('turn the slats of a cover that has nothing else', () => {
    const slats = entity('cover.slats', 'open', { supported_features: 240, current_tilt_position: 40 });
    const close = coverCommand('close', slats);
    expect(close.service).toBe('close_cover_tilt');
    expect(close.done!({ ...slats, attributes: { current_tilt_position: 0 } })).toBe(true);
    expect(coverCommand('close', entity('valve.garden', 'open')).service).toBe('close_valve');
  });

  it('are not offered to something that cannot be switched', () => {
    expect(canSwitch(entity(LIGHT, 'off'), true)).toBe(true);
    expect(canSwitch(entity('group.downstairs', 'on'), false)).toBe(true);
    expect(canSwitch(entity('group.family', 'home'), false)).toBe(false);
    expect(canSwitch(entity('binary_sensor.door', 'on'), false)).toBe(false);
    expect(canSwitch(entity('vacuum.den', 'cleaning'), false)).toBe(false);
    expect(canSwitch(entity('lock.front', 'locked', { code_format: '^\\d{4}$' }), true)).toBe(false);
  });

  it('take a lock on its way for an answer', () => {
    expect(lockCommand(true).done!(entity('lock.door', 'locking'))).toBe(true);
    expect(lockCommand(true).done!(entity('lock.door', 'jammed'))).toBe(false);
  });
});
