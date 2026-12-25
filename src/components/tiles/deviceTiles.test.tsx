import { act, cleanup, fireEvent, render, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetDecimalsCache } from '../../format/value';
import { HassProvider, HassStore } from '../../hass';
import { DAY_MS, HOUR_MS, MINUTE_MS, type RawPoint } from '../../hass/historySeries';
import { Pane } from '../../layout/PaneContext';
import type { HassEntity } from '../../types';
import { SETTLE_MS } from '../pane/setpoint';
import { AirPurifierTile } from './AirPurifierTile';
import { BlindsTile } from './BlindsTile';
import { ClimateThermostatTile } from './ClimateThermostatTile';
import { ColorPickerTile } from './ColorPickerTile';
import { CurtainTile } from './CurtainTile';
import { LightFanTile } from './LightFanTile';
import { MediaPlayerTile } from './MediaPlayerTile';
import { SceneButtonTile } from './SceneButtonTile';
import { SetpointTile } from './SetpointTile';
import { TimerTile } from './TimerTile';
import { VacuumTile } from './VacuumTile';
import { VehicleTile } from './VehicleTile';

// The panes of things you operate, against a real store: what they send, what they
// say, and what they leave out when they do not know. How they look is in
// tests/panes.spec.ts, what they read is in devices.test.ts.
const NOW = new Date(2026, 11, 24, 20, 47).getTime();

