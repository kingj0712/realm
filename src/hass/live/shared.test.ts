import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HassEntity, HassLike } from '../../types';
import { HassStore } from '../HassStore';
import { MINUTE_MS } from '../historySeries';
import { FakeConnection, fakeEntity, fakeHass } from './fakeHass';
import { UNKNOWN_COMMAND } from './link';
import {
  CHANGE_GAP_MS,
  KEEP_MS,
  every,
  type LiveQuery,
  type RequestSource,
  type SubscriptionSource,
} from './shared';

// A list of names, the simplest thing that can be asked for.
type Names = string[];
const LIST = 'todo.shopping';

const subscription = (more: Partial<SubscriptionSource<Names>> = {}): SubscriptionSource<Names> => ({
  kind: 'subscription',
  message: (now) => ({ type: 'todo/item/subscribe', entity_id: LIST, asked_at: now }),
  read: (message) => {
    const { items } = message as { items: Names | null | undefined };
    if (items === null) return 'failed';
    return items === undefined ? 'none' : { data: items };
  },
  ...more,
});

const request = (more: Partial<RequestSource<Names>> = {}): RequestSource<Names> => ({
  kind: 'request',
  ask: (link) => link.get('lists/shopping'),
  read: (answer) => (Array.isArray(answer) ? { data: answer as Names } : 'failed'),
  next: every(15 * MINUTE_MS),
  ...more,
});

const query = (more: Partial<LiveQuery<Names>> = {}): LiveQuery<Names> => ({
  key: `todo:${LIST}`,
  entityId: LIST,
  live: subscription(),
  sample: { kind: 'entity', read: ([entity]) => ({ data: entity?.attributes.items as Names }) },
  ...more,
});

function house(more: { hass?: Partial<HassLike>; loaded?: string[]; connection?: FakeConnection } = {}) {
  const connection = more.connection ?? new FakeConnection();
  const store = new HassStore({
    'todo.sample': fakeEntity('todo.sample', '2', { items: ['Eggs', 'Flour'] }),
  });
  const list = fakeEntity(LIST, '1');
  const other = fakeEntity('sun.sun', 'up');
  let hass: HassLike = { ...fakeHass(connection, [], more.loaded), ...more.hass };
  // What main.tsx does with every new `hass`.
  const sync = (...entities: HassEntity[]) => {
    hass = { ...hass, states: Object.fromEntries([...entities, other].map((e) => [e.entity_id, e])) };
    store.setLiveLink(hass);
    store.syncFromLive(hass.states!);
  };
  sync(list);
  const watch = (q: LiveQuery<Names> = query(), hides = true) => {
    const told = vi.fn();
    const off = store.liveData.watch(q, hides, told);
    return { told, off, read: () => store.liveData.read(q, hides) };
  };
  return { connection, store, list, sync, watch, hass: () => hass };
}

const settle = () => vi.advanceTimersByTimeAsync(0);
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const ready = (...data: Names) => ({ phase: 'ready', data });
const phase = (name: string) => ({ phase: name, data: null });

