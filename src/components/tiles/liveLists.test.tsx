import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { StrictMode, type ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HOUR_MS, HassProvider, HassStore, MINUTE_MS, SamplesShown, createMockStore } from '../../hass';
import { FakeConnection, fakeEntity, fakeHass } from '../../hass/live/fakeHass';
import { Pane } from '../../layout/PaneContext';
import type { HassEntity } from '../../types';
import { subscribeToasts } from '../toasts';
import { NotificationFeedTile } from './NotificationFeedTile';
import { TodoListTile } from './TodoListTile';

// To-do lists and events as a real Home Assistant gives them: some time after the pane is
// there, by a subscription, or not at all.
const NOW = new Date(2026, 11, 24, 20, 47).getTime();
const M: [number, number] = [336, 216];
const T: [number, number] = [336, 328];
const L: [number, number] = [680, 216];

function mount(ui: ReactElement, entities: HassEntity[], size = M, refuse?: string) {
  const connection = new FakeConnection();
  // 'hold' to answer by hand.
  if (refuse) connection.reply = () => (refuse === 'hold' ? 'hold' : { refuse });
  const store = new HassStore();
  store.setEnv({ locale: { language: 'en', time_format: '24' } });
  const calls = vi.fn();
  store.setLiveServiceHandler(calls);
  const sync = (...list: HassEntity[]) => {
    const hass = fakeHass(
      connection,
      [...list, fakeEntity('sun.sun', 'up')],
      ['todo', 'history', 'persistent_notification'],
    );
    store.setLiveLink(hass);
    store.syncFromLive(hass.states!);
  };
  sync(...entities);
  const page = (pane: ReactElement) => (
    <StrictMode>
      <HassProvider store={store}>
        <Pane initial={{ w: size[0], h: size[1] }}>{pane}</Pane>
      </HassProvider>
    </StrictMode>
  );
  const { container, getByRole, queryAllByRole, rerender } = render(page(ui));
  const clean = (n: Element | null) => (n?.textContent ?? '').replace(/\s+/g, ' ').trim();
  return {
    calls,
    connection,
    container,
    getByRole,
    queryAllByRole,
    sync: (...list: HassEntity[]) => act(() => sync(...list)),
    // The same pane with other settings, as the Inspector does it.
    choose: (pane: ReactElement) => rerender(page(pane)),
    send: (message: unknown) => act(() => connection.last.send(message)),
    q: (selector: string) => container.querySelector(selector),
    text: (selector: string) => clean(container.querySelector(selector)),
    all: (selector: string) => [...container.querySelectorAll(selector)].map(clean),
    // A window is drawn outside the pane.
    inWindow: (selector: string) => [...document.querySelectorAll(`.tile-modal ${selector}`)].map(clean),
  };
}
const settle = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('TodoListTile on a real list', () => {
  const LIST = 'todo.groceries';
  const list = (state: string, features = 127) =>
    fakeEntity(LIST, state, { friendly_name: 'Groceries', supported_features: features });
  const task = (uid: string | null, status = 'needs_action', extra = {}) => ({
    uid,
    summary: `Task ${uid ?? 'without uid'}`,
    status,
    due: null,
    description: null,
    ...extra,
  });
  const many = (n: number) => Array.from({ length: n }, (_, i) => task(`${i + 1}`));
  const pane = <TodoListTile entityId={LIST} />;

  it('has the number at once, and the tasks when they come', async () => {
    const { text, all, send, connection } = mount(pane, [list('2')], T);
    expect(connection.last.message).toEqual({ type: 'todo/item/subscribe', entity_id: LIST });
    expect(text('.hero')).toBe('2left');
    expect(text('.context-line')).toBe('');
    await settle();
    send({ items: [task('1'), task('2', 'needs_action', { due: '2026-12-22' }), task('3', 'completed')] });
    expect(text('.hero')).toBe('2left');
    expect(text('.context-line')).toBe('1 late, 1 of 3 done');
    expect(all('.row__name')).toEqual(['Task 1', 'Task 2', 'Task 3']);
  });

  it('has the shape of a long list before the tasks are there', async () => {
    const { q, text, send, all } = mount(pane, [list('12')]);
    // The rows will need the height of the number.
    expect(q('.hero')).toBeNull();
    expect(text('.tile__word')).toBe('12 left');
    await settle();
    send({ items: many(12) });
    expect(q('.hero')).toBeNull();
    expect(text('.tile__word')).toBe('12 left');
    expect(all('.row__name').length).toBeGreaterThan(3);
  });

  it('does not say that there is nothing to do before it knows', async () => {
    const { text, q, send, sync } = mount(pane, [list('0')]);
    const silent = () => {
      expect(q('.missing-state')).toBeNull();
      expect(text('.tile__body')).toBe('');
    };
    silent();
    await settle();
    send({ items: [task('1', 'completed')] });
    expect(text('.hero-word')).toBe('All done');
    send({ items: [] });
    expect(text('.missing-state__line')).toBe('Nothing to do');
    // A list that starts up: its state is there, its tasks are still those of nobody.
    sync(list('3'));
    expect(text('.hero')).toBe('3left');
    expect(q('.missing-state')).toBeNull();
  });

  it('waits for a list that has no state yet', async () => {
    const { text, send } = mount(pane, [list('unknown')]);
    await settle();
    send({ items: [] });
    expect(text('.missing-state__line')).toBe('Waiting for first reading');
  });

  it('ticks a task off, and shows the request until the list has it', async () => {
    const { getByRole, calls, send, q, container } = mount(pane, [list('2')], T);
    await settle();
    send({ items: [task('1'), task('2')] });
    fireEvent.click(getByRole('checkbox', { name: 'Task 1' }));
    expect(calls).toHaveBeenCalledWith(
      'todo',
      'update_item',
      { item: '1', status: 'completed' },
      { entity_id: LIST },
    );
    await settle(1500);
    const asked = () => [...container.querySelectorAll('.task')].map((t) => t.classList.contains('is-asked'));
    expect(asked()).toEqual([true, false]);
    expect(q('.tile__tag--operator')?.textContent).toBe('Pending');
    // Somebody else has added one meanwhile.
    send({ items: [task('1'), task('2'), task('3')] });
    expect(asked()).toEqual([true, false, false]);
    send({ items: [task('1', 'completed'), task('2'), task('3')] });
    expect(asked()).toEqual([false, false, false]);
    expect(q('.tile.is-confirmed')).not.toBeNull();
    expect(q('.tile__tag--operator')).toBeNull();
    expect(getByRole('checkbox', { name: 'Task 1' }).getAttribute('aria-checked')).toBe('true');
  });

  it('keeps the window when the last task is ticked off and the list drops it', async () => {
    const { getByRole, send, sync, inWindow, text } = mount(pane, [list('1')], T);
    await settle();
    send({ items: [task('1')] });
    fireEvent.click(getByRole('button', { name: 'Groceries, details' }));
    fireEvent.click(document.querySelector('.tile-modal [role=checkbox]')!);
    send({ items: [] });
    sync(list('0'));
    expect(text('.missing-state__line')).toBe('Nothing to do');
    expect(inWindow('.tile-modal__subtitle')).toEqual(['Nothing to do']);
  });

  it('takes no empty list of one that starts up for an answer to a tick', async () => {
    const { getByRole, calls, send, sync, q } = mount(pane, [list('3')], T);
    let refuse!: (error: unknown) => void;
    calls.mockImplementation(() => new Promise((_, no) => (refuse = no)));
    const toasts: unknown[] = [];
    const off = subscribeToasts((toast) => toasts.push(toast));
    await settle();
    send({ items: many(3) });
    fireEvent.click(getByRole('checkbox', { name: 'Task 1' }));
    // Sent by Home Assistant while the list is loaded again. Its state still has the three.
    send({ items: [] });
    expect(q('.tile.is-confirmed')).toBeNull();
    refuse({ code: 'home_assistant_error', message: 'Service is not reachable' });
    await settle();
    expect(toasts).toEqual([
      expect.objectContaining({ detail: 'Ticking off, Task 1: Service is not reachable' }),
    ]);
    off();
    // An empty list is one when the count says so, also when that comes later.
    calls.mockResolvedValue(undefined);
    send({ items: [task('9')] });
    sync(list('1'));
    fireEvent.click(getByRole('checkbox', { name: 'Task 9' }));
    send({ items: [] });
    sync(list('0'));
    await settle(2000);
    expect(q('.tile__tag--operator')).toBeNull();
  });

  it('has no boxes on a list that cannot be changed', async () => {
    const { queryAllByRole, q, all, send } = mount(pane, [list('2', 0)], T);
    await settle();
    send({ items: [task('1'), task('2'), task('3', 'completed')] });
    expect(all('.row__name')).toEqual(['Task 1', 'Task 2', 'Task 3']);
    expect(queryAllByRole('checkbox')).toEqual([]);
    expect(q('.task__box')).toBeNull();
    // Nor the dot of a list of states.
    expect(q('.row__dot')).toBeNull();
  });

  it('has a task without a uid, and no box to tick on it', async () => {
    const { queryAllByRole, all, send } = mount(pane, [list('3')], T);
    await settle();
    send({ items: [task(null), task('2'), task(null)] });
    expect(all('.row__name')).toHaveLength(3);
    expect(queryAllByRole('checkbox')).toHaveLength(1);
    expect(all('.task__box')).toHaveLength(3);
  });

  it('has all of 200 tasks in its window', async () => {
    const { send, getByRole, inWindow } = mount(pane, [list('200')]);
    await settle();
    send({ items: many(200) });
    fireEvent.click(getByRole('button', { name: 'Groceries, details' }));
    expect(inWindow('.row__name')).toHaveLength(200);
  });

  it('says once and quietly that Home Assistant refuses, and has the number', async () => {
    const { text } = mount(pane, [list('12')], M, 'home_assistant_error');
    await settle();
    expect(text('.hero')).toBe('12left');
    expect(text('.context-line')).toBe('Tasks not available');
    cleanup();
    // One that is empty as far as anybody knows.
    const zero = mount(pane, [list('0')], M, 'home_assistant_error');
    await settle();
    expect(zero.text('.context-line')).toBe('Tasks not available');
    cleanup();
    // An older Home Assistant does not have it, and that is nothing to say.
    const old = mount(pane, [list('12')], M, 'unknown_command');
    await settle();
    expect(old.text('.hero')).toBe('12left');
    expect(old.text('.context-line')).toBe('');
  });

  it('keeps its tasks while the connection is gone', async () => {
    const { all, send, connection } = mount(pane, [list('2')], T);
    await settle();
    send({ items: [task('1'), task('2')] });
    act(() => connection.lose());
    await settle(5 * MINUTE_MS);
    expect(all('.row__name')).toEqual(['Task 1', 'Task 2']);
    act(() => connection.restore());
    expect(all('.row__name')).toEqual(['Task 1', 'Task 2']);
    await settle();
    send({ items: [task('2')] });
    expect(all('.row__name')).toEqual(['Task 2']);
  });
});

