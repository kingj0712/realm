import { act, cleanup, render } from '@testing-library/react';
import { StrictMode, useMemo, type FC } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HassEntity } from '../../types';
import { HassProvider, SamplesShown } from '../HassProvider';
import { HassStore } from '../HassStore';
import { FakeConnection, fakeEntity, fakeHass } from './fakeHass';
import { KEEP_MS, type LiveQuery } from './shared';
import { useLive } from './useLive';

const LIST = 'todo.shopping';

const todoQuery = (entityId: string, day = ''): LiveQuery<string[]> => ({
  key: `todo:${entityId}:${day}`,
  family: `todo:${entityId}`,
  entityId,
  live: {
    kind: 'subscription',
    message: () => ({ type: 'todo/item/subscribe', entity_id: entityId, day }),
    read: (message) => ({ data: (message as { items: string[] }).items }),
  },
  sample: { kind: 'entity', read: ([entity]) => ({ data: entity?.attributes.items as string[] }) },
});

const Pane: FC<{ id: string; day?: string; careless?: boolean; onRender?: (text: string) => void }> = ({
  id,
  day,
  careless = false,
  onRender,
}) => {
  const steady = useMemo(() => todoQuery(id, day), [id, day]);
  const { phase, data } = useLive(careless ? todoQuery(id, day) : steady);
  const text = data ? data.join(',') : phase;
  onRender?.(text);
  return <p>{text}</p>;
};

function mount(panes: React.ReactNode, { live = true } = {}) {
  const connection = new FakeConnection();
  const store = new HassStore({ 'todo.sample': fakeEntity('todo.sample', '1', { items: ['Eggs'] }) });
  const list = fakeEntity(LIST, '1');
  const sync = (...entities: HassEntity[]) => {
    const hass = fakeHass(connection, [...entities, fakeEntity('sun.sun', 'up')]);
    store.setLiveLink(hass);
    store.syncFromLive(hass.states!);
  };
  if (live) sync(list);
  const wrapped = (children: React.ReactNode) => (
    <StrictMode>
      <HassProvider store={store}>{children}</HassProvider>
    </StrictMode>
  );
  const { container, rerender } = render(wrapped(panes));
  return {
    connection,
    list,
    sync: (...entities: HassEntity[]) => act(() => sync(...entities)),
    send: (items: string[]) => act(() => connection.last.send({ items })),
    show: (children: React.ReactNode) => rerender(wrapped(children)),
    read: () => [...container.querySelectorAll('p')].map((p) => p.textContent),
  };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('useLive', () => {
  it('asks once for two panes that are mounted, unmounted and mounted again', async () => {
    const { connection, send, read } = mount(
      <>
        <Pane id={LIST} />
        <Pane id={LIST} />
      </>,
    );
    expect(read()).toEqual(['waiting', 'waiting']);
    await act(() => vi.advanceTimersByTimeAsync(2 * KEEP_MS));
    send(['Milk']);
    expect(read()).toEqual(['Milk', 'Milk']);
    expect(connection.asked).toHaveLength(1);
    expect(connection.last.ended).toBe(0);
  });

  it('draws a pane for news and for nothing else', async () => {
    const onRender = vi.fn();
    const { connection, send, sync, list } = mount(<Pane id={LIST} onRender={onRender} />);
    send(['Milk']);
    onRender.mockClear();
    send(['Milk']);
    for (let i = 0; i < 5; i += 1) sync({ ...list, attributes: { seen: i } });
    act(() => connection.lose());
    act(() => connection.restore());
    expect(onRender).not.toHaveBeenCalled();
    send(['Bread']);
    // StrictMode renders everything twice.
    expect(onRender.mock.calls.flat()).toEqual(['Bread', 'Bread']);
  });

  it('has a sample from the first render on', () => {
    const onRender = vi.fn();
    mount(<Pane id="todo.sample" onRender={onRender} />, { live: false });
    expect(new Set(onRender.mock.calls.flat())).toEqual(new Set(['Eggs']));
  });

  it('hides a sample once there is a real house, but not in the catalog', () => {
    const { read, sync, list } = mount(
      <>
        <Pane id="todo.sample" />
        <SamplesShown>
          <Pane id="todo.sample" />
        </SamplesShown>
      </>,
      { live: false },
    );
    expect(read()).toEqual(['Eggs', 'Eggs']);
    sync(list);
    expect(read()).toEqual(['none', 'Eggs']);
  });

  it('goes from one day to the next without a gap', async () => {
    const seen = vi.fn();
    const { connection, send, show, read } = mount(<Pane id={LIST} day="24" />);
    send(['Dentist']);
    show(<Pane id={LIST} day="25" onRender={seen} />);
    expect(connection.asked.map(({ message }) => message.day)).toEqual(['24', '25']);
    expect(new Set(seen.mock.calls.flat())).toEqual(new Set(['Dentist']));
    send(['Plumber']);
    expect(read()).toEqual(['Plumber']);
    await act(() => vi.advanceTimersByTimeAsync(KEEP_MS));
    expect(connection.asked.map(({ ended }) => ended)).toEqual([1, 0]);
  });

  it('survives a query that is made anew at every render', async () => {
    const { connection, send, show, read } = mount(<Pane id={LIST} careless />);
    for (let i = 0; i < 5; i += 1) show(<Pane id={LIST} careless onRender={() => {}} />);
    send(['Milk']);
    await act(() => vi.advanceTimersByTimeAsync(2 * KEEP_MS));
    expect(read()).toEqual(['Milk']);
    expect(connection.asked).toHaveLength(1);
    expect(connection.last.ended).toBe(0);
  });

  it('empties with the entity', () => {
    const { send, sync, read } = mount(<Pane id={LIST} />);
    send(['Milk']);
    sync();
    expect(read()).toEqual(['none']);
  });
});