let warned: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 24, 15, 0));
  warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('one subscription per question', () => {
  it('is shared by two panes', async () => {
    const { connection, watch } = house();
    const [one, two] = [watch(), watch()];
    expect(one.read()).toEqual(phase('waiting'));
    await settle();
    connection.last.send({ items: ['Milk'] });
    expect(connection.asked).toHaveLength(1);
    expect(one.read()).toEqual(ready('Milk'));
    expect(two.read()).toBe(one.read());
    expect([one.told, two.told].map((told) => told.mock.calls.length)).toEqual([1, 1]);

    // One goes, the other still hears everything.
    one.off();
    await pass(2 * KEEP_MS);
    connection.last.send({ items: [] });
    expect(two.read()).toEqual(ready());
    expect(one.told).toHaveBeenCalledTimes(1);
    expect(connection.last.ended).toBe(0);
  });

  it('takes a message that is here before the subscription is confirmed', async () => {
    const { connection, watch } = house();
    connection.reply = () => 'hold';
    const pane = watch();
    connection.last.send({ items: ['Milk'] });
    expect(pane.read()).toEqual(ready('Milk'));
    connection.last.accept();
    await settle();
    expect(connection.last.ended).toBe(0);
  });

  it('says nothing about an answer that is the same again', async () => {
    const { connection, watch } = house();
    const pane = watch();
    connection.last.send({ items: ['Milk'] });
    const before = pane.read();
    connection.last.send({ items: ['Milk'] });
    expect(pane.read()).toBe(before);
    expect(pane.told).toHaveBeenCalledTimes(1);
  });

  it('is kept for a pane that is back within 30 seconds', async () => {
    const { connection, watch } = house();
    const pane = watch();
    await settle();
    connection.last.send({ items: ['Milk'] });
    pane.off();
    await pass(KEEP_MS - 1);
    // Still listening in the meantime.
    connection.last.send({ items: ['Milk', 'Bread'] });
    const back = watch();
    expect(back.read()).toEqual(ready('Milk', 'Bread'));
    await pass(10 * KEEP_MS);
    expect(connection.asked).toHaveLength(1);
    expect(connection.last.ended).toBe(0);
  });

  it('ends 30 seconds after the last pane went, and lets go of the connection', async () => {
    const { connection, watch } = house();
    const [one, two] = [watch(), watch()];
    await settle();
    connection.last.send({ items: ['Milk'] });
    one.off();
    await pass(20_000);
    two.off();
    // Going twice is going once.
    one.off();
    await pass(KEEP_MS - 1);
    expect(connection.last.ended).toBe(0);
    await pass(1);
    expect(connection.last.ended).toBe(1);
    expect(connection.listening()).toBe(0);
    // Nobody has been listening, so what was known is not known any more.
    const later = watch();
    expect(later.read()).toEqual(phase('waiting'));
    expect(connection.asked).toHaveLength(2);
  });

  it('ends one that is confirmed after everybody has gone', async () => {
    const { connection, watch } = house();
    connection.reply = () => 'hold';
    const pane = watch();
    pane.off();
    await pass(KEEP_MS);
    const late = connection.last;
    expect(late.ended).toBe(0);
    late.accept();
    await settle();
    expect(late.ended).toBe(1);
    // Neither does it bring the answer back to life, or a refusal a new try.
    late.send({ items: ['Milk'] });
    expect(pane.read()).toEqual(phase('waiting'));
    await pass(60 * MINUTE_MS);
    expect(connection.asked).toHaveLength(1);
  });

  it('does not try again for nobody after a refusal that came late', async () => {
    const { connection, watch } = house();
    connection.reply = () => 'hold';
    watch().off();
    await pass(KEEP_MS);
    connection.last.refuse('unknown_error');
    await pass(60 * MINUTE_MS);
    expect(connection.asked).toHaveLength(1);
    expect(warned).not.toHaveBeenCalled();
  });

  it('is not asked again because hass is set again', async () => {
    const { connection, watch, sync, list } = house();
    const pane = watch();
    await settle();
    connection.last.send({ items: ['Milk'] });
    for (let i = 0; i < 20; i += 1) sync({ ...list, attributes: { seen: i } });
    expect(connection.asked).toHaveLength(1);
    expect(connection.listening()).toBe(2);
    expect(pane.told).toHaveBeenCalledTimes(1);
  });
});

describe('a refusal', () => {
  it('is tried again after 1, 2, 4, 8 and then every 15 minutes', async () => {
    const { connection, watch } = house();
    connection.reply = () => ({ refuse: 'unknown_error' });
    const pane = watch();
    await settle();
    expect(pane.read()).toEqual(phase('error'));
    let asked = 1;
    for (const minutes of [1, 2, 4, 8, 15, 15, 15]) {
      await pass(minutes * MINUTE_MS - 1);
      expect(connection.asked).toHaveLength(asked);
      await pass(1);
      asked += 1;
      expect(connection.asked).toHaveLength(asked);
    }
    expect(connection.asked.map(({ message }) => message.asked_at)).toHaveLength(8);
    // Said once, in the console and to the pane.
    expect(warned).toHaveBeenCalledTimes(1);
    expect(pane.told).toHaveBeenCalledTimes(1);

    // Accepted: the next refusal starts at one minute again.
    connection.reply = () => 'accept';
    await pass(15 * MINUTE_MS);
    connection.last.send({ items: ['Milk'] });
    expect(pane.read()).toEqual(ready('Milk'));
    await pass(60 * MINUTE_MS);
    expect(connection.asked).toHaveLength(9);
  });

  it('keeps what was there', async () => {
    const { connection, watch } = house();
    const pane = watch();
    await settle();
    connection.last.send({ items: ['Milk'] });
    connection.reply = () => ({ refuse: 'unknown_error' });
    connection.lose();
    connection.restore();
    await pass(5 * MINUTE_MS);
    expect(connection.asked.length).toBeGreaterThan(2);
    expect(pane.read()).toEqual(ready('Milk'));
  });

  it('is what a message that makes no sense is taken for', async () => {
    const { connection, watch } = house();
    const pane = watch(
      query({
        live: subscription({
          read: (message) => ({ data: (message as { items: { name: string }[] }).items.map((i) => i.name) }),
        }),
      }),
    );
    connection.last.send({});
    expect(pane.read()).toEqual(phase('error'));
    expect(warned).toHaveBeenCalledTimes(1);
    // The subscription is fine, and the next one can be read.
    connection.last.send({ items: [{ name: 'Milk' }] });
    expect(pane.read()).toEqual(ready('Milk'));
    connection.last.send({});
    expect(pane.read()).toEqual(ready('Milk'));
  });
});

