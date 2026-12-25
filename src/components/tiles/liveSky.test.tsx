import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HassProvider, HassStore } from '../../hass';
import { FakeConnection, fakeEntity, fakeHass } from '../../hass/live/fakeHass';
import { Pane } from '../../layout/PaneContext';
import type { HassEntity } from '../../types';
import { CalendarTile } from './CalendarTile';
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
    hass,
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
  const sunday = { ...daily.forecast[2], datetime: new Date(2026, 11, 27, 12).toISOString() };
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
    await pane.answer({ type: 'daily', forecast: [...daily.forecast, sunday] });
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

  it('has hours in the columns when it knows only a day or two', async () => {
    const pane = mount(tile, weather(2), L);
    const before = pane.shape();
    await pane.answer(hourly);
    // One question: the days are made of the same hours.
    expect(pane.connection.asked).toHaveLength(1);
    expect(pane.all('.forecast__day').slice(0, 3)).toEqual(['21', '00', '03']);
    expect(pane.all('.forecast__hi').slice(0, 3)).toEqual(['41\u00b0', '44\u00b0', '47\u00b0']);
    expect(pane.shape()).toBe(before);
    cleanup();
    // In rows an hour has one number, and no bar from the one to the other.
    const tall = mount(tile, weather(2), { w: 336, h: 328 });
    await tall.answer(hourly);
    expect(tall.all('.forecast__track.is-empty').length).toBeGreaterThan(3);
    expect(tall.q('.forecast__bar')).toBeNull();
    cleanup();
    // Two days and nothing else to show are still two days.
    const two = mount(tile, weather(1), L);
    await two.answer(daily);
    expect(two.all('.forecast__day')).toEqual(['Fri', 'Sat']);
  });

  it('says first that it will rain today, when that is likely', async () => {
    const line = async (chance: number, condition = 'rainy', size = M) => {
      const pane = mount(tile, weather(1), size);
      const [today, ...rest] = daily.forecast;
      await pane.answer({
        type: 'daily',
        forecast: [{ ...today, condition, precipitation_probability: chance }, ...rest],
      });
      const found = pane.text('.context-line');
      cleanup();
      return found;
    };
    expect(await line(80)).toBe('Rain 80%, H 58 L 42');
    expect(await line(60, 'snowy')).toBe('Snow 60%, H 58 L 42');
    // Nobody takes a coat for that.
    expect(await line(20)).toBe('H 58 L 42');
    // On half a phone the word for the sky gives way to it, and not the other way around.
    expect(await line(80, 'rainy', { w: 175, h: 104 })).toBe('Rain 80%, H 58 L 42');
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

describe('CalendarTile on a real Home Assistant', () => {
  const tile = <CalendarTile entityId="calendar.family" label="Family" />;
  const dentist = { message: 'Dentist', start_time: '2026-12-25 15:00:00', end_time: '2026-12-25 16:00:00' };
  const calendar = (attributes: object = dentist, state = 'off') =>
    fakeEntity('calendar.family', state, { ...attributes });
  const event = (day: number, hour: number, summary: string) => ({
    summary,
    start: new Date(2026, 11, day, hour).toISOString(),
    end: new Date(2026, 11, day, hour + 1).toISOString(),
    all_day: false,
  });
  const events = [event(25, 15, 'Dentist'), event(26, 9, 'Plumber'), event(26, 17, 'Swimming')];

  for (const [name, size] of Object.entries({ L, M })) {
    it(`has the next event at once and the others in their place (${name})`, async () => {
      const pane = mount(tile, calendar(), size);
      expect(pane.connection.asked[0].message).toEqual({
        type: 'calendar/event/subscribe',
        entity_id: 'calendar.family',
        start: '2026-12-24T05:00:00.000Z',
        end: '2027-01-21T05:00:00.000Z',
      });
      const before = pane.shape();
      expect(pane.text('.headline')).toBe('Dentist');
      expect(pane.all('.agenda__what')).toEqual([]);
      const line = pane.text('.context-line');
      await pane.answer({ events });
      expect(pane.all('.agenda__what')).toEqual(['Plumber', 'Swimming']);
      expect([pane.text('.headline'), pane.text('.context-line'), pane.shape()]).toEqual([
        'Dentist',
        line,
        before,
      ]);
    });
  }

  it('says nothing about an empty calendar before it knows', async () => {
    const pane = mount(tile, calendar({}));
    expect(pane.text('.tile')).toBe('Family');
    await pane.answer({ events: [] });
    expect(pane.text('.missing-state__line')).toBe('No upcoming events');
    await pane.answer({ events });
    expect(pane.text('.headline')).toBe('Dentist');
  });

  // It would be the headline for as long as it takes to ask, and then the dentist.
  it('does not name a holiday of two weeks before it knows what else is today', async () => {
    const holiday = {
      message: 'Holiday',
      all_day: true,
      start_time: '2026-12-20 00:00:00',
      end_time: '2027-01-03 00:00:00',
    };
    const own = { summary: 'Holiday', start: '2026-12-20', end: '2027-01-03', all_day: true };
    const pane = mount(tile, calendar(holiday, 'on'));
    expect(pane.text('.tile')).toBe('Family');
    await pane.answer({ events: [own, event(24, 21, 'Dinner')] });
    expect(pane.text('.headline')).toBe('Dinner');
    cleanup();
    // Nobody will say it, so it is the best there is.
    const refused = mount(tile, calendar(holiday, 'on'));
    await refused.refuse();
    expect(refused.text('.headline')).toBe('Holiday');
  });

  it('keeps the next event when it is further off than four weeks', async () => {
    const pane = mount(tile, calendar({ message: 'Sailing', start_time: '2027-05-01 09:00:00' }));
    await pane.answer({ events: [] });
    expect(pane.text('.headline')).toBe('Sailing');
    expect(pane.text('.context-line')).toBe('May 1 09:00');
  });

  it('says once and quietly that the rest is not to be had', async () => {
    const pane = mount(tile, calendar());
    await pane.refuse();
    expect(pane.text('.headline')).toBe('Dentist');
    expect(pane.all('.slot-note')).toEqual(['Later events not available']);
    expect(pane.q('.tile--warn, .tile--alarm, .tile--stale')).toBeNull();
    pane.open();
    // It is not "1 event" when nobody knows.
    expect(pane.q('.tile-modal__pill')).toBeNull();
    cleanup();
    const empty = mount(tile, calendar({}));
    await empty.refuse();
    expect(empty.text('.missing-state__line')).toBe('Events not available');
  });

  it('keeps what there was when the service behind it does not answer', async () => {
    const pane = mount(tile, calendar());
    await pane.answer({ events });
    await pane.answer({ events: null });
    expect(pane.all('.agenda__what')).toEqual(['Plumber', 'Swimming']);
  });

  it('asks for the next day at midnight and has the list all the while', async () => {
    vi.setSystemTime(new Date(2026, 11, 25, 23, 58, 30));
    const pane = mount(tile, calendar({}));
    await pane.answer({ events: [event(25, 23, 'Late show'), ...events.slice(1)] });
    expect(pane.text('.context-line')).toBe('Now, until 00:00');
    expect(pane.all('.agenda__day')).toEqual(['Tomorrow', 'Tomorrow']);
    await act(async () => vi.advanceTimersByTime(2 * 60_000));
    expect(pane.connection.asked.map((a) => a.message.start)).toEqual([
      '2026-12-25T05:00:00.000Z',
      '2026-12-26T05:00:00.000Z',
    ]);
    // The show is over, and the plumber comes today.
    expect(pane.text('.headline')).toBe('Plumber');
    expect(pane.text('.context-line')).toBe('Today 09:00');
    await pane.answer({ events: [events[1]] });
    expect(pane.q('.agenda')).toBeNull();
  });

  it('asks an older Home Assistant over REST, with the window in the address', async () => {
    const pane = mount(tile, calendar());
    const rest = [{ summary: 'Vet', start: { date: '2026-12-26' }, end: { date: '2026-12-27' } }];
    vi.mocked(pane.hass.callApi!).mockResolvedValue(rest);
    await act(async () => pane.connection.asked[0].refuse('unknown_command'));
    await act(async () => vi.advanceTimersByTime(0));
    expect(pane.hass.callApi).toHaveBeenCalledWith(
      'GET',
      'calendars/calendar.family?start=2026-12-24T05%3A00%3A00.000Z&end=2027-01-21T05%3A00%3A00.000Z',
    );
    expect([pane.text('.headline'), pane.text('.context-line')]).toEqual(['Vet', 'Sat, all day']);
  });

  it('shows from when to when in the window', async () => {
    const pane = mount(tile, calendar());
    const holiday = { summary: 'Holiday', start: '2026-12-22', end: '2027-01-03', all_day: true };
    await pane.answer({ events: [holiday, ...events] });
    // Tomorrow, and what is next all the same.
    expect(pane.text('.headline')).toBe('Dentist');
    pane.open();
    // The order of the pane, and the days by the names they have there.
    expect(pane.all('.agenda-detail__day').slice(0, 2)).toEqual(['Tomorrow', 'Tue, Dec 22 to Sat, Jan 2']);
    expect(pane.text('.tile-modal__pill')).toBe('4 events');
  });

  it('does not lead with a holiday on its first day, and says until when it is', async () => {
    const holiday = { summary: 'Winter break', start: '2026-12-24', end: '2027-01-03', all_day: true };
    const vet = event(24, 21, 'Vet');
    const own = calendar(
      {
        message: 'Winter break',
        start_time: '2026-12-24 00:00:00',
        all_day: true,
        end_time: '2027-01-03 00:00:00',
      },
      'on',
    );
    const pane = mount(tile, own);
    // Something may come before it, and nobody knows yet.
    expect(pane.text('.headline')).toBe('');
    await pane.answer({ events: [holiday, vet] });
    expect(pane.text('.headline')).toBe('Vet');
    expect(pane.all('.agenda__time')).toEqual(['to Jan 2']);
  });

  it('says in a short pane whether that was it for today', async () => {
    const S = { w: 336, h: 104 };
    const pane = mount(tile, calendar(), S);
    const today = [event(24, 21, 'Vet'), event(24, 22, 'Call')];
    await pane.answer({ events: [...today, ...events] });
    expect(pane.text('.tile__meta')).toBe('1 more today');
    await pane.answer({ events: [today[0], ...events] });
    expect(pane.q('.tile__meta')).toBeNull();
  });

  it('says of an event that is on when it ends, and prints an address in one tone', async () => {
    vi.setSystemTime(new Date(2026, 11, 24, 20, 32));
    const pane = mount(tile, calendar({}), { w: 680, h: 328 });
    const lesson = { ...event(24, 20, 'Swimming'), location: 'Main Street 12' };
    await pane.answer({ events: [lesson, ...events] });
    expect(pane.text('.stats')).toBe('Ends in28min WhereMain Street 12');
    expect(pane.q('.stats .is-word')?.textContent).toBe('Main Street 12');
    cleanup();
    const low = mount(tile, calendar({}), M);
    await low.answer({ events: [lesson, ...events] });
    expect(low.text('.context-line')).toBe('Now, until 21:00, Main Street 12');
    expect([...document.querySelectorAll('.context-line b')].map((b) => b.textContent)).toEqual(['21:00']);
  });
});
