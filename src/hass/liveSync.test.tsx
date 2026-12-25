import { act, cleanup, render } from '@testing-library/react';
import type { FC } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HassEntity } from '../types';
import { heldSince } from '../components/pane/spells';
import { SamplesShown, HassProvider } from './HassProvider';
import { HassStore } from './HassStore';
import { HOUR_MS, MINUTE_MS, type RawPoint } from './historySeries';
import { useEntities, useEntity } from './useEntity';
import { useEntityDisplay } from './useEntityDisplay';

// What Home Assistant sends against what the store keeps: the overlay of the live
// states on the samples, and everything that can be missing from it.
const NOW = new Date(2026, 11, 24, 15, 0).getTime();
const DOOR = 'binary_sensor.front_door';

function entity(id: string, state: string, changed = NOW, attributes: HassEntity['attributes'] = {}) {
  const stamp = new Date(changed).toISOString();
  return {
    entity_id: id,
    state,
    attributes,
    last_changed: stamp,
    last_updated: stamp,
    context: { id: 'ctx', user_id: null, parent_id: null },
  };
}
const snapshot = (...entities: HassEntity[]) => Object.fromEntries(entities.map((e) => [e.entity_id, e]));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('syncFromLive', () => {
  it('tells nobody about a snapshot in which nothing changed', () => {
    const store = new HassStore();
    store.syncFromLive(snapshot(entity(DOOR, 'off'), entity('sensor.power', '420')));
    const told = vi.fn();
    store.subscribe(DOOR, told);
    store.subscribe('sensor.power', told);
    // Home Assistant sends every state with every change of any of them.
    store.syncFromLive(snapshot(entity(DOOR, 'off'), entity('sensor.power', '420')));
    expect(told).not.toHaveBeenCalled();
    store.syncFromLive(snapshot(entity(DOOR, 'off'), entity('sensor.power', '430')));
    expect(told).toHaveBeenCalledTimes(1);
  });

  it('compares the attributes only of what is a new object', () => {
    // Written out as text for every entity at every update, a house with 2,500 of
    // them cost 8 ms a time on a desktop.
    const toJSON = vi.fn(() => ({}));
    const attributes = Object.defineProperty({}, 'toJSON', { value: toJSON });
    const store = new HassStore();
    const power = entity('sensor.power', '420', NOW, attributes);
    store.syncFromLive(snapshot(power));
    store.syncFromLive(snapshot(power));
    expect(toJSON).not.toHaveBeenCalled();
    store.syncFromLive(snapshot({ ...power, attributes: { unit_of_measurement: 'W' } }));
    expect(store.getEntity('sensor.power')?.attributes).toEqual({ unit_of_measurement: 'W' });
  });

  it('takes the same state from a later moment: the door was opened while the screen slept', async () => {
    const opened = NOW - 20 * MINUTE_MS;
    const rows: RawPoint[] = [{ t: NOW - 40 * HOUR_MS, s: 'off' }];
    const store = new HassStore();
    const provider = vi.fn(async () => [...rows]);
    store.setLiveHistoryProvider(provider);
    vi.setSystemTime(NOW - 8 * HOUR_MS);
    store.syncFromLive(snapshot(entity(DOOR, 'off', NOW - 40 * HOUR_MS)));
    const off = store.subscribeHistory(DOOR, () => {});
    await vi.advanceTimersByTimeAsync(0);
    expect(provider).toHaveBeenCalledTimes(1);

    // Awake again. The recorder knows what happened in between.
    vi.setSystemTime(NOW);
    rows.push({ t: opened - 5 * MINUTE_MS, s: 'on' }, { t: opened, s: 'off' });
    store.syncFromLive(snapshot(entity(DOOR, 'off', opened)));
    expect(Date.parse(store.getEntity(DOOR)!.last_changed)).toBe(opened);
    await vi.advanceTimersByTimeAsync(0);
    expect(provider).toHaveBeenCalledTimes(2);
    expect(heldSince('off', opened, store.getStateHistory(DOOR))).toEqual({ since: opened, atLeast: false });
    off();
  });

  it('asks for no history when a number is stamped again', async () => {
    const store = new HassStore();
    const provider = vi.fn(async () => [{ t: NOW - HOUR_MS, s: '20' }]);
    store.setLiveHistoryProvider(provider);
    store.syncFromLive(snapshot(entity('sensor.t', '20', NOW - HOUR_MS)));
    const off = store.subscribeHistory('sensor.t', () => {});
    await vi.advanceTimersByTimeAsync(0);
    vi.setSystemTime(NOW + 5 * MINUTE_MS);
    store.syncFromLive(snapshot(entity('sensor.t', '20', NOW + 5 * MINUTE_MS)));
    await vi.advanceTimersByTimeAsync(0);
    expect(provider).toHaveBeenCalledTimes(1);
    off();
  });

  it('lets go of an entity Home Assistant no longer has', () => {
    const store = new HassStore();
    store.syncFromLive(snapshot(entity('sensor.leak', 'off'), entity(DOOR, 'off')));
    const told = vi.fn();
    store.subscribe('sensor.leak', told);
    store.syncFromLive(snapshot(entity(DOOR, 'off')));
    expect(store.getEntity('sensor.leak')).toBeNull();
    expect(store.isLiveEntity('sensor.leak')).toBe(false);
    expect(told).toHaveBeenCalledWith(null);
  });

  it('does not take an empty snapshot for a house without devices', () => {
    const store = new HassStore(snapshot(entity('sensor.sample', '1')));
    store.syncFromLive({});
    expect(store.isLive()).toBe(false);
    store.syncFromLive(snapshot(entity(DOOR, 'off')));
    store.syncFromLive({});
    expect(store.getEntity(DOOR)?.state).toBe('off');
  });

  it('takes an empty text for a state', () => {
    const store = new HassStore();
    store.syncFromLive(snapshot(entity('input_text.note', 'Milk')));
    store.syncFromLive(snapshot(entity('input_text.note', '')));
    expect(store.getEntity('input_text.note')?.state).toBe('');
  });
});

