import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HassProvider, HassStore } from '../../hass';
import { FakeConnection, fakeEntity, fakeHass } from '../../hass/live/fakeHass';
import { Pane } from '../../layout/PaneContext';
import type { HassEntity } from '../../types';
import { WeatherTile } from './WeatherTile';

// The panes whose data Home Assistant sends a moment after the state: what they say
// before it is there, when it is refused, and when there is none.
const NOW = new Date(2026, 11, 24, 20, 47).getTime(); // Thursday evening
const L = { w: 680, h: 216 };
const M = { w: 336, h: 216 };

function mount(pane: React.ReactNode, entity: HassEntity, size = L) {
  const connection = new FakeConnection();
  connection.reply = () => 'hold';
  const hass = fakeHass(connection, [entity]);
  const store = new HassStore();
  store.setEnv({ locale: { language: 'en', time_format: '24' } });
  store.setLiveLink(hass);
  store.syncFromLive(hass.states!);
  const { container } = render(
    <HassProvider store={store}>
      <Pane initial={size}>{pane}</Pane>
    </HassProvider>,
  );
  // A window is a portal, so it is not in the container.
  const q = (selector: string) => container.ownerDocument.querySelector(selector);
  const text = (selector: string) => (q(selector)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  return {
    connection,
    q,
    text,
    all: (selector: string) =>
      [...container.ownerDocument.querySelectorAll(selector)].map((n) =>
        (n.textContent ?? '').replace(/\s+/g, ' ').trim(),
      ),
    // Which slots the pane has. As long as this is the same, nothing in it has moved.
    shape: () => q('.tile__body')?.className,
    open: () => fireEvent.click(q('.tile')!),
    answer: (event: unknown, i = connection.asked.length - 1) =>
      act(async () => {
        connection.asked[i].accept();
        connection.asked[i].send(event);
      }),
    refuse: (i = connection.asked.length - 1) =>
      act(async () => connection.asked[i].refuse('home_assistant_error')),
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('WeatherTile on a real Home Assistant', () => {
  const weather = (supported_features: number) =>
    fakeEntity('weather.home', 'partlycloudy', {
      temperature: 54.4,
      temperature_unit: '\u00b0F',
      humidity: 62,
      supported_features,
    });
  const tile = <WeatherTile entityId="weather.home" label="Home" />;
  const daily = {
    type: 'daily',
    forecast: [0, 1, 2].map((d) => ({
      datetime: new Date(2026, 11, 24 + d, 12).toISOString(),
      condition: 'rainy',
      temperature: 58 + d,
      templow: 42 - d,
    })),
  };
  const hourly = {
    type: 'hourly',
    forecast: Array.from({ length: 30 }, (_, i) => ({
      datetime: new Date(2026, 11, 24, 20 + i).toISOString(),
      condition: 'rainy',
      temperature: 40 + (i % 12),
      precipitation_probability: 10 + i,
    })),
  };

  for (const [name, size] of Object.entries({ L, M })) {
    it(`keeps the place of the forecast until it is there (${name})`, async () => {
      const pane = mount(tile, weather(1), size);
      expect(pane.text('.hero__num')).toBe('54');
      expect(pane.text('.context-line')).toBe('');
      expect(pane.all('.forecast__day')).toEqual([]);
      const before = pane.shape();
      await pane.answer(daily);
      expect(pane.all('.forecast__day')).toEqual(['Fri', 'Sat']);
      expect(pane.text('.context-line')).toBe('H 58 L 42');
      expect(pane.shape()).toBe(before);
    });
  }

  it('has the figures in that place when the entity has no forecast', () => {
    const { connection, q, text } = mount(tile, weather(0), M);
    expect(connection.asked).toHaveLength(0);
    expect(q('.forecast, .context-line')).toBeNull();
    expect(text('.stats')).toContain('Humidity62%');
  });

  it('says once that there is no forecast to be had, where it would stand', async () => {
    const pane = mount(tile, weather(3));
    await pane.refuse();
    expect(pane.all('.slot-note')).toEqual(['Forecast not available']);
    expect(pane.q('.tile--warn, .tile--alarm, .tile--stale')).toBeNull();
    pane.open();
    await pane.refuse();
    expect(pane.all('.weather-detail .slot-note')).toEqual(['Forecast not available']);
  });

  it('prints a low alone when only the night is left', async () => {
    const pane = mount(tile, weather(1));
    const [today, ...rest] = daily.forecast;
    await pane.answer({ type: 'daily', forecast: [{ ...today, temperature: null }, ...rest] });
    expect(pane.text('.context-line')).toBe('L 42');
  });

  it('asks for the hours when somebody opens the window', async () => {
    const pane = mount(tile, weather(3));
    await pane.answer(daily);
    expect(pane.connection.asked.map((a) => a.message.forecast_type)).toEqual(['daily']);
    pane.open();
    expect(pane.connection.asked.map((a) => a.message.forecast_type)).toEqual(['daily', 'hourly']);
    expect(pane.q('.hourly--waiting')).not.toBeNull();
    await pane.answer(hourly);
    expect(pane.q('.hourly--waiting')).toBeNull();
    expect(pane.text('.hourly__title')).toBe('Next 24 hours');
    expect(pane.all('.hourly__num')).toEqual(['51\u00b0', '40\u00b0', '33%']);
    expect(pane.q('.hourly__plots')?.getAttribute('aria-label')).toBe(
      'Next 24 hours, 40\u00b0 to 51\u00b0, chance of rain up to 33%',
    );
    // Midnight is the name of a day.
    expect(pane.all('.hourly__axis span')).toContain('Fri');
  });

  it('leaves the hours out for an entity that has none', async () => {
    const pane = mount(tile, weather(1));
    await pane.answer(daily);
    pane.open();
    expect(pane.connection.asked).toHaveLength(1);
    expect(pane.q('.hourly')).toBeNull();
    expect(pane.all('.weather-detail__dow')).toEqual(['Thu', 'Fri', 'Sat']);
  });
});
