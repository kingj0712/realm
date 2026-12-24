import { act, cleanup, render, screen } from '@testing-library/react';
import { StrictMode, type FC } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HassEntity } from '../types';
import { createDemoHistory } from './demoHistory';
import { HassProvider } from './HassProvider';
import { HassStore } from './HassStore';
import { DAY_MS, HOUR_MS, type RawPoint } from './historySeries';
import { useHistory, useHistoryPoints, useStateHistory } from './useHistory';

const T0 = Date.UTC(2026, 11, 24, 12, 0, 30);
const ID = 'sensor.pond_temp';

function entity(entityId: string, state: string, changedMs: number): HassEntity {
  const stamp = new Date(changedMs).toISOString();
  return {
    entity_id: entityId,
    state,
    attributes: {},
    last_changed: stamp,
    last_updated: stamp,
    context: { id: 'ctx', user_id: null, parent_id: null },
  };
}

// 10 since before the window, 20 from 06:00 sharp. With four 6-hour buckets
// (18:00, 00:00, 06:00, 12:00) that reads 10, 10, 20, 20.
const SIX_AM = Date.UTC(2026, 11, 24, 6, 0, 0);
const DAY_ROWS: RawPoint[] = [
  { t: T0 - DAY_MS, s: '10' },
  { t: SIX_AM, s: '20' },
];

// Counts renders so the tests can tell "re-rendered" from "left alone".
const Values: FC<{ id: string; points?: number; windowMs?: number; onRender?: () => void }> = ({
  id,
  points = 4,
  windowMs,
  onRender,
}) => {
  const values = useHistory(id, points, windowMs);
  onRender?.();
  return <div data-testid="values">{values.join(',')}</div>;
};

const Stamps: FC<{ id: string }> = ({ id }) => {
  const points = useHistoryPoints(id, 2);
  return <div data-testid="stamps">{points.map((point) => new Date(point.t).toISOString()).join(',')}</div>;
};