describe('the connection', () => {
  it('is lost and comes back: nothing empties, nothing doubles', async () => {
    const { connection, watch } = house();
    const pane = watch();
    await settle();
    const first = connection.last;
    first.send({ items: ['Milk'] });
    connection.lose();
    expect(pane.read()).toEqual(ready('Milk'));
    await pass(20 * MINUTE_MS);
    expect(connection.asked).toHaveLength(1);
    connection.restore();
    // At once, and with today's message.
    expect(connection.asked).toHaveLength(2);
    expect(connection.last.message.asked_at).toBe(Date.now());
    await settle();
    expect(pane.read()).toEqual(ready('Milk'));
    connection.last.send({ items: ['Milk', 'Bread'] });
    expect(pane.read()).toEqual(ready('Milk', 'Bread'));
    // It ended with its connection. Nothing may be sent about it on the new one.
    expect(first.ended).toBe(0);
    // A straggler of the old one.
    first.send({ items: [] });
    expect(pane.read()).toEqual(ready('Milk', 'Bread'));
    expect(pane.told).toHaveBeenCalledTimes(2);
  });

  it('comes back in the middle of a wait: asked at once, and the wait starts over', async () => {
    const { connection, watch } = house();
    connection.reply = () => ({ refuse: 'unknown_error' });
    watch();
    await pass(7 * MINUTE_MS);
    expect(connection.asked).toHaveLength(4);
    connection.lose();
    connection.restore();
    expect(connection.asked).toHaveLength(5);
    await pass(MINUTE_MS);
    expect(connection.asked).toHaveLength(6);
  });

  it('is lost before the first answer, which then never comes', async () => {
    const { connection, watch } = house();
    connection.reply = () => 'hold';
    const pane = watch();
    connection.lose();
    connection.reply = () => 'accept';
    connection.restore();
    await settle();
    expect(connection.asked).toHaveLength(2);
    connection.last.send({ items: ['Milk'] });
    expect(pane.read()).toEqual(ready('Milk'));
  });

  it('is not there yet: nothing is asked until it is', async () => {
    const connection = new FakeConnection();
    connection.connected = false;
    const { watch } = house({ connection });
    const pane = watch();
    await pass(20 * MINUTE_MS);
    expect(connection.asked).toHaveLength(0);
    expect(pane.read()).toEqual(phase('waiting'));
    connection.restore();
    expect(connection.asked).toHaveLength(1);
  });

  it('comes back while the pane is on another tab', async () => {
    const { connection, watch } = house();
    const pane = watch();
    await settle();
    connection.last.send({ items: ['Milk'] });
    pane.off();
    connection.lose();
    connection.restore();
    await settle();
    expect(watch().read()).toEqual(ready('Milk'));
    expect(connection.asked).toHaveLength(2);
    expect(connection.last.ended).toBe(0);
  });
});

