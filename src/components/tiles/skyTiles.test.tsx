import { act, cleanup, fireEvent, render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetDecimalsCache } from '../../format/value';
import { HassProvider, HassStore } from '../../hass';
import { DAY_MS, HOUR_MS, MINUTE_MS, type RawPoint } from '../../hass/historySeries';
import { Pane } from '../../layout/PaneContext';
import type { HassEntity } from '../../types';
import { CalendarTile } from './CalendarTile';
import { CameraTile } from './CameraTile';
import { ClockTile } from './ClockTile';
import { CountdownTile } from './CountdownTile';
import { MailboxTile } from './MailboxTile';
import { SunMoonTile } from './SunMoonTile';
import { TrashScheduleTile } from './TrashScheduleTile';
import { WeatherRadarTile } from './WeatherRadarTile';
import { WeatherTile } from './WeatherTile';
import { WeeklyDigestTile } from './WeeklyDigestTile';
import { WindCompassTile } from './WindCompassTile';

// The glance panes against a real store: what they say, and above all what they
// say when they do not know. Layout is checked in the browser (tests/panes).
const NOW = new Date(2026, 11, 24, 20, 47).getTime(); // Thursday evening

function entity(id: string, state: string, attributes: Record<string, unknown> = {}): HassEntity {
  const stamp = new Date(NOW - HOUR_MS).toISOString();
  return {
    entity_id: id,
    state,
    attributes,
    last_changed: stamp,
    last_updated: stamp,
    context: { id: 'ctx', user_id: null, parent_id: null },
  };
}

type Size = [w: number, h: number];
const S: Size = [336, 104];
const M: Size = [336, 216];
const T: Size = [336, 328];
const L: Size = [680, 216];
const PHONE: Size = [175, 216];