describe('sample data once a real Home Assistant is connected', () => {
  const Pane: FC<{ id: string }> = ({ id }) => {
    const display = useEntityDisplay(id);
    const extra = useEntity(id);
    const [listed] = useEntities([id]);
    return <p>{[display.missing?.kind ?? display.entity?.state, extra?.state, listed?.state].join('|')}</p>;
  };
  const leak = entity('binary_sensor.water_leak_basement', 'on', NOW, { device_class: 'moisture' });
  const mount = () => {
    const store = new HassStore(snapshot(leak));
    const { container } = render(
      <HassProvider store={store}>
        <Pane id={leak.entity_id} />
        <SamplesShown>
          <Pane id={leak.entity_id} />
        </SamplesShown>
      </HassProvider>,
    );
    return { store, read: () => [...container.querySelectorAll('p')].map((p) => p.textContent) };
  };

  it('says that it is a sample, and never the alarm in it', () => {
    const { store, read } = mount();
    expect(read()).toEqual(['on|on|on', 'on|on|on']);
    act(() => store.syncFromLive(snapshot(entity(DOOR, 'off'))));
    // The catalog is made of samples and goes on showing them.
    expect(read()).toEqual(['demo||', 'on|on|on']);
  });

  it('gives way to the real one when that arrives', () => {
    const { store, read } = mount();
    act(() => store.syncFromLive(snapshot(entity(DOOR, 'off'))));
    act(() => store.syncFromLive(snapshot(entity(DOOR, 'off'), { ...leak, state: 'off' })));
    expect(read()).toEqual(['off|off|off', 'off|off|off']);
  });
});

describe('a detector that has not reported', () => {
  it('becomes a warning by itself when it stays silent after a restart', () => {
    const Pane: FC = () => {
      const { missing } = useEntityDisplay('binary_sensor.smoke');
      return <p>{`${missing?.status}: ${missing?.line}`}</p>;
    };
    const store = new HassStore(
      snapshot(entity('binary_sensor.smoke', 'unknown', NOW, { device_class: 'smoke' })),
    );
    store.setEnv({ locale: { language: 'en', time_format: '24' } });
    const { container } = render(
      <HassProvider store={store}>
        <Pane />
      </HassProvider>,
    );
    expect(container.textContent).toBe('stale: Waiting for first reading');
    act(() => void vi.advanceTimersByTime(10 * MINUTE_MS));
    expect(container.textContent).toBe('warn: No reading since 15:00');
  });
});