describe('a command this version does not have', () => {
  const none: FakeConnection['reply'] = ({ type }) =>
    type === 'todo/item/subscribe' ? { refuse: UNKNOWN_COMMAND } : 'accept';

  it('is left out, and not asked for again', async () => {
    const { connection, watch } = house();
    connection.reply = none;
    const pane = watch();
    await settle();
    expect(pane.read()).toEqual(phase('none'));
    await pass(60 * MINUTE_MS);
    connection.lose();
    connection.restore();
    await settle();
    // Another list, the same command.
    const other = watch(query({ key: 'todo:other' }));
    await settle();
    expect(other.read()).toEqual(phase('none'));
    expect(connection.asked).toHaveLength(1);
    expect(warned).not.toHaveBeenCalled();
  });

  it('gives way to the older one', async () => {
    const callApi = vi.fn(async () => ['Milk']);
    const { connection, watch } = house({ hass: { callApi: callApi as HassLike['callApi'] } });
    connection.reply = none;
    const q = query({ live: subscription({ older: request() }) });
    const pane = watch(q);
    expect(pane.read()).toEqual(phase('waiting'));
    await settle();
    expect(pane.read()).toEqual(ready('Milk'));
    expect(callApi).toHaveBeenCalledTimes(1);
    await pass(15 * MINUTE_MS);
    expect(callApi).toHaveBeenCalledTimes(2);
    connection.lose();
    connection.restore();
    await settle();
    expect(callApi).toHaveBeenCalledTimes(3);
    // Of the first one only the one question that found it out.
    expect(connection.asked).toHaveLength(1);
    expect(pane.told).toHaveBeenCalledTimes(1);
  });

  // Home Assistant opens its websocket seconds before the integrations are loaded, and
  // gives the same answer until they are.
  it('may only not be there yet, after a restart', async () => {
    const callApi = vi.fn(async () => ['Old']);
    const loaded = ['weather'];
    const { connection, watch } = house({ loaded, hass: { callApi: callApi as HassLike['callApi'] } });
    const q = query({ live: subscription({ older: request() }) });
    const pane = watch(q);
    await settle();
    connection.last.send({ items: ['Milk'] });
    connection.reply = none;
    connection.lose();
    connection.restore();
    await settle();
    expect(pane.read()).toEqual(ready('Milk'));
    const fresh = watch(query({ key: 'todo:other' }));
    await settle();
    expect(fresh.read()).toEqual(phase('none'));
    loaded.push('todo');
    connection.reply = () => 'accept';
    await pass(MINUTE_MS);
    connection.last.send({ items: ['Bread'] });
    expect(fresh.read()).toEqual(ready('Bread'));
    expect(callApi).not.toHaveBeenCalled();
    expect(warned).not.toHaveBeenCalled();
  });
});

describe('the entity', () => {
  it('is gone, and its data with it', async () => {
    const { connection, watch, sync, list } = house();
    const [one, two] = [watch(), watch()];
    await settle();
    connection.last.send({ items: ['Milk'] });
    sync();
    expect([one.read(), two.read()]).toEqual([phase('none'), phase('none')]);
    expect(one.told).toHaveBeenCalledTimes(2);
    // At once. There is nothing to keep it for.
    expect(connection.asked[0].ended).toBe(1);
    expect(connection.listening()).toBe(0);
    one.off();
    await pass(2 * KEEP_MS);

    // And there again, with the pane still open.
    sync(list);
    expect(two.read()).toEqual(phase('waiting'));
    expect(connection.asked).toHaveLength(2);
    await settle();
    connection.last.send({ items: ['Bread'] });
    expect(two.read()).toEqual(ready('Bread'));
    two.off();
    await pass(KEEP_MS);
    expect(connection.last.ended).toBe(1);
  });

  it('goes while nobody is looking', async () => {
    const { connection, watch, sync, list } = house();
    const pane = watch();
    await settle();
    connection.last.send({ items: ['Milk'] });
    pane.off();
    sync();
    expect(connection.last.ended).toBe(1);
    sync(list);
    expect(watch().read()).toEqual(phase('waiting'));
  });

  it('was never there', () => {
    const { connection, watch } = house();
    expect(watch(query({ entityId: 'todo.nothing' })).read()).toEqual(phase('none'));
    expect(watch(query({ entityId: '' })).read()).toEqual(phase('none'));
    expect(connection.asked).toHaveLength(0);
  });

  // An integration that is reloaded forgets who had subscribed.
  it('is back from unavailable: asked again, with the old answer until the new one', async () => {
    const { connection, watch, sync, list } = house();
    const pane = watch();
    await settle();
    connection.last.send({ items: ['Milk'] });
    sync({ ...list, state: 'unavailable' });
    expect(connection.asked).toHaveLength(1);
    expect(pane.read()).toEqual(ready('Milk'));
    sync({ ...list, state: '2' });
    expect(connection.asked).toHaveLength(2);
    expect(connection.asked[0].ended).toBe(1);
    expect(pane.read()).toEqual(ready('Milk'));
    await settle();
    connection.last.send({ items: ['Milk', 'Bread'] });
    expect(pane.read()).toEqual(ready('Milk', 'Bread'));
    // Any other change is none of its business.
    sync({ ...list, state: '3', last_changed: new Date().toISOString() });
    await pass(MINUTE_MS);
    expect(connection.asked).toHaveLength(2);
  });

  // Reloading a local list takes twelve milliseconds, and the page never sees it gone.
  it('has been away so briefly that only its time has changed', async () => {
    const { connection, watch, sync, list } = house();
    const pane = watch();
    connection.last.send({ items: ['Milk'] });
    await pass(MINUTE_MS);
    for (let i = 0; i < 8; i += 1) {
      sync({ ...list, last_changed: new Date().toISOString() });
      await pass(1000);
    }
    expect(connection.asked).toHaveLength(2);
    expect(connection.asked[0].ended).toBe(1);
    expect(pane.read()).toEqual(ready('Milk'));
    // For one that is stamped all the time: at most every ten seconds.
    await pass(2000);
    expect(connection.asked).toHaveLength(3);
    await pass(MINUTE_MS);
    expect(connection.asked).toHaveLength(3);
  });
});

