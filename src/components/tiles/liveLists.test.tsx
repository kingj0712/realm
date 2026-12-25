import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { StrictMode, type ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HassProvider, HassStore, MINUTE_MS } from '../../hass';
import { FakeConnection, fakeEntity, fakeHass } from '../../hass/live/fakeHass';
import { Pane } from '../../layout/PaneContext';
import type { HassEntity } from '../../types';
import { TodoListTile } from './TodoListTile';

// To-do lists and events as a real Home Assistant gives them: some time after the pane is
// there, by a subscription, or not at all.
const NOW = new Date(2026, 11, 24, 20, 47).getTime();
const M: [number, number] = [336, 216];
const T: [number, number] = [336, 328];

function mount(ui: ReactElement, entities: HassEntity[], size = M, refuse?: string) {
  const connection = new FakeConnection();
  if (refuse) connection.reply = () => ({ refuse });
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
  const { container, getByRole, queryAllByRole } = render(
    <StrictMode>
      <HassProvider store={store}>
        <Pane initial={{ w: size[0], h: size[1] }}>{ui}</Pane>
      </HassProvider>
    </StrictMode>,
  );
  const clean = (n: Element | null) => (n?.textContent ?? '').replace(/\s+/g, ' ').trim();
  return {
    calls,
    connection,
    container,
    getByRole,
    queryAllByRole,
    sync: (...list: HassEntity[]) => act(() => sync(...list)),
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
