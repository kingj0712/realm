import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HassLike } from '../../types';
import { FakeConnection, fakeHass } from './fakeHass';
import { LiveLink, NOT_LOADED, UNKNOWN_COMMAND, codeOf } from './link';

const TODO = { type: 'todo/item/subscribe', entity_id: 'todo.shopping' };
const refusalOf = (promise: Promise<unknown>) =>
  promise.then(
    () => 'accepted',
    (error) => codeOf(error) ?? String(error),
  );

function linked(hass: HassLike) {
  const link = new LiveLink();
  link.update(hass);
  return link;
}

afterEach(() => vi.restoreAllMocks());

describe('LiveLink', () => {
  it('subscribes itself after a reconnect, and leaves the message alone', async () => {
    const connection = new FakeConnection();
    const link = linked(fakeHass(connection, []));
    const message = Object.freeze({ ...TODO });
    const heard = vi.fn();
    const end = await link.subscribe(message, heard);
    expect(connection.last.options).toEqual({ resubscribe: false });
    connection.last.send({ items: [] });
    expect(heard).toHaveBeenCalledWith({ items: [] });
    end();
    expect(connection.last.ended).toBe(1);
  });

  it('does not mind that the connection is gone when a subscription ends', async () => {
    const connection = new FakeConnection();
    connection.subscribeMessage = async () => () => Promise.reject({ code: 3, message: 'Connection lost' });
    const end = await linked(fakeHass(connection, [])).subscribe(TODO, () => {});
    // An unhandled rejection fails the run.
    expect(() => end()).not.toThrow();
  });

  it('asks for a command this version does not have once per page', async () => {
    const connection = new FakeConnection();
    connection.reply = () => ({ refuse: UNKNOWN_COMMAND });
    const hass = fakeHass(connection, []);
    expect(await refusalOf(linked(hass).subscribe(TODO, () => {}))).toBe(UNKNOWN_COMMAND);
    // Somebody went to another panel and came back: a new element, the same page.
    const link = linked(hass);
    expect(await refusalOf(link.subscribe(TODO, () => {}))).toBe(UNKNOWN_COMMAND);
    expect(connection.asked).toHaveLength(1);
    // The page is loaded again.
    const other = new FakeConnection();
    expect(await refusalOf(linked(fakeHass(other, [])).subscribe(TODO, () => {}))).toBe('accepted');
  });

  it('knows a command that is not there yet from one that never will be', async () => {
    const connection = new FakeConnection();
    connection.reply = () => ({ refuse: UNKNOWN_COMMAND });
    const link = linked(fakeHass(connection, [], ['weather']));
    expect(await refusalOf(link.subscribe(TODO, () => {}))).toBe(NOT_LOADED);
    connection.reply = () => 'accept';
    expect(await refusalOf(link.subscribe(TODO, () => {}))).toBe('accepted');
    expect(connection.asked).toHaveLength(2);
  });

  it('takes no answer about what is loaded for a no', async () => {
    const connection = new FakeConnection();
    connection.reply = () => ({ refuse: UNKNOWN_COMMAND });
    const callWS = vi.fn(async () => Promise.reject({ code: 3, message: 'Connection lost' }));
    const link = linked({ connection, callWS });
    expect(await refusalOf(link.subscribe(TODO, () => {}))).toBe(NOT_LOADED);
  });

  it('asks single questions with the newest hass', async () => {
    const connection = new FakeConnection();
    const [old, fresh] = [fakeHass(connection, []), fakeHass(connection, [])];
    const link = linked(old);
    link.update(fresh);
    const message = Object.freeze({ type: 'recorder/statistics_during_period', period: 'day' });
    await link.callWS(message);
    await link.get('calendars/calendar.home?start=1');
    expect(old.callWS).not.toHaveBeenCalled();
    expect(fresh.callWS).toHaveBeenCalledWith(message);
    expect(fresh.callApi).toHaveBeenCalledWith('GET', 'calendars/calendar.home?start=1');
  });

  it('remembers an unknown single command too', async () => {
    const connection = new FakeConnection();
    const callWS = vi.fn(async ({ type }: { type: string }) => {
      if (type === 'get_config') return { components: ['recorder'] };
      throw { code: UNKNOWN_COMMAND, message: 'Unknown command.' };
    });
    const link = linked({ connection, callWS: callWS as HassLike['callWS'] });
    const ask = () => refusalOf(link.callWS({ type: 'recorder/statistics_during_period' }));
    expect(await ask()).toBe(UNKNOWN_COMMAND);
    expect(await ask()).toBe(UNKNOWN_COMMAND);
    expect(callWS).toHaveBeenCalledTimes(2);
  });

  it('refuses by itself what this hass cannot do', async () => {
    const link = linked({});
    expect(await refusalOf(link.subscribe(TODO, () => {}))).toBe(UNKNOWN_COMMAND);
    expect(await refusalOf(link.callWS({ type: 'x/y' }))).toBe(UNKNOWN_COMMAND);
    expect(await refusalOf(link.get('calendars'))).toMatch(/callApi is not available/);
    expect(link.isUp()).toBe(true);
    expect(new LiveLink().isUp()).toBe(false);
  });

  it('listens to the connection only while somebody wants to know', () => {
    const connection = new FakeConnection();
    const hass = fakeHass(connection, []);
    const link = linked(hass);
    expect(connection.listening()).toBe(0);
    const [one, two] = [vi.fn(), vi.fn()];
    const offs = [link.watch(one), link.watch(two)];
    // Home Assistant sets hass at every state change.
    for (let i = 0; i < 5; i += 1) link.update({ ...hass });
    expect(connection.listening()).toBe(2);
    expect(one).not.toHaveBeenCalled();
    connection.lose();
    expect(link.isUp()).toBe(false);
    connection.restore();
    expect(one.mock.calls).toEqual([[false], [true]]);
    expect(two.mock.calls).toEqual([[false], [true]]);
    offs[0]();
    offs[0]();
    expect(connection.listening()).toBe(2);
    offs[1]();
    expect(connection.listening()).toBe(0);
  });

  it('moves to another connection when it is given one', () => {
    const [before, after] = [new FakeConnection(), new FakeConnection()];
    const link = linked(fakeHass(before, []));
    const told = vi.fn();
    link.watch(told);
    link.update(fakeHass(after, []));
    expect(told.mock.calls).toEqual([[false], [true]]);
    expect([before.listening(), after.listening()]).toEqual([0, 2]);
  });
});