describe('a request', () => {
  const asks = (answer: () => Promise<unknown> = async () => ['Milk']) => {
    const callApi = vi.fn(answer);
    return { callApi, hass: { callApi: callApi as HassLike['callApi'] } };
  };

  it('is repeated when its time has come', async () => {
    const { callApi, hass } = asks();
    const { watch } = house({ hass });
    // At 12 past the hour. It is three o'clock.
    const next = (now: number) => {
      const at = new Date(now);
      return at.setMinutes(at.getMinutes() < 12 ? 12 : 72, 0, 0);
    };
    const pane = watch(query({ live: request({ next }) }));
    await settle();
    expect(pane.read()).toEqual(ready('Milk'));
    await pass(12 * MINUTE_MS - 1);
    expect(callApi).toHaveBeenCalledTimes(1);
    await pass(1);
    expect(callApi).toHaveBeenCalledTimes(2);
    await pass(60 * MINUTE_MS);
    expect(callApi).toHaveBeenCalledTimes(3);
    expect(pane.told).toHaveBeenCalledTimes(1);
    pane.off();
    await pass(120 * MINUTE_MS);
    expect(callApi).toHaveBeenCalledTimes(3);
  });

  it('never runs wild on a time that has passed', async () => {
    const { callApi, hass } = asks();
    const { watch } = house({ hass });
    watch(query({ live: request({ next: () => 0 }) }));
    await pass(MINUTE_MS);
    expect(callApi).toHaveBeenCalledTimes(1 + MINUTE_MS / CHANGE_GAP_MS);
  });

  it('follows the entity when it is asked to, at most every ten seconds', async () => {
    const { callApi, hass } = asks();
    const { watch, sync, list } = house({ hass });
    watch(query({ live: request({ withEntity: true }) }));
    await pass(MINUTE_MS);
    expect(callApi).toHaveBeenCalledTimes(1);
    sync({ ...list, state: '2' });
    await settle();
    expect(callApi).toHaveBeenCalledTimes(2);
    for (let i = 0; i < 9; i += 1) {
      sync({ ...list, state: String(3 + i) });
      await pass(1000);
    }
    expect(callApi).toHaveBeenCalledTimes(2);
    await pass(1000);
    expect(callApi).toHaveBeenCalledTimes(3);
    // That was the last change, so the next one is at its own time.
    await pass(15 * MINUTE_MS - 1);
    expect(callApi).toHaveBeenCalledTimes(3);
    await pass(1);
    expect(callApi).toHaveBeenCalledTimes(4);
  });

  it('leaves the entity alone when it is not', async () => {
    const { callApi, hass } = asks();
    const { watch, sync, list } = house({ hass });
    watch(query({ live: request() }));
    await pass(MINUTE_MS);
    sync({ ...list, state: '2' });
    await pass(MINUTE_MS);
    expect(callApi).toHaveBeenCalledTimes(1);
  });

  it('is made once more when the entity changed while it was out', async () => {
    let answer: (value: unknown) => void = () => {};
    const { callApi, hass } = asks(() => new Promise((resolve) => (answer = resolve)));
    const { watch, sync, list } = house({ hass });
    const pane = watch(query({ live: request({ withEntity: true }) }));
    await settle();
    sync({ ...list, state: '2' });
    await pass(CHANGE_GAP_MS);
    expect(callApi).toHaveBeenCalledTimes(1);
    answer(['Milk']);
    await settle();
    expect(pane.read()).toEqual(ready('Milk'));
    expect(callApi).toHaveBeenCalledTimes(2);
  });

  it('waits its turn after a failure, whatever the entity does', async () => {
    const { callApi, hass } = asks(() => Promise.reject({ status_code: 502 }));
    const { watch, sync, list } = house({ hass });
    const pane = watch(query({ live: request({ withEntity: true }) }));
    await settle();
    expect(pane.read()).toEqual(phase('error'));
    for (let i = 0; i < 59; i += 1) {
      await pass(1000);
      sync({ ...list, state: String(i) });
    }
    expect(callApi).toHaveBeenCalledTimes(1);
    await pass(1000);
    expect(callApi).toHaveBeenCalledTimes(2);
    await pass(2 * MINUTE_MS);
    expect(callApi).toHaveBeenCalledTimes(3);
  });

  it('counts an answer that is no answer as a failure', async () => {
    const answers: unknown[] = [null, ['Milk'], null];
    const { callApi, hass } = asks(async () => answers.shift());
    const { watch } = house({ hass });
    const pane = watch(query({ live: request() }));
    await settle();
    expect(pane.read()).toEqual(phase('error'));
    await pass(MINUTE_MS);
    expect(pane.read()).toEqual(ready('Milk'));
    await pass(15 * MINUTE_MS);
    expect(pane.read()).toEqual(ready('Milk'));
    await pass(MINUTE_MS);
    expect(callApi).toHaveBeenCalledTimes(4);
  });

  it('throws an answer away that belongs to the connection before', async () => {
    const answers: Array<(value: unknown) => void> = [];
    const { hass } = asks(() => new Promise((resolve) => answers.push(resolve)));
    const { connection, watch } = house({ hass });
    const pane = watch(query({ live: request() }));
    await settle();
    connection.lose();
    connection.restore();
    await settle();
    answers[1](['New']);
    await settle();
    answers[0](['Old']);
    await settle();
    expect(pane.read()).toEqual(ready('New'));
  });
});