const Timeline: FC<{ id: string }> = ({ id }) => {
  const segments = useStateHistory(id);
  return <div data-testid="timeline">{segments.map((segment) => segment.state).join('>')}</div>;
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(T0);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('history hooks', () => {
  it('three panes on one live sensor make one request and all fill in', async () => {
    const store = new HassStore();
    const provider = vi.fn(async () => DAY_ROWS);
    store.setLiveHistoryProvider(provider);
    store.syncFromLive({ [ID]: entity(ID, '20', SIX_AM) });

    // StrictMode mounts, unmounts and remounts every effect, which is the
    // case that used to double the fetches.
    render(
      <StrictMode>
        <HassProvider store={store}>
          <Values id={ID} />
          <Values id={ID} points={30} />
          <Stamps id={ID} />
        </HassProvider>
      </StrictMode>,
    );
    expect(screen.getAllByTestId('values')[0].textContent).toBe('');
    await act(async () => {
      await store.loadHistory(ID);
    });
    expect(provider).toHaveBeenCalledTimes(1);
    expect(screen.getAllByTestId('values')[0].textContent).toBe('10,10,20,20');
    expect(screen.getAllByTestId('values')[1].textContent?.split(',')).toHaveLength(30);
    // Two 12-hour buckets, stamped with their start.
    expect(screen.getByTestId('stamps').textContent).toBe(
      '2026-12-24T00:00:00.000Z,2026-12-24T12:00:00.000Z',
    );
  });

  it('re-renders on a state change without refetching', async () => {
    const store = new HassStore();
    const provider = vi.fn(async () => DAY_ROWS);
    store.setLiveHistoryProvider(provider);
    store.syncFromLive({ [ID]: entity(ID, '20', SIX_AM) });
    const onRender = vi.fn();

    render(
      <HassProvider store={store}>
        <Values id={ID} onRender={onRender} />
      </HassProvider>,
    );
    await act(async () => {
      await store.loadHistory(ID);
    });
    onRender.mockClear();

    act(() => {
      vi.setSystemTime(T0 + 20_000);
      store.syncFromLive({ [ID]: entity(ID, '80', T0 + 20_000) });
    });
    expect(onRender).toHaveBeenCalledTimes(1);
    const values = screen.getByTestId('values').textContent?.split(',').map(Number) ?? [];
    // The bucket in progress shows the new reading at once.
    expect(values).toEqual([10, 10, 20, 80]);
    expect(provider).toHaveBeenCalledTimes(1);
  });

  it('leaves an idle tile alone when the minute ticks', async () => {
    const store = new HassStore();
    store.setLiveHistoryProvider(async () => DAY_ROWS);
    store.syncFromLive({ [ID]: entity(ID, '20', SIX_AM) });
    const onRender = vi.fn();

    render(
      <HassProvider store={store}>
        <Values id={ID} onRender={onRender} />
      </HassProvider>,
    );
    await act(async () => {
      await store.loadHistory(ID);
    });
    onRender.mockClear();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5 * 60_000);
    });
    expect(onRender).not.toHaveBeenCalled();
  });

  it('shows demo history on the very first render', () => {
    const store = new HassStore({ [ID]: entity(ID, '50', T0 - 60_000) });
    store.setHistoryProvider(createDemoHistory((id) => store.getEntity(id)));
    const onRender = vi.fn();
    render(
      <HassProvider store={store}>
        <Values id={ID} points={30} onRender={onRender} />
      </HassProvider>,
    );
    expect(screen.getByTestId('values').textContent?.split(',')).toHaveLength(30);
    // One render, no empty flash followed by a second pass.
    expect(onRender).toHaveBeenCalledTimes(1);
  });

  it('follows the window parameter', async () => {
    const store = new HassStore();
    const provider = vi.fn(async () => DAY_ROWS);
    store.setLiveHistoryProvider(provider);
    store.syncFromLive({ [ID]: entity(ID, '20', SIX_AM) });
    const view = render(
      <HassProvider store={store}>
        <Values id={ID} windowMs={HOUR_MS} />
      </HassProvider>,
    );
    await act(async () => {
      await store.loadHistory(ID, HOUR_MS);
    });
    expect(provider).toHaveBeenLastCalledWith(ID, T0 - HOUR_MS, T0);
    expect(screen.getByTestId('values').textContent).toBe('20,20,20,20');

    // Widening the window fetches the extra history once.
    view.rerender(
      <HassProvider store={store}>
        <Values id={ID} windowMs={DAY_MS} />
      </HassProvider>,
    );
    await act(async () => {
      await store.loadHistory(ID, DAY_MS);
    });
    expect(provider).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('values').textContent).toBe('10,10,20,20');
  });

  it('useStateHistory returns the on/off runs and follows changes', async () => {
    const door = 'binary_sensor.barn_door';
    const store = new HassStore();
    store.setLiveHistoryProvider(async () => [
      { t: T0 - DAY_MS, s: 'off' },
      { t: T0 - 3 * HOUR_MS, s: 'on' },
    ]);
    store.syncFromLive({ [door]: entity(door, 'on', T0 - 3 * HOUR_MS) });
    render(
      <HassProvider store={store}>
        <Timeline id={door} />
      </HassProvider>,
    );
    await act(async () => {
      await store.loadHistory(door);
    });
    expect(screen.getByTestId('timeline').textContent).toBe('off>on');
    act(() => {
      store.syncFromLive({ [door]: entity(door, 'off', T0 + 1_000) });
    });
    expect(screen.getByTestId('timeline').textContent).toBe('off>on>off');
  });

  it('keeps one subscription across re-renders', () => {
    const store = new HassStore({ [ID]: entity(ID, '50', T0 - 60_000) });
    store.setHistoryProvider(createDemoHistory((id) => store.getEntity(id)));
    const subscribe = vi.spyOn(store, 'subscribeHistory');
    const tree = (points: number, windowMs?: number) => (
      <HassProvider store={store}>
        <Values id={ID} points={points} windowMs={windowMs} />
      </HassProvider>
    );
    const view = render(tree(4));
    expect(subscribe).toHaveBeenCalledTimes(1);
    // React resubscribes whenever the subscribe function changes identity.
    // A plain re-render, or a new point count, must not do that: every
    // resubscribe is a load() call and, for the last tile on the page, a
    // refresh timer torn down and started again.
    view.rerender(tree(4));
    view.rerender(tree(4));
    view.rerender(tree(30));
    expect(subscribe).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('values').textContent?.split(',')).toHaveLength(30);
    // A new window is a different subscription, once.
    view.rerender(tree(30, HOUR_MS));
    view.rerender(tree(30, HOUR_MS));
    expect(subscribe).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(1);
  });

  it('renders more panes on one sensor than the cache keeps snapshots for', () => {
    const store = new HassStore({ [ID]: entity(ID, '50', T0 - 60_000) });
    store.setHistoryProvider(createDemoHistory((id) => store.getEntity(id)));
    const onRender = vi.fn();
    // Twenty panes, twenty point counts. This used to end in React's
    // "Maximum update depth exceeded": the 17th read emptied the snapshot
    // cache, so every pane got a new array on every read, forever.
    render(
      <HassProvider store={store}>
        {Array.from({ length: 20 }, (_, i) => (
          <Values key={i} id={ID} points={10 + i} onRender={onRender} />
        ))}
      </HassProvider>,
    );
    expect(onRender).toHaveBeenCalledTimes(20);
    expect(screen.getAllByTestId('values')).toHaveLength(20);
    // And a state change still costs one render per pane.
    onRender.mockClear();
    act(() => {
      store.setEntity(ID, { state: '51' });
    });
    expect(onRender).toHaveBeenCalledTimes(20);
  });

  it('stops the refresh timer when the last tile unmounts', async () => {
    const store = new HassStore({ [ID]: entity(ID, '50', T0) });
    store.setHistoryProvider(createDemoHistory((id) => store.getEntity(id)));
    const view = render(
      <HassProvider store={store}>
        <Values id={ID} />
        <Timeline id={ID} />
      </HassProvider>,
    );
    expect(vi.getTimerCount()).toBe(1);
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