function mount(
  ui: ReactElement,
  entities: HassEntity[] = [],
  { size = M, history = {} }: { size?: Size; history?: Record<string, RawPoint[]> } = {},
) {
  const store = new HassStore(Object.fromEntries(entities.map((e) => [e.entity_id, e])));
  store.setEnv({ locale: { language: 'en', time_format: '24', number_format: 'comma_decimal' } });
  store.setHistoryProvider((id) => history[id] ?? []);
  const { container } = render(
    <HassProvider store={store}>
      <Pane initial={{ w: size[0], h: size[1] }}>{ui}</Pane>
    </HassProvider>,
  );
  const q = (selector: string) => container.querySelector(selector);
  const text = (selector: string) => (q(selector)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const all = (selector: string) =>
    [...container.querySelectorAll(selector)].map((n) => (n.textContent ?? '').replace(/\s+/g, ' ').trim());
  return { q, text, all, store, container };
}

const calm = (q: (s: string) => Element | null) =>
  expect(q('.tile--alarm, .tile--warn, .is-blinking')).toBeNull();

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  resetDecimalsCache();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('WeatherTile', () => {
  const at = (days: number) => new Date(NOW + days * DAY_MS).toISOString();
  const forecast = [0, 1, 2, 3].map((d) => ({
    datetime: at(d),
    condition: 'rainy',
    temperature: 58 + d,
    templow: 42 - d,
  }));
  const weather = (attributes: Record<string, unknown> = {}, state = 'partlycloudy') =>
    entity('weather.home', state, {
      temperature: 54.4,
      temperature_unit: '\u00b0F',
      humidity: 62,
      wind_speed: 8,
      wind_speed_unit: 'mph',
      wind_bearing: 247,
      ...attributes,
    });
  const tile = <WeatherTile entityId="weather.home" label="Home" />;

  it('shows the number, the sky, today in the line and the days from tomorrow', () => {
    const { text, all } = mount(tile, [weather({ forecast })]);
    expect(text('.hero__num')).toBe('54');
    expect(text('.hero-note__text')).toBe('Partly cloudy');
    // Two facts about the number under it, and the other two up in the header.
    expect(text('.context-line')).toBe('H 58 L 42');
    expect(text('.tile__meta')).toBe('Wind 8 mph WSW, humidity 62%');
    expect(all('.forecast__day')).toEqual(['Fri', 'Sat', 'Sun']);
  });

  it('keeps the wind and the humidity out of a short pane, and out of a narrow header', () => {
    const at = (size: Size, label = 'Home') => {
      const { text } = mount(<WeatherTile entityId="weather.home" label={label} />, [weather({ forecast })], {
        size,
      });
      const found = text('.tile__meta');
      cleanup();
      return found;
    };
    expect(at(S)).toBe('');
    expect(at([242, 216], 'Weather at home')).toBe('Wind 8 mph WSW');
    expect(at(PHONE, 'Weather at home')).toBe('');
  });

  it('has two figures in the header of a low pane, and one row where there is no header for them', () => {
    const at = (size: Size) => {
      const { text, all } = mount(<WeatherTile entityId="weather.home" label="Home" />, [weather()], {
        size,
      });
      const found = [text('.tile__meta'), all('.tag-row').length];
      cleanup();
      return found;
    };
    expect(at([336, 160])).toEqual(['Wind 8 mph WSW, humidity 62%', 0]);
    expect(at([336, 188])).toEqual(['', 2]);
    // Half a phone hides what is in the header.
    expect(at([175, 160])).toEqual(['', 1]);
  });

  it('says each figure once, also where the pane lists them', () => {
    const { text } = mount(tile, [weather({ forecast })], { size: L });
    expect(text('.context-line')).toBe('H 58 L 42');
    expect(text('.stats')).toContain('Humidity62%');
  });

  it('stands on its own without a forecast, and makes up no high or low', () => {
    const { q, text } = mount(tile, [weather()]);
    expect(q('.forecast')).toBeNull();
    expect(text('.tile')).not.toMatch(/\bH \d/);
    expect(text('.stats')).toContain('Wind8mph WSW');
  });

  it('names the sky under the number in a phone pane', () => {
    const { q, text } = mount(tile, [weather({ forecast })], { size: PHONE });
    expect(q('.hero-note__text')).toBeNull();
    expect(text('.context-line')).toMatch(/^Partly cloudy/);
  });

  it('shows no unit it was not given, and says offline when it is', () => {
    const bare = weather({ wind_speed_unit: undefined, wind_bearing: undefined });
    expect(mount(tile, [bare]).text('.stats')).toContain('Wind8');
    cleanup();
    const { text, q } = mount(tile, [weather({}, 'unavailable')]);
    expect(text('.tile__word')).toBe('Offline');
    expect(q('.hero__num')).toBeNull();
  });
});

describe('WindCompassTile', () => {
  const speed = (state: string) => entity('sensor.speed', state, { unit_of_measurement: 'mph' });
  const from = (state: string) => entity('sensor.from', state, { unit_of_measurement: '\u00b0' });
  const gust = entity('sensor.gust', '14.2', { unit_of_measurement: 'mph' });
  const tile = <WindCompassTile speedEntityId="sensor.speed" directionEntityId="sensor.from" />;

  it('points to where the wind comes from and says so', () => {
    const { q, all, text } = mount(
      <WindCompassTile
        speedEntityId="sensor.speed"
        directionEntityId="sensor.from"
        gustEntityId="sensor.gust"
      />,
      [speed('8.4'), from('247'), gust],
    );
    expect(q('.wind-dial__marker')?.getAttribute('transform')).toMatch(/^rotate\(247 /);
    expect(text('.wind-dial .hero__num')).toBe('8.4');
    expect(all('.stat-cell')).toEqual(['FromWSW247\u00b0', 'Gusts14.2mph']);
    expect(text('.tile__word')).toBe('Gentle breeze');
  });

  it('puts a gust sensor of another make in the unit of the speed', () => {
    const gusts = (unit: string) => {
      const { all } = mount(
        <WindCompassTile
          speedEntityId="sensor.speed"
          directionEntityId="sensor.from"
          gustEntityId="sensor.gust"
        />,
        [speed('8.4'), from('247'), entity('sensor.gust', '32', { unit_of_measurement: unit })],
      );
      const cell = all('.stat-cell')[1];
      cleanup();
      return cell;
    };
    expect(gusts('km/h')).toBe('Gusts19.9mph');
    // One nobody can convert keeps its own.
    expect(gusts('Bft')).toContain('Bft');
  });

  it('draws no marker while the direction is silent, and says so', () => {
    const silent = mount(tile, [speed('8.4'), from('unavailable')]);
    expect(silent.q('.wind-dial')).not.toBeNull();
    expect(silent.q('.wind-dial__marker')).toBeNull();
    expect(silent.text('.stat-cell')).toBe('FromUnknown');
    cleanup();
    // No wind has no direction, and nobody is missing one.
    const calm = mount(tile, [speed('0'), from('90')]);
    expect(calm.q('.wind-dial__marker')).toBeNull();
    expect(calm.text('.tile')).not.toContain('From');
  });

  it('is a number and its breeze without a sensor for the direction', () => {
    const { q, text } = mount(tile, [speed('8.4')]);
    expect(q('.wind-dial')).toBeNull();
    expect(text('.hero__num')).toBe('8.4');
    expect(text('.context-line')).toBe('Gentle breeze');
  });

  it('prints no high from an hour of history', () => {
    const thin = Array.from({ length: 12 }, (_, i) => ({ t: NOW - (60 - i * 5) * MINUTE_MS, s: '9' }));
    const { text } = mount(tile, [speed('8.4'), from('90')], { history: { 'sensor.speed': thin } });
    expect(text('.tile')).not.toContain('High');
  });
});

describe('SunMoonTile', () => {
  const sun = (state: string, attributes: Record<string, unknown> = {}) =>
    entity('sun.sun', state, attributes);
  const iso = (h: number) => new Date(NOW + h * HOUR_MS).toISOString();
  const night = { next_rising: iso(11), next_setting: iso(20) };
  const tile = <SunMoonTile sunEntityId="sun.sun" moonEntityId="sensor.moon" />;

  it('counts to sunrise at night and draws no sun', () => {
    const { q, text } = mount(tile, [sun('below_horizon', night), entity('sensor.moon', 'full_moon')]);
    expect(text('.sky__center')).toBe('11 h until sunrise');
    expect(q('.sun-arch__sun')).toBeNull();
    expect(text('.sky__moon')).toBe('Full moon');
  });

  it('puts the sun on its arc by day', () => {
    const { q, text } = mount(tile, [sun('above_horizon', { next_rising: iso(14), next_setting: iso(2.5) })]);
    expect(q('.sun-arch__sun')).not.toBeNull();
    expect(text('.sky__center')).toBe('2 h 30 min of daylight left');
  });

  it('shows no moon it does not know', () => {
    for (const moon of [[], [entity('sensor.moon', 'unknown')], [entity('sensor.moon', 'constructor')]]) {
      expect(mount(tile, [sun('below_horizon', night), ...moon]).q('.moon-glyph')).toBeNull();
      cleanup();
    }
  });

  it('says Day or Night when the entity has no times', () => {
    const { text, q } = mount(tile, [sun('below_horizon')], { size: S });
    expect(text('.hero-word')).toBe('Night');
    expect(q('.context-line')).toBeNull();
  });

  it('is a missing pane without the sun', () => {
    expect(mount(tile).text('.tile__word')).toBe('Not found');
  });
});

describe('ClockTile', () => {
  it('has a month beside the time when wide, and no day bar without a sun', () => {
    const { q, all } = mount(<ClockTile />, [], { size: L });
    expect(q('.day-bar')).toBeNull();
    expect(all('.week-grid__day')).toHaveLength(31);
    expect(all('.week-grid__day.is-today')).toEqual(['24']);
  });
});

describe('CameraTile', () => {
  const camera = (state: string, attributes: Record<string, unknown> = {}) =>
    entity('camera.porch', state, { friendly_name: 'Porch', ...attributes });
  const tile = <CameraTile entityId="camera.porch" />;

  it('marks recording with a word and never with a status', () => {
    const { q, text } = mount(tile, [camera('recording', { entity_picture: '/p.jpg' })]);
    expect(text('.tile__word')).toBe('Recording');
    calm(q);
  });

  it('has no picture when the address of it is no text', () => {
    const { text } = mount(tile, [camera('idle', { entity_picture: { url: '/p.jpg' } })]);
    expect(text('.tile')).toContain('No picture');
  });

  it('says nothing about a camera at rest', () => {
    expect(mount(tile, [camera('idle', { entity_picture: '/p.jpg' })]).q('.tile__word')).toBeNull();
  });

  it('prints the time of the picture once there is one, and drops it when it fails', () => {
    const { q, text } = mount(tile, [camera('idle', { entity_picture: '/p.jpg' })]);
    expect(q('.tile__meta')).toBeNull();
    fireEvent.load(q('img')!);
    expect(text('.tile__meta')).toBe('20:47');
    fireEvent.error(q('img')!);
    expect(q('.tile__meta')).toBeNull();
    expect(text('.camera__empty')).toBe('No picture');
  });

  it('asks for a new picture every few seconds, but not for a drawn one', () => {
    const src = (picture: string) => {
      const { q } = mount(tile, [camera('idle', { entity_picture: picture })]);
      act(() => vi.advanceTimersByTime(10_000));
      return q('img')!.getAttribute('src');
    };
    expect(src('/p.jpg?token=1')).toBe('/p.jpg?token=1&r=1');
    cleanup();
    expect(src('data:image/svg+xml,x')).toBe('data:image/svg+xml,x');
  });

  it('keeps the word of a template for an empty frame, once', () => {
    const { text, all } = mount(<CameraTile entityId="camera.porch" placeholderLabel="PORCH" />, [
      camera('idle'),
    ]);
    // The header says Porch already.
    expect(text('.camera__empty')).toBe('No picture');
    expect(all('.tile__tag')).toEqual(['Demo']);
  });
});

describe('CalendarTile', () => {
  const events = [1, 2, 2, 3].map((d, i) => ({
    summary: `Event ${i + 1}`,
    start: `2026-12-${24 + d}T0${6 + i}:00:00`,
    end: `2026-12-${24 + d}T10:00:00`,
  }));
  const calendar = (attributes: Record<string, unknown>, state = 'on') =>
    entity('calendar.home', state, attributes);

  it('knows when an event is on that was written on the clock of another zone', () => {
    // Nine to eleven in Berlin is three to five in the morning here.
    const vet = calendar(
      { message: 'Vet', start_time: '2026-12-25 09:00:00', end_time: '2026-12-25 11:00:00' },
      'off',
    );
    const line = (hour: number, minute: number, locale: object = {}) => {
      vi.setSystemTime(new Date(2026, 11, 25, hour, minute));
      const { text, store } = mount(<CalendarTile entityId="calendar.home" />, [vet]);
      act(() =>
        store.setEnv({
          locale: { language: 'en', time_format: '24', house_zone: 'Europe/Berlin', ...locale },
        }),
      );
      const seen = text('.context-line') || text('.missing-state__line');
      cleanup();
      return seen;
    };
    expect(line(2, 0)).toBe('Today 03:00');
    expect(line(4, 0)).toBe('Now, until 05:00');
    expect(line(4, 0, { time_zone: 'server' })).toBe('Now, until 11:00');
    expect(line(5, 30)).toBe('No upcoming events');
  });

  it('reads on past an entry that is none', () => {
    const { text } = mount(<CalendarTile entityId="calendar.home" />, [
      calendar({ all_events: [null, 'x', events[0]] }),
    ]);
    expect(text('.tile')).toContain('Event 1');
  });

  it('leads with the next event and prints each day once', () => {
    const { text, all } = mount(<CalendarTile entityId="calendar.home" />, [
      calendar({ all_events: events }),
    ]);
    expect(text('.headline')).toBe('Event 1');
    expect(text('.context-line')).toBe('Tomorrow 06:00');
    expect(all('.agenda__day')).toEqual(['Sat', 'Sat', 'Sun']);
    expect(all('.agenda__row.is-first')).toHaveLength(2);
  });

  it('has its facts in the column of the hero, and in a strip in its line', () => {
    const at = (size: Size) => {
      const { text, q } = mount(
        <CalendarTile entityId="calendar.home" />,
        [calendar({ all_events: events.map((e) => ({ ...e, location: 'Main Street' })) })],
        { size },
      );
      const found = [text('.context-line'), q('.stats') != null];
      cleanup();
      return found;
    };
    expect(at(L)).toEqual(['Tomorrow 06:00', true]);
    expect(at([1152, 104])).toEqual(['Tomorrow 06:00, Main Street', false]);
  });

  it('honors max', () => {
    const { all } = mount(<CalendarTile entityId="calendar.home" max={2} />, [
      calendar({ all_events: events }),
    ]);
    expect(all('.agenda__what')).toEqual(['Event 2']);
  });

  it('is quiet when nothing is planned, and says so when it is offline', () => {
    const empty = mount(<CalendarTile entityId="calendar.home" />, [calendar({}, 'off')]);
    expect(empty.text('.missing-state__line')).toBe('No upcoming events');
    expect(empty.q('.tile__word')).toBeNull();
    cleanup();
    const off = mount(<CalendarTile entityId="calendar.home" />, [calendar({}, 'unavailable')]);
    expect(off.text('.tile__word')).toBe('Offline');
  });

  it('tells all it knows about a single event', () => {
    const one = { message: 'Dentist', start_time: '2026-12-25 15:00:00', end_time: '2026-12-25 16:00:00' };
    const { all, text } = mount(<CalendarTile entityId="calendar.home" />, [
      calendar({ ...one, location: 'Main Street' }),
    ]);
    expect(text('.context-line')).toBe('Tomorrow 15:00');
    expect(all('.tag-row')).toEqual(['Starts in18h 13min', 'Lasts1h', 'WhereMain Street']);
    // Six rows high there is no room for the three, and the place is not lost with them.
    for (const w of [336, 680]) {
      cleanup();
      const low = mount(
        <CalendarTile entityId="calendar.home" />,
        [calendar({ ...one, location: 'Main Street' })],
        { size: [w, 160] },
      );
      expect(low.text('.context-line')).toBe('Tomorrow 15:00, Main Street');
      expect(low.all('.tag-row')).toEqual([]);
    }
  });
});

describe('CountdownTile', () => {
  it('is never an alarm, not even when it is over', () => {
    const { q, text } = mount(<CountdownTile targetIso="2026-12-20" label="Party" />);
    expect(text('.hero')).toBe('4days ago');
    expect(text('.context-line')).toBe('Sun, Dec 20');
    calm(q);
  });

  it('ticks in the last hour and only then', () => {
    const { text } = mount(<CountdownTile targetIso="2026-12-24T21:17:00" label="Guests" />);
    expect(text('.hero__num')).toBe('30:00');
    act(() => vi.advanceTimersByTime(2000));
    expect(text('.hero__num')).toBe('29:58');
    cleanup();
    expect(mount(<CountdownTile targetIso="2026-12-25" label="Christmas" />).text('.hero-word')).toBe(
      'Tomorrow',
    );
  });

  it('counts to an entity that is a date itself', () => {
    const wake = entity('sensor.phone_alarm', '2026-12-25T11:00:00+00:00', { device_class: 'timestamp' });
    expect(mount(<CountdownTile entityId="sensor.phone_alarm" />, [wake]).text('.hero-word')).toBe(
      'Tomorrow',
    );
    cleanup();
    const trip = entity('input_datetime.trip', '2027-01-03 08:00:00', { has_date: true });
    expect(mount(<CountdownTile entityId="input_datetime.trip" />, [trip]).text('.hero')).toBe('10days');
  });

  it('asks for a date when it has none, and names a gone entity', () => {
    expect(mount(<CountdownTile label="Trip" />).text('.missing-state__line')).toBe('No date set');
    cleanup();
    expect(mount(<CountdownTile entityId="sensor.trip" />).text('.tile__word')).toBe('Not found');
    cleanup();
    expect(mount(<CountdownTile targetIso="soon" />).text('.missing-state__line')).toBe('soon is not a date');
  });
});

describe('TrashScheduleTile', () => {
  const pickup = (attributes: Record<string, unknown>, state = '2') =>
    entity('sensor.trash', state, { friendly_name: 'Trash', next_type: 'yard_waste', ...attributes });
  const tile = <TrashScheduleTile entityId="sensor.trash" />;

  it('says the days, the bin and the date', () => {
    const { text, q } = mount(tile, [pickup({ next_date: '2026-12-26' })]);
    expect(text('.hero')).toBe('2days');
    expect(text('.hero-note__text')).toBe('Yard waste');
    expect(text('.context-line')).toBe('Sat, Dec 26');
    expect(q('.status-glyph--advisory')).toBeNull();
  });

  it('reads a sensor that is the date', () => {
    const at = (state: string, device_class: string) => {
      const { text, q } = mount(tile, [entity('sensor.trash', state, { device_class })]);
      const seen = [text('.hero'), text('.context-line'), q('.week-grid') != null];
      cleanup();
      return seen;
    };
    expect(at('2026-12-27', 'date')).toEqual(['3days', 'Sun, Dec 27', true]);
    // Midnight in Detroit, as Home Assistant writes it.
    expect(at('2026-12-27T05:00:00+00:00', 'timestamp')).toEqual(['3days', 'Sun, Dec 27', true]);
  });

  it('counts from the date, not from a count that is a day old', () => {
    const { text, q } = mount(tile, [pickup({ next_date: '2026-12-25', days_until: 2 })]);
    expect(text('.hero-word')).toBe('Tomorrow');
    expect(q('.status-glyph--advisory')).not.toBeNull();
    calm(q);
  });

  it('works from the count alone, with no calendar and no date', () => {
    const { text, q } = mount(tile, [pickup({}, '0')], { size: T });
    expect(text('.hero-word')).toBe('Today');
    // Beside the big word there is no room to name the bin, so the line does.
    expect(q('.hero-note__text')).toBeNull();
    expect(text('.context-line')).toBe('Yard waste');
    expect(q('.week-grid')).toBeNull();
  });
});

describe('MailboxTile', () => {
  const box = (attributes: Record<string, unknown>, state = '3') =>
    entity('sensor.mailbox', state, { friendly_name: 'Mailbox', ...attributes });
  const tile = <MailboxTile entityId="sensor.mailbox" />;
  const came = new Date(NOW - 7 * HOUR_MS).toISOString();

  it('counts with nouns', () => {
    const { text } = mount(tile, [box({ packages: 2, mail: 1, last_delivery: came })], { size: S });
    expect(text('.hero-parts')).toBe('Packages 2packagesLetters 1letter');
    expect(text('.context-line')).toBe('Delivered 13:47');
    cleanup();
    expect(mount(tile, [box({ packages: 1, mail: 0 })]).text('.hero')).toBe('1package');
  });

  it('takes the state of a counter for the count, and a word for a word', () => {
    const count = mount(tile, [box({ unit_of_measurement: 'pieces' })]);
    expect(count.text('.hero')).toBe('3pieces');
    expect(count.text('.context-line')).toBe('Since 19:47');
    cleanup();
    expect(mount(tile, [box({}, '1')]).text('.hero')).toBe('1item');
    cleanup();
    expect(mount(tile, [box({}, '0')]).text('.hero-word')).toBe('Empty');
    cleanup();
    const flap = entity('binary_sensor.flap', 'on', { device_class: 'opening' });
    expect(mount(<MailboxTile entityId="binary_sensor.flap" />, [flap]).text('.hero-word')).toBe('Open');
  });

  it('is quiet when empty and says when something last came', () => {
    const old = new Date(NOW - 2 * DAY_MS - 7 * HOUR_MS).toISOString();
    const { text, q } = mount(tile, [box({ packages: 0, mail: 0, last_delivery: old }, '0')]);
    expect(text('.hero-word')).toBe('Empty');
    expect(text('.context-line')).toBe('Last delivery Tue 13:47');
    expect(q('.tile__word')).toBeNull();
  });

  it('lists the earlier deliveries of the week, and nothing without a history', () => {
    const history = {
      'sensor.mailbox': [
        { t: NOW - 3 * DAY_MS, s: '0' },
        { t: NOW - 2 * DAY_MS, s: '2' },
        { t: NOW - 2 * DAY_MS + HOUR_MS, s: '0' },
        { t: NOW - 7 * HOUR_MS, s: '3' },
      ],
    };
    const full = box({ packages: 2, mail: 1, last_delivery: came });
    const { all } = mount(tile, [full], { history });
    // Today's is the line under the hero.
    expect(all('.agenda__row')).toEqual(['Tue20:472 items']);
    cleanup();
    expect(mount(tile, [full]).q('.agenda')).toBeNull();
  });
});

describe('WeeklyDigestTile', () => {
  const flush = async () => {
    for (let i = 0; i < 5; i += 1) await act(async () => Promise.resolve());
  };

  it('shows its sample, tagged, and opens the rest', () => {
    const { text, q, all } = mount(<WeeklyDigestTile demo />);
    expect(text('.tile__tag')).toBe('Sample');
    expect(all('.digest__heading')).toContain('Weather');
    expect(q('.tile')?.getAttribute('role')).toBe('button');
  });

  it('loads from a relative address and takes its title and date', async () => {
    const body = JSON.stringify({ title: 'Week 52', date: 'Dec 20', text: 'Hens:\n41 eggs' });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, text: async () => body })),
    );
    const { text } = mount(<WeeklyDigestTile url="/local/digest.json" />);
    expect(text('.missing-state__line')).toBe('Loading the digest');
    await flush();
    expect(text('.tile__label')).toBe('Week 52');
    expect(text('.tile__meta')).toBe('Dec 20');
    expect(text('.digest__line')).toBe('41 eggs');
  });

  it('says it did not load without raising an alarm, and keeps an older one', async () => {
    const answers = [
      { ok: true, text: async () => 'Old news' },
      { ok: false, status: 502 },
    ];
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => answers.shift() ?? { ok: false, status: 502 }),
    );
    const { text, q } = mount(<WeeklyDigestTile url="/digest" refreshMinutes={1} />);
    await flush();
    await act(async () => vi.advanceTimersByTime(60_000));
    await flush();
    expect(text('.digest__line')).toBe('Old news');
    expect(q('.status-glyph--offline')).not.toBeNull();
    cleanup();
    const gone = mount(<WeeklyDigestTile url="/digest" />);
    await flush();
    expect(gone.text('.missing-state')).toContain('HTTP 502');
    calm(gone.q);
  });
});

describe('WeatherRadarTile', () => {
  it('frames the map, and asks for one in words when there is none', () => {
    const { q, text } = mount(<WeatherRadarTile iframeUrl="https://example.com/map" label="Radar" />);
    expect(q('iframe')?.getAttribute('title')).toBe('Radar');
    expect(text('.tile__word')).toBe('');
    cleanup();
    const empty = mount(<WeatherRadarTile iframeUrl=" " />);
    expect(empty.q('iframe')).toBeNull();
    expect(empty.text('.missing-state__line')).toBe('No radar map yet');
    expect(empty.text('.tile')).not.toContain('iframeUrl');
  });
});