describe('a source that sends changes', () => {
  const adding = subscription({
    read: (message, soFar) => {
      const { events, partial } = message as { events: Names; partial?: boolean };
      return { data: [...(soFar ?? []), ...events], more: partial };
    },
  });

  it('adds them up, and starts over after a reconnect', async () => {
    const { connection, watch } = house();
    const pane = watch(query({ live: adding }));
    await settle();
    // The past comes in two parts. Half of it is not shown.
    connection.last.send({ events: ['a', 'b'], partial: true });
    expect(pane.read()).toEqual(phase('waiting'));
    connection.last.send({ events: ['c'] });
    expect(pane.read()).toEqual(ready('a', 'b', 'c'));
    connection.last.send({ events: ['d'] });
    expect(pane.read()).toEqual(ready('a', 'b', 'c', 'd'));
    connection.lose();
    connection.restore();
    await settle();
    connection.last.send({ events: ['a', 'b', 'c'], partial: true });
    expect(pane.read()).toEqual(ready('a', 'b', 'c', 'd'));
    connection.last.send({ events: ['d', 'e'] });
    expect(pane.read()).toEqual(ready('a', 'b', 'c', 'd', 'e'));
  });
});

describe('the same question over another window', () => {
  const week = (day: string) => query({ key: `agenda:${day}`, family: 'agenda' });

  it('shows what the last one knew until it has an answer', async () => {
    const { connection, store, watch } = house();
    const monday = watch(week('monday'));
    await settle();
    connection.last.send({ items: ['Dentist'] });
    // Already at the first render, before anything has subscribed.
    expect(store.liveData.read(week('tuesday'), true)).toEqual(ready('Dentist'));
    monday.off();
    const tuesday = watch(week('tuesday'));
    expect(tuesday.read()).toBe(monday.read());
    await settle();
    connection.last.send({ items: ['Plumber'] });
    expect(tuesday.read()).toEqual(ready('Plumber'));
    await pass(KEEP_MS);
    expect(connection.asked.map(({ ended }) => ended)).toEqual([1, 0]);
    expect(watch(query({ key: 'agenda:other', family: 'another' })).read()).toEqual(phase('waiting'));
  });
});