describe('NotificationFeedTile in a real house', () => {
  const door = (state = 'off') =>
    fakeEntity('binary_sensor.front', state, { friendly_name: 'Front door', device_class: 'door' });
  const leak = (state = 'off') =>
    fakeEntity('binary_sensor.leak', state, {
      friendly_name: 'Basement water leak',
      device_class: 'moisture',
    });
  const lamp = fakeEntity('light.hall', 'on', { friendly_name: 'Hall' });

  type Row = [ago: number, state: string];
  const states = (rows: Record<string, Row[]>) =>
    Object.fromEntries(
      Object.entries(rows).map(([id, list]) => [id, list.map(([ago, s]) => ({ s, lu: (NOW - ago) / 1000 }))]),
    );
  const past = (rows: Record<string, Row[]>) => ({
    states: states(rows),
    start_time: (NOW - 24 * HOUR_MS) / 1000,
    end_time: NOW / 1000,
  });
  const note = (id: string, title: string | null, message: string, ago = 0) => ({
    [id]: { notification_id: id, title, message, created_at: new Date(NOW - ago).toISOString() },
  });

  function house(ui: ReactElement, entities: HassEntity[], refuse?: string) {
    const view = mount(ui, entities, L, refuse);
    const of = (type: string) => view.connection.asked.filter((a) => a.message.type === type);
    const last = (type: string) => of(type)[of(type).length - 1];
    return {
      ...view,
      asked: of,
      happened: (message: unknown) => act(() => last('history/stream').send(message)),
      notified: (type: string, notifications = {}) =>
        act(() => last('persistent_notification/subscribe').send({ type, notifications })),
    };
  }
  const feed = <NotificationFeedTile />;

  it('watches the doors and detectors of the house, and is silent until it knows', async () => {
    const { asked, text, q, notified, happened, all } = house(feed, [lamp, door(), leak()]);
    expect(asked('history/stream')[0].message).toEqual({
      type: 'history/stream',
      start_time: new Date(NOW - 24 * HOUR_MS).toISOString(),
      entity_ids: ['binary_sensor.leak', 'binary_sensor.front'],
      no_attributes: true,
    });
    await settle();
    const silent = () => {
      expect(text('.tile__label')).toBe('Notifications');
      expect(text('.tile__body')).toBe('');
      expect(q('.missing-state')).toBeNull();
    };
    silent();
    // Not the one and then the other: the headline would jump.
    notified('current', note('backup', 'Backup failed', 'No **space** left', 3 * HOUR_MS));
    silent();
    happened(
      past({
        'binary_sensor.front': [
          [24 * HOUR_MS, 'off'],
          [HOUR_MS, 'on'],
          [HOUR_MS - 1000, 'off'],
        ],
        'binary_sensor.leak': [
          [24 * HOUR_MS, 'off'],
          [2 * HOUR_MS, 'on'],
        ],
      }),
    );
    expect(text('.headline')).toBe('Basement water leak detected');
    expect(text('.context-line')).toBe('Ongoing since 18:47');
    expect(all('.feed__text')).toEqual(['Front door opened', 'Backup failed']);
    // A log is not an alarm.
    expect(q('.tile')!.className).toContain('tile--idle');
  });

  it('leads with the leak that goes on, and not with the smoke that has cleared since', async () => {
    const smoke = fakeEntity('binary_sensor.smoke', 'off', {
      friendly_name: 'Kitchen',
      device_class: 'smoke',
    });
    const view = house(feed, [smoke, leak('on')]);
    const { text, q, all, notified, happened, inWindow, getByRole } = view;
    await settle();
    notified('current');
    const day = {
      'binary_sensor.leak': [
        [24 * HOUR_MS, 'off'],
        [3 * HOUR_MS, 'on'],
      ] as Row[],
      'binary_sensor.smoke': [
        [24 * HOUR_MS, 'off'],
        [2 * HOUR_MS, 'on'],
        [2 * HOUR_MS - 3 * MINUTE_MS, 'off'],
      ] as Row[],
    };
    happened(past(day));
    expect(text('.headline')).toBe('Basement water leak detected');
    expect(text('.context-line')).toBe('Ongoing since 17:47');
    expect(q('.headline__glyph [aria-label="Alarm"]')).not.toBeNull();
    // One alarm, and it is the headline.
    expect(text('.tile__word')).toBe('');
    expect(all('.is-over .feed__text')).toEqual(['Kitchen: Smoke detected']);
    expect(q('.is-over [aria-label="Alarm, cleared"]')).not.toBeNull();
    act(() => fireEvent.click(getByRole('button')));
    expect(inWindow('.feed__more')).toEqual(['Cleared 18:50, after 3 min', 'Ongoing since 17:47']);
    // And then that is over as well.
    happened({ states: states({ 'binary_sensor.leak': [[0, 'off']] }) });
    expect(text('.headline')).toBe('Kitchen: Smoke detected');
    expect(text('.context-line')).toBe('Cleared 18:50, after 3 min');
    expect(text('.tile__word')).toBe('');
    expect(text('.tile__meta')).toBe('2 cleared');
  });

  it('follows what happens', async () => {
    const { text, notified, happened } = house(feed, [door()]);
    await settle();
    notified('current');
    happened(past({ 'binary_sensor.front': [[24 * HOUR_MS, 'off']] }));
    expect(text('.missing-state__line')).toBe('Nothing has happened');
    happened({ states: states({ 'binary_sensor.front': [[0, 'on']] }) });
    expect(text('.headline')).toBe('Front door opened');
  });

  it('gets only what was chosen', async () => {
    const chosen = <NotificationFeedTile entityIds={['light.hall', '', 'light.gone', 'light.hall']} />;
    const { asked, text, notified, happened } = house(chosen, [lamp, door()]);
    expect(asked('history/stream')[0].message.entity_ids).toEqual(['light.hall']);
    await settle();
    notified('current');
    happened(
      past({
        'light.hall': [
          [24 * HOUR_MS, 'off'],
          [HOUR_MS, 'on'],
        ],
      }),
    );
    expect(text('.headline')).toBe('Hall turned on');
  });

  it('asks for the history of nobody when there is nothing to watch', async () => {
    const { asked, text, notified } = house(feed, [lamp]);
    await settle();
    expect(asked('history/stream')).toEqual([]);
    notified('current');
    expect(text('.missing-state__line')).toBe('No notifications');
    cleanup();
    const gone = house(<NotificationFeedTile entityIds={['lock.gone']} />, [lamp]);
    await settle();
    gone.notified('current');
    expect(gone.asked('history/stream')).toEqual([]);
    expect(gone.text('.missing-state__line')).toContain('lock.gone is missing');
  });

  it('takes in a door that is new in the house, and keeps what it had', async () => {
    const { asked, text, sync, notified, happened } = house(feed, [door()]);
    await settle();
    notified('current');
    happened(
      past({
        'binary_sensor.front': [
          [24 * HOUR_MS, 'off'],
          [HOUR_MS, 'on'],
        ],
      }),
    );
    // Another reading is no other house.
    sync(door(), lamp);
    expect(asked('history/stream')).toHaveLength(1);
    sync(door(), lamp, leak());
    expect(asked('history/stream')).toHaveLength(2);
    expect(text('.headline')).toBe('Front door opened');
  });

  it('does not say what another pane knows about other doors', async () => {
    const shed = fakeEntity('binary_sensor.shed', 'on', { friendly_name: 'Shed', device_class: 'door' });
    const front = <NotificationFeedTile entityIds={['binary_sensor.front']} />;
    const { asked, notified, happened, choose, text } = house(front, [door(), shed]);
    await settle();
    notified('current');
    happened(past({ 'binary_sensor.front': [[24 * HOUR_MS, 'off']] }));
    expect(text('.missing-state__line')).toBe('Nothing has happened');
    // Another one beside it, a moment later.
    choose(
      <>
        {front}
        <div className="second">
          <NotificationFeedTile entityIds={['binary_sensor.shed']} />
        </div>
      </>,
    );
    await settle();
    // Of the shed nothing is known yet.
    expect(asked('history/stream')).toHaveLength(2);
    expect(text('.second .tile__label')).toBe('Notifications');
    expect(text('.second .tile__body')).toBe('');
    expect(text('.second .missing-state__line')).toBe('');
    happened(
      past({
        'binary_sensor.shed': [
          [24 * HOUR_MS, 'off'],
          [HOUR_MS / 2, 'on'],
        ],
      }),
    );
    expect(text('.second .headline')).toBe('Shed opened');
  });

  it('says so when Home Assistant refuses another choice of doors', async () => {
    const shed = fakeEntity('binary_sensor.shed', 'on', { friendly_name: 'Shed', device_class: 'door' });
    const { connection, asked, notified, happened, choose, text } = house(feed, [door(), shed]);
    await settle();
    notified('current');
    happened(past({ 'binary_sensor.front': [[24 * HOUR_MS, 'off']] }));
    expect(text('.missing-state__line')).toBe('Nothing has happened');
    connection.reply = () => ({ refuse: 'unknown_error' });
    choose(<NotificationFeedTile entityIds={['binary_sensor.shed']} />);
    await settle();
    expect(asked('history/stream')).toHaveLength(2);
    expect(text('.missing-state__line')).toBe('Events not available');
  });

  it('has everything back at once when the house was half there for a moment', async () => {
    const { text, all, sync, notified, happened } = house(feed, [door(), leak()]);
    await settle();
    notified('current', note('backup', 'Backup done', '', HOUR_MS));
    happened(
      past({
        'binary_sensor.front': [
          [24 * HOUR_MS, 'off'],
          [3 * HOUR_MS, 'on'],
        ],
        'binary_sensor.leak': [
          [24 * HOUR_MS, 'off'],
          [2 * HOUR_MS, 'on'],
        ],
      }),
    );
    const before = [text('.headline'), ...all('.feed__text')];
    // What a page sees when Home Assistant starts again.
    sync(lamp);
    expect(text('.headline')).toBe('Backup done');
    sync(lamp, door());
    expect(all('.feed__text')).toEqual(['Front door opened']);
    sync(lamp, door(), leak());
    expect([text('.headline'), ...all('.feed__text')]).toEqual(before);
  });

  it('dismisses a notification, and has no button on anything else', async () => {
    const { getByRole, calls, inWindow, notified, happened } = house(feed, [door()]);
    await settle();
    notified('current', {
      ...note('backup', 'Backup failed', 'First line\n\n<b>Second</b> line'),
      ...note('x', null, 'Hello'),
    });
    happened(
      past({
        'binary_sensor.front': [
          [24 * HOUR_MS, 'off'],
          [HOUR_MS, 'on'],
        ],
      }),
    );
    act(() => fireEvent.click(getByRole('button')));
    expect(inWindow('.btn')).toEqual(['Dismiss', 'Dismiss']);
    expect(document.querySelector('.feed__more')?.textContent).toBe('First line\n\nSecond line');
    const button = getByRole('button', { name: 'Dismiss, Backup failed' });
    act(() => fireEvent.click(button));
    expect(calls).toHaveBeenCalledWith(
      'persistent_notification',
      'dismiss',
      { notification_id: 'backup' },
      {},
    );
    await settle(1200);
    expect(button.className).toContain('is-pending');
    notified('removed', note('backup', 'Backup failed', ''));
    expect(inWindow('.feed__text')).toEqual(['Hello', 'Front door opened']);
    notified('removed', note('x', null, 'Hello'));
    expect(inWindow('.feed__text')).toEqual(['Front door opened']);
  });

  it('says what went wrong with it in the window', async () => {
    const { getByRole, inWindow, notified, happened } = house(feed, [door()]);
    await settle();
    notified('current', note('backup', 'Backup failed', ''));
    happened(past({}));
    act(() => fireEvent.click(getByRole('button')));
    act(() => fireEvent.click(getByRole('button', { name: 'Dismiss, Backup failed' })));
    await settle(10_000);
    expect(inWindow('.tile-modal__subtitle')).toEqual(['Dismissing, Backup failed: No response']);
  });

  it('says once that Home Assistant refuses, and shows the rest', async () => {
    const both = house(feed, [door()], 'home_assistant_error');
    await settle();
    expect(both.text('.missing-state__line')).toBe('Events not available');
    cleanup();
    const { connection, text, notified, asked } = house(feed, [door()], 'hold');
    asked('persistent_notification/subscribe')[0].accept();
    asked('history/stream')[0].refuse('home_assistant_error');
    await settle();
    notified('current', note('backup', 'Backup done', '', HOUR_MS));
    expect(text('.headline')).toBe('Backup done');
    expect(text('.tile__meta')).toBe('Events not available');
    expect(connection.asked).toHaveLength(2);
  });

  it('has nothing to say about an older Home Assistant that does not have this', async () => {
    const { text } = house(feed, [door()], 'unknown_command');
    await settle();
    expect(text('.missing-state__line')).toBe('No notifications');
  });

  it('keeps its events while the connection is gone, and has them once afterwards', async () => {
    const { connection, all, text, notified, happened } = house(feed, [door()]);
    const day = {
      'binary_sensor.front': [
        [24 * HOUR_MS, 'off'],
        [2 * HOUR_MS, 'on'],
        [HOUR_MS, 'off'],
      ] as Row[],
    };
    await settle();
    notified('current');
    happened(past(day));
    const before = [text('.headline'), ...all('.feed__text')];
    expect(before).toEqual(['Front door closed', 'Front door opened']);
    act(() => connection.lose());
    await settle(MINUTE_MS);
    act(() => connection.restore());
    await settle();
    notified('current');
    happened(past(day));
    expect([text('.headline'), ...all('.feed__text')]).toEqual(before);
  });

  it('shows the log of a sensor, and then asks for nothing', async () => {
    const items = [{ time: new Date(NOW - HOUR_MS).toISOString(), level: 'warn', text: 'Filter is full' }];
    const log = fakeEntity('sensor.log', '1', { friendly_name: 'Log', items });
    const { connection, text } = house(<NotificationFeedTile entityId="sensor.log" />, [log, door()]);
    await settle();
    expect(connection.asked).toEqual([]);
    expect(text('.tile__label')).toBe('Log');
    expect(text('.headline')).toBe('Filter is full');
  });
});

