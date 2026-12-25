import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HassEntity } from '../../types';
import { HassProvider } from '../HassProvider';
import { HassStore } from '../HassStore';
import { FakeConnection, fakeEntity, fakeHass } from './fakeHass';
import { useForecast, useHourlyForecast } from './useForecast';

// What is asked for, and when again. What the answers mean is in forecast.test.ts.
const NOW = new Date(2026, 11, 24, 20, 47).getTime();
const HOME = 'weather.home';
const DAILY = 1;
const HOURLY = 2;

const weather = (attributes: Record<string, unknown>, state = 'sunny') =>
  fakeEntity(HOME, state, { temperature: 54, temperature_unit: '\u00b0F', ...attributes });
const day = (ahead: number, temperature: number) => ({
  datetime: new Date(2026, 11, 24 + ahead, 12).toISOString(),
  condition: 'sunny',
  temperature,
  templow: temperature - 10,
});
const hours = (count: number) =>
  Array.from({ length: count }, (_, i) => ({
    datetime: new Date(2026, 11, 24, 20 + i).toISOString(),
    condition: 'sunny',
    temperature: 40 + i,
  }));

const Panes = () => {
  const days = useForecast(HOME, NOW);
  const next = useHourlyForecast(HOME, NOW);
  return (
    <>
      <i>{days.data ? days.data.map((d) => d.hi).join() : days.phase}</i>
      <b>{next.data ? next.data.map((h) => h.temp).join() : next.phase}</b>
    </>
  );
};

function mount(entity: HassEntity, { live = true } = {}) {
  const connection = new FakeConnection();
  const store = new HassStore(live ? {} : { [HOME]: entity });
  const sync = (now: HassEntity) => {
    const hass = fakeHass(connection, [now]);
    store.setLiveLink(hass);
    store.syncFromLive(hass.states!);
  };
  if (live) sync(entity);
  const { container } = render(
    <HassProvider store={store}>
      <Panes />
    </HassProvider>,
  );
  const asked = () => connection.asked.map((a) => a.message.forecast_type);
  return {
    connection,
    asked,
    sync: (now: HassEntity) => act(async () => sync(now)),
    send: (forecast: unknown, i = asked().length - 1) =>
      act(async () => connection.asked[i].send({ type: asked()[i], forecast })),
    days: () => container.querySelector('i')?.textContent,
    hours: () => container.querySelector('b')?.textContent,
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('useForecast', () => {
  it('asks for the days once and says nothing until they are there', async () => {
    const pane = mount(weather({ supported_features: DAILY }));
    expect(pane.asked()).toEqual(['daily']);
    expect([pane.days(), pane.hours()]).toEqual(['waiting', 'none']);
    await pane.send([day(0, 58), day(1, 60)]);
    expect(pane.days()).toBe('58,60');
    // The temperature moved. That is no reason to ask again.
    await pane.sync(weather({ supported_features: DAILY, temperature: 55 }));
    expect(pane.asked()).toHaveLength(1);
  });

  it('makes the days and the hours of one question where there are only hours', async () => {
    const pane = mount(weather({ supported_features: HOURLY }));
    expect(pane.asked()).toEqual(['hourly']);
    await pane.send(hours(30));
    // Of tomorrow all 24.
    expect(pane.days()).toBe('67');
    expect(pane.hours()?.split(',')).toHaveLength(25);
  });

  it('has no hours when there are two of them', async () => {
    const pane = mount(weather({ supported_features: HOURLY }));
    await pane.send(hours(2));
    expect(pane.hours()).toBe('none');
  });

  // 71 degrees now and 15 tomorrow.
  it('never has the numbers of one unit under the sign of another', async () => {
    const pane = mount(weather({ supported_features: DAILY, temperature_unit: '\u00b0C' }));
    await pane.send([day(1, 15)]);
    expect(pane.days()).toBe('15');
    await pane.sync(weather({ supported_features: DAILY }));
    expect(pane.asked()).toHaveLength(2);
    expect(pane.days()).toBe('waiting');
    await pane.send([day(1, 59)]);
    expect(pane.days()).toBe('59');
  });

  it('asks nothing about an entity that is offline, and has the days back with it', async () => {
    const pane = mount(weather({ supported_features: DAILY }));
    await pane.send([day(1, 60)]);
    // What Home Assistant keeps of the attributes then.
    await pane.sync(fakeEntity(HOME, 'unavailable', { supported_features: DAILY }));
    expect(pane.asked()).toHaveLength(1);
    expect(pane.days()).toBe('none');
    await pane.sync(weather({ supported_features: DAILY }));
    expect(pane.days()).toBe('60');
  });

  it('says so when Home Assistant has none at the moment, and shows the next one', async () => {
    const pane = mount(weather({ supported_features: DAILY }));
    await pane.send(null);
    expect(pane.days()).toBe('none');
    await pane.send([day(1, 60)]);
    expect(pane.days()).toBe('60');
  });

  it('reads the attribute of an old template weather, and asks nothing', () => {
    const pane = mount(weather({ forecast: [day(1, 61), day(2, 62)] }));
    expect(pane.asked()).toEqual([]);
    expect([pane.days(), pane.hours()]).toEqual(['61,62', 'none']);
  });

  it('has the days and the hours of a sample at once', () => {
    const sample = weather({ supported_features: 3, forecast: [day(1, 61)], forecast_hourly: hours(4) });
    const pane = mount(sample, { live: false });
    expect(pane.asked()).toEqual([]);
    expect([pane.days(), pane.hours()]).toEqual(['61', '40,41,42,43']);
  });
});