describe('what is in the store already', () => {
  const sample = query({ key: 'todo:sample', entityId: 'todo.sample' });
  const alone = () => new HassStore({ 'todo.sample': fakeEntity('todo.sample', '2', { items: ['Eggs'] }) });

  it('answers at once for a sample, and follows its changes', () => {
    const store = alone();
    expect(store.liveData.read(sample, false)).toEqual(ready('Eggs'));
    const told = vi.fn();
    const off = store.liveData.watch(sample, false, told);
    const before = store.liveData.read(sample, false);
    store.setEntity('todo.sample', { state: '3' });
    expect(told).not.toHaveBeenCalled();
    expect(store.liveData.read(sample, false)).toBe(before);
    store.setEntity('todo.sample', { attributes: { items: ['Eggs', 'Tea'] } });
    expect(told).toHaveBeenCalledTimes(1);
    expect(store.liveData.read(sample, false)).toEqual(ready('Eggs', 'Tea'));
    off();
    store.setEntity('todo.sample', { attributes: { items: [] } });
    expect(told).toHaveBeenCalledTimes(1);
  });

  it('can be made of several entities', () => {
    const store = alone();
    const both = query({
      key: 'both',
      entityId: undefined,
      sample: {
        kind: 'entity',
        follows: ['todo.sample', 'todo.later'],
        read: (entities) => ({ data: entities.map((entity) => entity?.state ?? 'nothing') }),
      },
    });
    const told = vi.fn();
    store.liveData.watch(both, false, told);
    expect(store.liveData.read(both, false)).toEqual(ready('2', 'nothing'));
    store.setEntity('todo.later', { state: '5' });
    expect(told).toHaveBeenCalledTimes(1);
    expect(store.liveData.read(both, false)).toEqual(ready('2', '5'));
  });

  it('does not let a sample pass for a device, except where samples are shown', () => {
    const { connection, watch } = house();
    expect(watch(sample, true).read()).toEqual(phase('none'));
    expect(watch(sample, false).read()).toEqual(ready('Eggs', 'Flour'));
    expect(connection.asked).toHaveLength(0);
  });

  it('gives way when Home Assistant has an entity by that name', async () => {
    const { connection, watch, sync } = house();
    // On the Components page.
    const pane = watch(sample, false);
    sync(fakeEntity('todo.sample', '1'));
    // Nothing of what was made up is left while the real one is on its way.
    expect(pane.read()).toEqual(phase('waiting'));
    expect(pane.told).toHaveBeenCalledTimes(1);
    await settle();
    connection.last.send({ items: ['Milk'] });
    expect(pane.read()).toEqual(ready('Milk'));
  });

  it('is asked of Home Assistant when it is not about an entity, but not in the catalog', async () => {
    const { connection, watch } = house();
    const events = query({
      key: 'events',
      entityId: undefined,
      sample: { kind: 'entity', read: () => ({ data: ['made up'] }) },
    });
    expect(watch(events, false).read()).toEqual(ready('made up'));
    expect(connection.asked).toHaveLength(0);
    const pane = watch(events, true);
    await settle();
    connection.last.send({ items: ['Door opened'] });
    expect(pane.read()).toEqual(ready('Door opened'));
  });

  it('can be an attribute of a real one', () => {
    const { connection, watch, sync, list } = house();
    const old = query({
      live: { kind: 'entity', read: ([entity]) => ({ data: (entity?.attributes.forecast as Names) ?? [] }) },
    });
    const pane = watch(old);
    expect(pane.read()).toEqual(ready());
    sync({ ...list, attributes: { forecast: ['rain'] } });
    expect(pane.told).toHaveBeenCalledTimes(1);
    expect(pane.read()).toEqual(ready('rain'));
    sync();
    expect(pane.read()).toEqual(phase('none'));
    expect(connection.asked).toHaveLength(0);
  });

  it('survives a sample that cannot be read, and says so once', () => {
    const store = alone();
    const broken = query({
      key: 'broken',
      entityId: 'todo.sample',
      sample: {
        kind: 'entity',
        read: ([entity]) => ({ data: (entity!.attributes.nothing as Names).map(String) }),
      },
    });
    for (let i = 0; i < 3; i += 1) {
      expect(store.liveData.read(broken, false)).toEqual(phase('error'));
    }
    expect(warned).toHaveBeenCalledTimes(1);
  });
});