describe('NotificationFeedTile in the demo', () => {
  function demo(ui: ReactElement, store = createMockStore()) {
    const { container, getByRole } = render(
      <HassProvider store={store}>
        <Pane initial={{ w: 680, h: 328 }}>{ui}</Pane>
      </HassProvider>,
    );
    const texts = (root: ParentNode, selector: string) =>
      [...root.querySelectorAll(selector)].map((n) => n.textContent);
    return { getByRole, said: () => texts(container, '.headline, .feed__text'), texts };
  }

  it('has the same events with and without the sensor they are in', () => {
    const { said } = demo(<NotificationFeedTile />);
    const all = said();
    expect(all).toHaveLength(8);
    cleanup();
    expect(demo(<NotificationFeedTile entityId="sensor.notifications" />).said()).toEqual(all);
  });

  it('has those of what was chosen, and the notifications', () => {
    const { said } = demo(<NotificationFeedTile entityIds={['cover.garage_door']} />);
    expect(said().sort()).toEqual(['Dryer finished', 'Garage door opened']);
  });

  it('dismisses a notification', () => {
    const { getByRole, said } = demo(<NotificationFeedTile />);
    act(() => fireEvent.click(getByRole('button')));
    act(() => fireEvent.click(getByRole('button', { name: 'Dismiss, Dryer finished' })));
    expect(said()).toHaveLength(7);
    expect(said()).not.toContain('Dryer finished');
  });

  it('stays a sample in the catalog of a real install', () => {
    const store = createMockStore();
    const live = vi.fn();
    store.setLiveServiceHandler(live);
    store.syncFromLive({ 'light.hall': fakeEntity('light.hall', 'on') });
    const catalog = (
      <SamplesShown>
        <NotificationFeedTile />
      </SamplesShown>
    );
    const { getByRole, said } = demo(catalog, store);
    act(() => fireEvent.click(getByRole('button')));
    act(() => fireEvent.click(getByRole('button', { name: 'Dismiss, Dryer finished' })));
    expect(said()).toHaveLength(7);
    expect(live).not.toHaveBeenCalled();
  });
});