function entity(id: string, state: string, attributes: Record<string, unknown> = {}, ageMs = 0): HassEntity {
  const stamp = new Date(NOW - ageMs).toISOString();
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
const PHONE: Size = [175, 104];
const EVERY: Size[] = [S, M, T, L, [680, 104], [680, 328], PHONE, [175, 216], [175, 328]];

interface Options {
  history?: Record<string, RawPoint[]>;
  size?: Size;
}

function mount(ui: ReactElement, entities: HassEntity[], { history = {}, size = M }: Options = {}) {
  const store = new HassStore(Object.fromEntries(entities.map((e) => [e.entity_id, e])));
  store.setEnv({ locale: { language: 'en', time_format: '24', number_format: 'comma_decimal' } });
  store.setHistoryProvider((id) => history[id] ?? []);
  const calls: Array<[string, unknown, unknown]> = [];
  store.setServiceHandler(
    (domain, service, data, target) => void calls.push([`${domain}.${service}`, data, target?.entity_id]),
  );
  const { container } = render(
    <HassProvider store={store}>
      <Pane initial={{ w: size[0], h: size[1] }}>{ui}</Pane>
    </HassProvider>,
  );
  const q = <E extends Element = HTMLElement>(selector: string) => container.querySelector<E>(selector);
  const text = (selector: string) => (q(selector)?.textContent ?? '').replace(/\s+/g, ' ');
  const all = (selector: string) =>
    [...container.querySelectorAll(selector)].map((n) => (n.textContent ?? '').replace(/\s+/g, ' '));
  const set = (id: string, change: Partial<HassEntity>) => act(() => store.setEntity(id, change));
  const view = within(container);
  const press = (name: string | RegExp) => fireEvent.click(view.getByRole('button', { name }));
  return { q, text, all, container, store, calls, set, view, press };
}

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const modal = () => within(document.querySelector<HTMLElement>('.confirm-modal')!);
const details = () => within(document.querySelector<HTMLElement>('.tile-modal')!);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  resetDecimalsCache();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('SetpointTile and ClimateThermostatTile', () => {
  const heat = (attributes: Record<string, unknown> = {}) =>
    entity('climate.hall', 'heat', {
      friendly_name: 'Hall',
      current_temperature: 68,
      temperature: 70,
      hvac_action: 'heating',
      hvac_modes: ['off', 'heat', 'cool'],
      fan_modes: ['auto', 'on'],
      fan_mode: 'auto',
      preset_modes: ['eco', 'home'],
      preset_mode: 'home',
      current_humidity: 42,
      ...attributes,
    });

  it('shows the room as the hero and the setpoint between its buttons', () => {
    const { text } = mount(<SetpointTile entityId="climate.hall" />, [heat()]);
    expect(text('.hero')).toBe('68°');
    expect(text('.stepper__value')).toBe('70°');
    expect(text('.context-line')).toBe('Heating, 2° to go');
    expect(text('.tile__meta')).toBe('Humidity 42%');
  });

  it('sends one command for a run of presses, and shows it as asked for', async () => {
    const { calls, press, text, q, set } = mount(<SetpointTile entityId="climate.hall" />, [heat()]);
    press('Raise Hall target');
    press('Raise Hall target');
    expect(text('.stepper__value')).toBe('72°');
    expect(q('.stepper__value.is-asked')).not.toBeNull();
    // The room has not changed, so the hero has not either.
    expect(text('.hero')).toBe('68°');
    expect(calls).toEqual([]);
    await wait(SETTLE_MS);
    expect(calls).toEqual([['climate.set_temperature', { temperature: 72 }, 'climate.hall']]);
    set('climate.hall', { attributes: heat({ temperature: 72 }).attributes });
    expect(q('.stepper__value.is-asked')).toBeNull();
  });

  it('changes the mode, and says so on the option until the device reports', () => {
    const { calls, view, q } = mount(<SetpointTile entityId="climate.hall" />, [heat()], { size: L });
    // One button in a pane that nobody measures: its list is in the modal root.
    const mode = view.getByRole('radio', { name: 'Cool' });
    fireEvent.click(mode);
    expect(calls).toEqual([['climate.set_hvac_mode', { hvac_mode: 'cool' }, 'climate.hall']]);
    expect(q('.segmented__option.is-requested')?.textContent).toBe('Cool');
    expect(q('.segmented__option.is-selected')?.textContent).toBe('Heat');
  });

  it('keeps the switches of a saved pane: what it is told to hide is not there', () => {
    const { q, view } = mount(
      <ClimateThermostatTile
        entityId="climate.hall"
        showModeButtons={false}
        showFanButtons={false}
        showPresetButtons={false}
        showHumidity={false}
        showAction={false}
      />,
      [heat()],
      { size: L },
    );
    expect(q('.segmented')).toBeNull();
    expect(q('.tile__meta')).toBeNull();
    expect(q('.climate-glyph')).toBeNull();
    expect(q('.context-line')?.textContent).toBe('Heat');
    // The details have them all the same.
    fireEvent.click(view.getByRole('button', { name: 'Hall, details' }));
    expect(document.querySelectorAll('.tile-modal .segmented')).toHaveLength(3);
  });

  it('has two steppers between two setpoints, and does not let them cross', async () => {
    const range = heat({ temperature: null, target_temp_low: 69, target_temp_high: 70, hvac_action: 'idle' });
    const { calls, press, view, all } = mount(<SetpointTile entityId="climate.hall" />, [
      { ...range, state: 'heat_cool' },
    ]);
    expect(all('.stepper__value')).toEqual(['69°', '70°']);
    expect(view.getByRole('button', { name: 'Raise Hall heat to' }).hasAttribute('disabled')).toBe(true);
    press('Raise Hall cool to');
    await wait(SETTLE_MS);
    expect(calls).toEqual([
      ['climate.set_temperature', { target_temp_low: 69, target_temp_high: 71 }, 'climate.hall'],
    ]);
  });

  it('draws the day with a room sensor and the thermostat without one', () => {
    const room = entity('sensor.hall', '68', { unit_of_measurement: '°F', device_class: 'temperature' });
    const points = Array.from({ length: 97 }, (_, i) => ({
      t: NOW - DAY_MS + (i * DAY_MS) / 96,
      s: String(66 + (i % 5)),
    }));
    const tile = <ClimateThermostatTile entityId="climate.hall" temperatureHistoryEntityId="sensor.hall" />;
    const known = mount(tile, [heat(), room], { size: L, history: { 'sensor.hall': points } });
    expect(known.q('.trend__setpoint')).not.toBeNull();
    expect(known.q('.climate-dial')).toBeNull();
    cleanup();
    const thin = mount(tile, [heat(), room], { size: L });
    expect(thin.q('.trend')).toBeNull();
    expect(thin.text('.climate-dial__num')).toBe('70°');
    // The dial has the number, so nothing else prints it.
    expect(thin.q('.stepper__value')).toBeNull();
  });

  it('keeps the setpoint that was asked for when the fan is changed after it', async () => {
    const { press, view, q, text, calls } = mount(<ClimateThermostatTile entityId="climate.hall" />, [
      heat(),
    ]);
    press('Raise Hall target');
    press('Raise Hall target');
    await wait(SETTLE_MS);
    fireEvent.click(view.getByRole('radio', { name: 'On' }));
    expect(text('.stepper__value')).toBe('72\u00b0');
    expect(q('.stepper__value.is-asked')).not.toBeNull();
    // And the next press counts on from there, not from the 70 it reports.
    press('Raise Hall target');
    await wait(SETTLE_MS);
    expect(calls.map(([, data]) => data)).toEqual([
      { temperature: 72 },
      { fan_mode: 'on' },
      { temperature: 73 },
    ]);
  });

  it('changes one end of a range without taking back the other', async () => {
    const range = { target_temp_low: 66, target_temp_high: 76, temperature: null };
    const hall = { ...heat(range), state: 'heat_cool' };
    const { press, calls } = mount(<ClimateThermostatTile entityId="climate.hall" />, [hall], { size: T });
    press('Raise Hall heat to');
    await wait(SETTLE_MS);
    // The thermostat has not reported the 67 yet.
    press('Lower Hall cool to');
    await wait(SETTLE_MS);
    expect(calls.map(([, data]) => data)).toEqual([
      { target_temp_low: 67, target_temp_high: 76 },
      { target_temp_low: 67, target_temp_high: 75 },
    ]);
  });

  it('has a word for its hero, not a zero, when it reports no temperature', () => {
    // What Home Assistant sends for an air conditioner that is off.
    const none = { current_temperature: null, temperature: null, hvac_action: null };
    for (const size of EVERY) {
      const { text, q } = mount(
        <ClimateThermostatTile entityId="climate.hall" />,
        [{ ...heat(none), state: 'off' }],
        { size },
      );
      expect(text('.hero-word')).toBe('Off');
      expect(q('.hero')).toBeNull();
      expect(text('.tile__body')).not.toMatch(/\b0/);
      cleanup();
    }
    const range = { ...heat({ ...none, target_temp_low: 20, target_temp_high: 24.5 }), state: 'heat_cool' };
    const small = mount(<ClimateThermostatTile entityId="climate.hall" />, [range], { size: S });
    expect(small.text('.hero-word')).toBe('Heat/Cool');
    // Both numbers on one button, which opens the steppers.
    expect(small.text('.btn')).toBe('Heat 20.0, cool 24.5');
    fireEvent.click(small.q('.btn')!);
    expect(details().getAllByRole('group', { name: /(heat|cool) to/ })).toHaveLength(2);
  });

  it('is not a healthy thermostat while it is offline', () => {
    const { q, text } = mount(<SetpointTile entityId="climate.hall" />, [
      { ...heat(), state: 'unavailable' },
    ]);
    expect(q('.stepper, .hero')).toBeNull();
    expect(text('.missing-state__line')).toContain('Offline');
  });
});

describe('BlindsTile and CurtainTile', () => {
  const blinds = (state: string, attributes: Record<string, unknown> = {}) =>
    entity('cover.den', state, { friendly_name: 'Den', supported_features: 15, ...attributes }, HOUR_MS);
  const openness = (q: (s: string) => HTMLElement | null) => q('.window')?.style.getPropertyValue('--open');

  it('draws the reported position and names it', () => {
    const { q, text } = mount(<BlindsTile entityId="cover.den" />, [
      blinds('open', { current_position: 60 }),
    ]);
    expect(openness(q)).toBe('0.6');
    expect(text('.hero')).toBe('60%');
    expect(text('.context-line')).toBe('Open since 19:47');
  });

  it('says it in a word at both ends', () => {
    const shut = mount(<CurtainTile entityId="cover.den" />, [blinds('closed', { current_position: 0 })]);
    expect(shut.text('.hero-word')).toBe('Closed');
    expect(shut.view.getByRole('button', { name: 'Close Den' }).hasAttribute('disabled')).toBe(true);
    expect(shut.view.getByRole('button', { name: 'Open Den' }).hasAttribute('disabled')).toBe(false);
  });

  it('marks where it was asked to go and leaves the blind where it is', () => {
    const { calls, view, q, text } = mount(<BlindsTile entityId="cover.den" />, [
      blinds('open', { current_position: 60 }),
    ]);
    const cap = view.getByRole('slider', { name: 'Den position' });
    fireEvent.keyDown(cap, { key: 'End' });
    fireEvent.keyUp(cap, { key: 'End' });
    expect(calls).toEqual([['cover.set_cover_position', { position: 100 }, 'cover.den']]);
    expect(openness(q)).toBe('0.6');
    expect(q('.window__asked')).not.toBeNull();
    expect(text('.hero.is-requested')).toBe('100%');
  });

  it('greys out only the way it cannot go, and never Stop', () => {
    const greyed = (state: string, attributes: Record<string, unknown>) => {
      const { view } = mount(<BlindsTile entityId="cover.den" />, [blinds(state, attributes)]);
      const names = ['Open Den', 'Stop Den', 'Close Den'];
      const off = names.filter((name) => view.getByRole('button', { name }).hasAttribute('disabled'));
      cleanup();
      return off;
    };
    expect(greyed('open', { current_position: 100 })).toEqual(['Open Den']);
    // Most radio shades: no position, and not a word while they move.
    const radio = { supported_features: 11, current_position: null };
    expect(greyed('open', radio)).toEqual([]);
    expect(greyed('closed', radio)).toEqual(['Close Den']);
    expect(greyed('closed', { ...radio, assumed_state: true })).toEqual([]);
  });

  it('turns the slats where there is nothing to pull up', () => {
    const { calls, press } = mount(<BlindsTile entityId="cover.den" />, [
      blinds('open', { supported_features: 240, current_position: null, current_tilt_position: 40 }),
    ]);
    press('Close Den');
    expect(calls).toEqual([['cover.close_cover_tilt', undefined, 'cover.den']]);
  });

  it('can stop what is moving', () => {
    const moving = mount(<BlindsTile entityId="cover.den" />, [blinds('closing', { current_position: 40 })]);
    expect(moving.text('.context-line')).toBe('Closing');
    moving.press('Stop Den');
    expect(moving.calls).toEqual([['cover.stop_cover', undefined, 'cover.den']]);
  });

  it('has no slider for a cover that only opens and closes', () => {
    const { q, text } = mount(<BlindsTile entityId="cover.den" />, [
      blinds('closed', { supported_features: 3 }),
    ]);
    expect(q('.slider')).toBeNull();
    expect(text('.hero-word')).toBe('Closed');
  });
});

describe('ColorPickerTile', () => {
  const lamp = (state: string, attributes: Record<string, unknown> = {}) =>
    entity(
      'light.shelf',
      state,
      { friendly_name: 'Shelf', supported_color_modes: ['hs'], ...attributes },
      HOUR_MS,
    );

  it('leads with the brightness and names the color', () => {
    const { text, q } = mount(<ColorPickerTile entityId="light.shelf" />, [
      lamp('on', { brightness: 128, hs_color: [225, 90] }),
    ]);
    expect(text('.hero')).toBe('50%');
    expect(text('.context-line')).toBe('Blue, on since 19:47');
    expect(q('.lamp')?.style.backgroundColor).not.toBe('');
    expect(q('.swatch.is-current')?.getAttribute('aria-label')).toBe('Blue');
  });

  it('sends a color, and marks no swatch for a light that is off', () => {
    const { calls, press, q } = mount(<ColorPickerTile entityId="light.shelf" />, [lamp('off')]);
    expect(q('.swatch.is-current')).toBeNull();
    press('Red');
    expect(calls).toEqual([['light.turn_on', { hs_color: [0, 100] }, 'light.shelf']]);
    expect(q('.swatch.is-asked')?.getAttribute('aria-label')).toBe('Red');
  });

  it('keeps the strength of the color when only the hue is moved', () => {
    const { view, calls } = mount(<ColorPickerTile entityId="light.shelf" />, [
      lamp('on', { brightness: 255, hs_color: [120, 30] }),
    ]);
    fireEvent.click(view.getByRole('button', { name: 'Shelf, details' }));
    const cap = within(document.querySelector<HTMLElement>('.tile-modal')!).getByRole('slider', {
      name: 'Shelf color',
    });
    fireEvent.keyDown(cap, { key: 'ArrowRight' });
    fireEvent.keyUp(cap, { key: 'ArrowRight' });
    expect(calls).toHaveLength(1);
    expect((calls[0][1] as { hs_color: number[] }).hs_color[1]).toBe(30);
  });

  it('offers whites and no colors to a light that has only those', () => {
    const { q, view } = mount(<ColorPickerTile entityId="light.shelf" />, [
      lamp('on', {
        brightness: 200,
        supported_color_modes: ['color_temp'],
        color_mode: 'color_temp',
        color_temp_kelvin: 4000,
      }),
    ]);
    expect(q('.color-chart')).toBeNull();
    expect(view.getByRole('slider', { name: 'Shelf white' }).getAttribute('aria-valuetext')).toBe('4000 K');
  });
});

describe('LightFanTile', () => {
  const light = entity('light.fan', 'on', { brightness: 128 }, HOUR_MS);
  const fan = entity('fan.fan', 'on', { percentage: 50, percentage_step: 25 }, HOUR_MS);
  const tile = <LightFanTile label="Den" lightEntityId="light.fan" fanEntityId="fan.fan" />;

  it('switches each of the two with its own lamp', () => {
    const { calls, press, all } = mount(tile, [light, fan]);
    expect(all('.hero')).toEqual(['50%', '50%']);
    press('Den light');
    press('Den fan');
    expect(calls.map(([call, , id]) => [call, id])).toEqual([
      ['light.turn_off', 'light.fan'],
      ['fan.turn_off', 'fan.fan'],
    ]);
  });

  it('says a request in its own half', () => {
    const { press, all } = mount(tile, [light, fan]);
    press('Den fan');
    expect(all('.context-line')).toEqual(['Light since 19:47', 'Turning off']);
  });

  it('steps the fan by its own steps', () => {
    const { view, calls } = mount(tile, [light, fan]);
    const cap = view.getByRole('slider', { name: 'Den fan speed' });
    fireEvent.keyDown(cap, { key: 'ArrowRight' });
    fireEvent.keyUp(cap, { key: 'ArrowRight' });
    expect(calls).toEqual([['fan.set_percentage', { percentage: 75 }, 'fan.fan']]);
  });

  it('shows the preset and the direction it was asked for', () => {
    const six = entity('fan.fan', 'on', {
      supported_features: 1 + 4 + 8,
      percentage: null,
      percentage_step: 100 / 6,
      preset_modes: ['breeze', 'auto'],
      preset_mode: 'auto',
      direction: 'forward',
    });
    const { press, view, calls } = mount(tile, [light, six]);
    // A preset runs it: the slider is still there, and its first stop is speed one.
    const cap = view.getByRole('slider', { name: 'Den fan speed' });
    fireEvent.keyDown(cap, { key: 'ArrowRight' });
    fireEvent.keyUp(cap, { key: 'ArrowRight' });
    expect(calls).toEqual([['fan.set_percentage', { percentage: 16 }, 'fan.fan']]);
    press('Den, details');
    const pick = (name: string) => {
      fireEvent.click(details().getByRole('radio', { name }));
      return details().getByRole('radio', { name }).className;
    };
    expect(pick('Reverse')).toContain('is-requested');
    expect(pick('Breeze')).toContain('is-requested');
    expect(details().getByRole('radio', { name: 'Reverse' }).className).toContain('is-requested');
  });

  it('works on with one of them missing, and says which', () => {
    const { all, press, calls, q } = mount(tile, [light]);
    expect(all('.context-line')).toEqual(['Light since 19:47', 'Fan not found']);
    expect(q('.lamp--unavailable')).not.toBeNull();
    press('Den light');
    expect(calls).toHaveLength(1);
    cleanup();
    expect(mount(tile, []).q('.missing-state')).not.toBeNull();
  });
});

describe('VacuumTile', () => {
  const robot = (state: string, attributes: Record<string, unknown> = {}) =>
    entity('vacuum.rob', state, { friendly_name: 'Rob', battery_level: 87, ...attributes }, HOUR_MS);

  it('says what it is doing, and offers what can be done about it', () => {
    const { text, calls, press, all } = mount(<VacuumTile entityId="vacuum.rob" />, [robot('cleaning')]);
    expect(text('.hero-word')).toBe('Cleaning');
    expect(all('.btn')).toEqual(['Pause', 'Dock']);
    press('Dock, Rob');
    expect(calls).toEqual([['vacuum.return_to_base', undefined, 'vacuum.rob']]);
    expect(text('.context-line')).toBe('Going home');
  });

  it('warns when it is stuck, with the reason when it gives one', () => {
    const { q, text } = mount(<VacuumTile entityId="vacuum.rob" />, [
      robot('error', { error: 'Brush is stuck' }),
    ]);
    expect(q('.tile--warn')).not.toBeNull();
    expect(text('.context-line')).toBe('Brush is stuck');
    cleanup();
    expect(mount(<VacuumTile entityId="vacuum.rob" />, [robot('returning')]).q('.tile--warn')).toBeNull();
  });

  it('finds the battery sensor of the robot by itself', () => {
    const cell = entity('sensor.rob_cell', '12', { device_class: 'battery', unit_of_measurement: '%' });
    const other = entity('sensor.phone', '80', { device_class: 'battery', unit_of_measurement: '%' });
    const bare = robot('docked', { battery_level: undefined });
    const { text, q, store } = mount(<VacuumTile entityId="vacuum.rob" />, [bare, cell, other]);
    expect(q('.robot__charge')).toBeNull();
    act(() =>
      store.setEnv({
        entities: {
          'sensor.phone': { entity_id: 'sensor.phone', device_id: 'phone' },
          'vacuum.rob': { entity_id: 'vacuum.rob', device_id: 'rob' },
          'sensor.rob_cell': { entity_id: 'sensor.rob_cell', device_id: 'rob' },
        },
      }),
    );
    expect(text('.stats')).toContain('Battery12%');
    expect(q('.robot__charge')).not.toBeNull();
    cleanup();
    // Or it is told which.
    const told = <VacuumTile entityId="vacuum.rob" batteryEntityId="sensor.phone" />;
    expect(mount(told, [bare, cell, other]).text('.stats')).toContain('Battery80%');
  });

  it('leaves the battery out when it does not know it', () => {
    for (const size of EVERY) {
      const { container } = mount(
        <VacuumTile entityId="vacuum.rob" />,
        [robot('docked', { battery_level: null })],
        {
          size,
        },
      );
      expect(container.textContent).not.toMatch(/Battery|--/);
      expect(container.querySelector('.robot__charge')).toBeNull();
      cleanup();
    }
  });
});

describe('MediaPlayerTile', () => {
  const player = (state: string, attributes: Record<string, unknown> = {}) =>
    entity(
      'media_player.den',
      state,
      { friendly_name: 'Den', supported_features: 18879, ...attributes },
      HOUR_MS,
    );
  const song = {
    media_title: 'Time',
    media_artist: 'Pink Floyd',
    media_duration: 412,
    media_position: 100,
    media_position_updated_at: new Date(NOW).toISOString(),
  };

  it('counts by itself while it plays', async () => {
    const { text } = mount(<MediaPlayerTile entityId="media_player.den" />, [player('playing', song)]);
    expect(text('.media-title')).toBe('Time');
    expect(text('.media-progress')).toBe('1:406:52');
    await wait(5000);
    expect(text('.media-progress')).toBe('1:456:52');
  });

  it('says that nothing is on, not what was on last, and offers to start', () => {
    const { q, text, calls, press } = mount(<MediaPlayerTile entityId="media_player.den" />, [
      player('off', song),
    ]);
    expect(q('.media-title, .media-progress')).toBeNull();
    expect(text('.hero-word')).toBe('Off');
    press('Turn on Den');
    expect(calls).toEqual([['media_player.turn_on', undefined, 'media_player.den']]);
  });

  it('pauses with the lamp of a short pane', () => {
    const { calls, press } = mount(
      <MediaPlayerTile entityId="media_player.den" />,
      [player('playing', song)],
      {
        size: S,
      },
    );
    press('Pause Den');
    expect(calls).toEqual([['media_player.media_pause', undefined, 'media_player.den']]);
  });

  it('shows the cover, and the record when it does not load', () => {
    const { q } = mount(<MediaPlayerTile entityId="media_player.den" />, [
      player('playing', { ...song, entity_picture: '/api/cover.jpg' }),
    ]);
    const cover = q<HTMLImageElement>('img.media-art')!;
    expect(cover.getAttribute('src')).toBe('/api/cover.jpg');
    fireEvent.error(cover);
    expect(q('img.media-art')).toBeNull();
    expect(q('.record')).not.toBeNull();
  });

  it('shows the source and the place in the song it was asked for', () => {
    const tv = player('playing', { ...song, source: 'TV', source_list: ['TV', 'Radio'] });
    const { press } = mount(<MediaPlayerTile entityId="media_player.den" />, [tv]);
    press('Den, details');
    fireEvent.click(details().getByRole('radio', { name: 'Radio' }));
    expect(details().getByRole('radio', { name: 'Radio' }).className).toContain('is-requested');
    const place = details().getByRole('slider', { name: 'Position' });
    fireEvent.keyDown(place, { key: 'End' });
    fireEvent.keyUp(place, { key: 'End' });
    expect(place.getAttribute('aria-valuetext')).toBe('6:52');
    expect(document.querySelector('.tile-modal .media-progress .is-asked')?.textContent).toBe('6:52');
    // The source is still out as well.
    expect(details().getByRole('radio', { name: 'Radio' }).className).toContain('is-requested');
  });

  it('is a power button for something that cannot play', () => {
    // Volume, sources, on and off: a receiver.
    const receiver = entity('media_player.amp', 'on', {
      friendly_name: 'Amp',
      supported_features: 4 + 2048 + 128 + 256,
      volume_level: 0.4,
    });
    const small = mount(<MediaPlayerTile entityId="media_player.amp" />, [receiver], { size: S });
    expect(small.q('.lamp--on')).not.toBeNull();
    small.press('Amp');
    expect(small.calls).toEqual([['media_player.turn_off', undefined, 'media_player.amp']]);
    cleanup();
    const { view } = mount(<MediaPlayerTile entityId="media_player.amp" />, [receiver], { size: M });
    expect(view.queryByRole('button', { name: /^Play/ })).toBeNull();
  });

  it('has no line to drag for a station without a length', () => {
    const { q } = mount(<MediaPlayerTile entityId="media_player.den" />, [
      player('playing', { media_title: 'Radio Five' }),
    ]);
    expect(q('.media-progress')).toBeNull();
  });
});

describe('AirPurifierTile', () => {
  const fan = entity('fan.air', 'on', {
    percentage: 50,
    percentage_step: 25,
    preset_modes: ['auto', 'sleep'],
    preset_mode: 'auto',
  });
  const pm = (value: string) => entity('sensor.pm', value, { unit_of_measurement: 'µg/m³' });
  const tile = (
    <AirPurifierTile fanEntityId="fan.air" pm25EntityId="sensor.pm" filterLifeEntityId="sensor.filter" />
  );

  it('leads with the air and its word, and says what the machine does', () => {
    const { text, q } = mount(tile, [fan, pm('12')], { size: S });
    expect(text('.hero')).toBe('12µg/m³');
    expect(text('.context-line')).toBe('Moderate, auto at 50%');
    // The air of a normal day is no warning, whether the machine runs or not.
    expect(q('.tile--warn')).toBeNull();
  });

  it('warns about bad air, not about the machine being on', () => {
    expect(mount(tile, [fan, pm('60')]).q('.tile--warn')).not.toBeNull();
    cleanup();
    expect(mount(tile, [{ ...fan, state: 'off' }, pm('5')]).q('.tile--warn')).toBeNull();
  });

  it('sets the speed, the preset and the power apart from each other', () => {
    const { calls, view, press } = mount(tile, [fan, pm('12')]);
    const cap = view.getByRole('slider', { name: 'Air purifier speed' });
    fireEvent.keyDown(cap, { key: 'Home' });
    fireEvent.keyUp(cap, { key: 'Home' });
    fireEvent.click(view.getByRole('radio', { name: 'Sleep' }));
    press('Air purifier');
    expect(calls.map(([call, data]) => [call, data])).toEqual([
      ['fan.turn_off', undefined],
      ['fan.set_preset_mode', { preset_mode: 'sleep' }],
      ['fan.turn_off', undefined],
    ]);
  });

  it('mentions a filter that is due without calling the pane abnormal', () => {
    const filter = entity('sensor.filter', '6', { unit_of_measurement: '%' });
    const { q, text } = mount(tile, [fan, pm('12'), filter]);
    expect(text('.tile__meta')).toBe('Filter 6%');
    expect(q('.status-glyph--advisory')).not.toBeNull();
    expect(q('.tile--warn')).toBeNull();
  });

  it('is still a fan when the air sensor is gone', () => {
    const { text, q } = mount(tile, [fan]);
    expect(text('.hero-word')).toBe('On');
    expect(q('.slider')).not.toBeNull();
  });
});

describe('VehicleTile', () => {
  const car = entity('sensor.car', 'parked', { friendly_name: 'Car', battery_level: 67, range_miles: 192 });
  const lock = (state: string) => entity('lock.car', state);
  const tile = (
    <VehicleTile
      entityId="sensor.car"
      lockEntityId="lock.car"
      climateEntityId="climate.car"
      startEntityId="button.car"
    />
  );

  it('leads with the charge and its range, and has the lock in words', () => {
    const { text, all } = mount(tile, [car, lock('locked')]);
    expect(text('.hero')).toBe('67%');
    expect(text('.context-line')).toBe('192 mi range');
    expect(all('.row__word')).toEqual(['Locked']);
    cleanup();
    expect(mount(tile, [car, lock('unlocked')], { size: S }).text('.context-line')).toBe('192 mi, unlocked');
  });

  it('locks at once and asks before it unlocks', async () => {
    const open = mount(tile, [car, lock('unlocked')]);
    open.press('Lock Car');
    expect(open.calls).toEqual([['lock.lock', undefined, 'lock.car']]);
    cleanup();
    const shut = mount(tile, [car, lock('locked')]);
    shut.press('Unlock Car');
    expect(shut.calls).toEqual([]);
    await wait(300);
    fireEvent.click(modal().getByRole('button', { name: 'Unlock' }));
    expect(shut.calls).toEqual([['lock.unlock', undefined, 'lock.car']]);
  });

  it('drives on the battery sensor of a real car, with its other sensors beside it', () => {
    const own = entity('sensor.battery', '14', { friendly_name: 'Car', unit_of_measurement: '%' });
    const km = { unit_of_measurement: 'km' };
    const real = (charging: string) =>
      mount(
        <VehicleTile
          entityId="sensor.battery"
          rangeEntityId="sensor.range"
          chargingEntityId="binary_sensor.charging"
        />,
        [own, entity('sensor.range', '71', km), entity('binary_sensor.charging', charging)],
      );
    const idle = real('off');
    expect(idle.text('.context-line')).toBe('71 km range');
    expect(idle.q('.tile--warn')).not.toBeNull();
    // Its state is the 14 of the hero, not a word.
    expect(idle.q('.tile__word')).toBeNull();
    cleanup();
    const plugged = real('on');
    expect(plugged.q('.tile--warn')).toBeNull();
    expect(plugged.text('.tile__word')).toBe('Charging');
  });

  it('asks a lock with a code for it, both ways', async () => {
    const coded = entity('lock.car', 'unlocked', { code_format: '^\\d{4}$' });
    const { calls, press } = mount(tile, [car, coded]);
    press('Lock Car');
    fireEvent.change(modal().getByLabelText(/^Code/), { target: { value: '1234' } });
    await wait(300);
    fireEvent.click(modal().getByRole('button', { name: 'Lock' }));
    expect(calls).toEqual([['lock.lock', { code: '1234' }, 'lock.car']]);
  });

  it('asks before it starts, and sends nothing on Cancel', async () => {
    const { press, calls } = mount(tile, [car, lock('locked')]);
    press('Start Car');
    expect(document.querySelector('.confirm-modal__msg')?.textContent).toBe('Start Car engine remotely?');
    fireEvent.click(modal().getByRole('button', { name: 'Cancel' }));
    expect(calls).toEqual([]);
    press('Start Car');
    await wait(300);
    fireEvent.click(modal().getByRole('button', { name: 'Start' }));
    expect(calls).toEqual([['button.press', undefined, 'button.car']]);
  });

  it('has no button for what is not wired', () => {
    const { q, all } = mount(<VehicleTile entityId="sensor.car" />, [car]);
    expect(q('.btn')).toBeNull();
    // And nothing is said about doors nobody reports.
    expect(all('.row')).toEqual([]);
  });

  it('shows no level for a car that gives none', () => {
    for (const size of EVERY) {
      const { q, text } = mount(<VehicleTile entityId="sensor.car" />, [entity('sensor.car', 'parked')], {
        size,
      });
      expect(q('.hero, .car__charge, .meter__bar')).toBeNull();
      expect(text('.hero-word')).toBe('Parked');
      cleanup();
    }
  });

  it('warns about a low battery, and not while it charges', () => {
    const low = (charging: boolean) =>
      entity('sensor.car', 'parked', { battery_level: 12, range_miles: 30, charging });
    expect(mount(<VehicleTile entityId="sensor.car" />, [low(false)]).q('.tile--warn')).not.toBeNull();
    cleanup();
    const plugged = mount(<VehicleTile entityId="sensor.car" />, [low(true)]);
    expect(plugged.q('.tile--warn')).toBeNull();
    expect(plugged.text('.tile__word')).toBe('Charging');
  });
});

describe('TimerTile', () => {
  const running = entity('timer.egg', 'active', {
    friendly_name: 'Egg',
    duration: '0:10:00',
    finishes_at: new Date(NOW + 4 * MINUTE_MS).toISOString(),
  });

  it('counts down every second and says when it ends', async () => {
    const { text } = mount(<TimerTile entityId="timer.egg" />, [running]);
    expect(text('.hero__num')).toBe('4:00');
    expect(text('.context-line')).toBe('Ends 20:51');
    await wait(3000);
    expect(text('.hero__num')).toBe('3:57');
  });

  it('is done at zero, not at minus a second', async () => {
    const { text, q } = mount(<TimerTile entityId="timer.egg" />, [running]);
    await wait(5 * MINUTE_MS);
    expect(text('.hero__num')).toBe('0:00');
    expect(text('.tile__word')).toBe('Done');
    // It ran out. That is what it is for.
    expect(q('.tile--warn, .tile--alarm')).toBeNull();
  });

  it('offers what makes sense: pause, resume, start', () => {
    const at = (state: string, attributes: Record<string, unknown>) => {
      const buttons = mount(<TimerTile entityId="timer.egg" />, [entity('timer.egg', state, attributes)]).all(
        '.btn',
      );
      cleanup();
      return buttons;
    };
    expect(at('active', running.attributes)).toEqual(['Pause', 'Cancel']);
    expect(at('paused', { duration: '0:10:00', remaining: '0:03:00' })).toEqual(['Resume', 'Cancel']);
    expect(at('idle', { duration: '0:10:00' })).toEqual(['Start']);
  });

  it('shows no time left for a timer that rests', () => {
    const { q, text } = mount(<TimerTile entityId="timer.egg" />, [
      entity('timer.egg', 'idle', { duration: '0:10:00' }),
    ]);
    expect(q('.hero')).toBeNull();
    expect(text('.context-line')).toBe('Runs for 10 min');
  });
});

describe('SceneButtonTile', () => {
  const scene = (state: string, attributes: Record<string, unknown> = {}) =>
    entity('scene.film', state, { friendly_name: 'Film', ...attributes });

  it('runs the scene from its button and opens the details from anywhere else', async () => {
    const { press, calls, text, q } = mount(<SceneButtonTile entityId="scene.film" />, [scene('unknown')], {
      size: S,
    });
    expect(text('.context-line')).toBe('Not run yet');
    press('Run scene, Film');
    expect(calls).toEqual([['scene.turn_on', undefined, 'scene.film']]);
    await wait(0);
    expect(text('.tile__tag')).toBe('Sent');
    expect(document.querySelector('.tile-modal')).toBeNull();
    fireEvent.click(q('.tile')!);
    expect(document.querySelector('.tile-modal')).not.toBeNull();
    expect(calls).toHaveLength(1);
  });

  it('says when it last ran', () => {
    const ran = scene(new Date(NOW - 2 * HOUR_MS).toISOString());
    const { text } = mount(<SceneButtonTile entityId="scene.film" />, [ran]);
    expect(text('.context-line')).toBe('Last run 18:47');
  });

  it('lists what it sets, when it says so', () => {
    const { all } = mount(<SceneButtonTile entityId="scene.film" />, [
      scene('unknown', { entity_id: ['light.sofa', 'cover.den', 'light.no_such'] }),
      entity('light.sofa', 'on', { friendly_name: 'Sofa', brightness: 128 }),
      entity('cover.den', 'closed', { friendly_name: 'Den blinds' }),
    ]);
    expect(all('.row')).toEqual(['Sofa50%On', 'Den blindsClosed']);
    cleanup();
    expect(mount(<SceneButtonTile entityId="scene.film" />, [scene('unknown')]).q('.list-slot')).toBeNull();
  });

  it('is neutral whatever color a saved pane gave it', () => {
    const { q } = mount(<SceneButtonTile entityId="scene.film" status="alarm" />, [scene('unknown')]);
    expect(q('.tile--alarm, .tile--warn')).toBeNull();
  });

  it('cannot be run when it is not there', () => {
    const { q, text } = mount(<SceneButtonTile entityId="scene.film" />, []);
    expect(q('.btn')).toBeNull();
    expect(text('.missing-state__line')).toContain('scene.film');
  });
});
