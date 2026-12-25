import { act, cleanup, fireEvent, render, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetDecimalsCache } from '../../format/value';
import { HassProvider, HassStore } from '../../hass';
import { Pane } from '../../layout/PaneContext';
import type { HassEntity } from '../../types';
import { asksFirst, canSwitch, coverCommand, coverIdle, isOn, slatsOpen, switchCommand } from '../pane';
import { AirPurifierTile } from './AirPurifierTile';
import { AlarmTile } from './AlarmTile';
import { BlindsTile } from './BlindsTile';
import { ButtonTile } from './ButtonTile';
import { ClimateThermostatTile } from './ClimateThermostatTile';
import { ColorPickerTile } from './ColorPickerTile';
import { MediaPlayerTile } from './MediaPlayerTile';
import { StatusTile } from './StatusTile';
import { ToggleTile } from './ToggleTile';
import { ValueTile } from './ValueTile';
import { VacuumTile } from './VacuumTile';
import { VehicleTile } from './VehicleTile';

// What the panes said and offered that was not so, found with the devices of Home
// Assistant's own demo integration (tests_ha/devices.spec.ts). The attributes are its,
// as it sends them.
const NOW = new Date(2026, 11, 24, 20, 47).getTime();

function entity(id: string, state: string, attributes: Record<string, unknown> = {}): HassEntity {
  const stamp = new Date(NOW - 60_000).toISOString();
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
const L: Size = [680, 216];
const PHONE_M: Size = [175, 216];

function mount(ui: ReactElement, entities: HassEntity[], size: Size = M) {
  const store = new HassStore(Object.fromEntries(entities.map((e) => [e.entity_id, e])));
  store.setEnv({ locale: { language: 'en', time_format: '24', number_format: 'comma_decimal' } });
  store.setHistoryProvider(() => []);
  const calls: Array<[string, unknown]> = [];
  store.setServiceHandler((domain, service, data) => void calls.push([`${domain}.${service}`, data]));
  const { container } = render(
    <HassProvider store={store}>
      <Pane initial={{ w: size[0], h: size[1] }}>{ui}</Pane>
    </HassProvider>,
  );
  const q = (selector: string) => container.querySelector<HTMLElement>(selector);
  const text = (selector: string) => (q(selector)?.textContent ?? '').replace(/\s+/g, ' ');
  // Every button but the label, which opens the details.
  const buttons = () => [...container.querySelectorAll('.tile__body button')].map((b) => b.textContent);
  const set = (id: string, change: Partial<HassEntity>) => act(() => store.setEntity(id, change));
  const glyph = () => q('.annunciator path, .lamp path')?.getAttribute('d') ?? '';
  return { q, text, buttons, set, calls, glyph, view: within(container) };
}
const details = (from: { q: (s: string) => HTMLElement | null }) => {
  fireEvent.click(from.q('.tile')!);
  return document.querySelector<HTMLElement>('.tile-modal')!;
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  resetDecimalsCache();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('the square in front of a word', () => {
  it('has the glyph of the device when nobody picked one', () => {
    const glyphs = [
      entity('binary_sensor.leak', 'off', { device_class: 'moisture' }),
      entity('binary_sensor.door', 'off', { device_class: 'door' }),
      entity('cover.garage', 'closed', { device_class: 'garage' }),
      entity('alarm_control_panel.house', 'disarmed'),
      entity('sensor.odd', 'eco'),
    ].map((e) => mount(<StatusTile entityId={e.entity_id} />, [e], S).glyph());
    expect(glyphs.every((d) => d !== '')).toBe(true);
    expect(new Set(glyphs).size).toBe(glyphs.length);
    const smoke = entity('binary_sensor.smoke', 'off', { device_class: 'smoke' });
    expect(mount(<AlarmTile entityId={smoke.entity_id} />, [smoke], S).glyph()).not.toBe('');
  });

  it('does not say disarmed over an armed house', () => {
    const at = (state: string) => {
      const panel = entity('alarm_control_panel.house', state);
      return mount(<StatusTile entityId={panel.entity_id} />, [panel], S).glyph();
    };
    expect(at('armed_home')).not.toBe(at('disarmed'));
  });

  it('is bright beside what is going on, and dim beside what rests', () => {
    const bright = (id: string, state: string, attributes = {}) =>
      mount(<StatusTile entityId={id} />, [entity(id, state, attributes)], S).q('.hero-word.is-active') !==
      null;
    expect(bright('media_player.den', 'playing')).toBe(true);
    expect(bright('cover.curtain', 'open', { device_class: 'curtain' })).toBe(true);
    expect(bright('vacuum.den', 'docked')).toBe(false);
    expect(bright('alarm_control_panel.house', 'armed_away')).toBe(false);
  });

  it('never gives an unlocked lock the word the owner chose for locked', () => {
    const states = {
      on: { text: 'Not locked', status: 'warn' },
      off: { text: 'Safe', status: 'ok' },
    } as const;
    const says = (state: string) =>
      mount(<StatusTile entityId="lock.front" states={states} />, [entity('lock.front', state)], S).text(
        '.hero-word',
      );
    expect(says('unlocked')).toBe('Not locked');
    expect(says('locked')).toBe('Safe');
    expect(says('jammed')).toBe('Jammed');
  });
});

describe('a Toggle pane', () => {
  it('is off for a lock that is locked and a valve that is closed', () => {
    for (const e of [
      entity('lock.front', 'locked'),
      entity('valve.lawn', 'closed', { supported_features: 3 }),
    ]) {
      const { q } = mount(<ToggleTile entityId={e.entity_id} />, [e], S);
      expect(q('.lamp')!.getAttribute('aria-pressed'), e.entity_id).toBe('false');
      expect(q('.hero-word.is-active')).toBeNull();
    }
    expect(isOn(entity('lock.front', 'jammed'))).toBe(true);
    expect(isOn(entity('media_player.den', 'playing'))).toBe(true);
  });

  it('only shows what it cannot switch', () => {
    for (const e of [
      entity('select.speed', 'eco'),
      entity('lawn_mower.mo', 'docked', { supported_features: 15 }),
      entity('lock.safe', 'locked', { code_format: '^\\d{4}$' }),
      // It can be looked through and searched, and that is all.
      entity('media_player.browse', 'playing', { supported_features: 4325376 }),
    ]) {
      const pane = mount(<ToggleTile entityId={e.entity_id} />, [e], S);
      expect(pane.q('.lamp'), e.entity_id).toBeNull();
      expect(pane.glyph(), e.entity_id).not.toBe('');
      expect(details(pane).querySelector('[role="switch"]')).toBeNull();
      cleanup();
    }
  });

  it('warns about an open lock like every other pane', () => {
    const { q } = mount(<ToggleTile entityId="lock.front" />, [entity('lock.front', 'unlocked')], S);
    expect(q('.tile--warn')).not.toBeNull();
  });

  it('runs a script and does not wait for it to be seen running', () => {
    expect(canSwitch(entity('script.night', 'off'), true)).toBe(true);
    expect(switchCommand('script.night', true).done).toBeUndefined();
    expect(switchCommand('script.night', false).done).toBeDefined();
  });
});

describe('a Button pane', () => {
  const update = entity('update.add_on', 'on', {
    installed_version: '1.0.0',
    latest_version: '1.0.1',
    supported_features: 11,
    in_progress: false,
  });

  it('says from which version to which', () => {
    const { text, set } = mount(<ButtonTile entityId={update.entity_id} />, [update]);
    expect(text('.stats')).toBe('Latest1.0.1Installed1.0.0');
    set(update.entity_id, { state: 'off', attributes: { ...update.attributes, installed_version: '1.0.1' } });
    expect(text('.stats')).toBe('Installed1.0.1');
  });

  it('says that it is installing, and how much is done', () => {
    const busy = {
      ...update,
      attributes: { ...update.attributes, in_progress: true, update_percentage: 30 },
    };
    const { text, buttons } = mount(<ButtonTile entityId={update.entity_id} />, [busy]);
    expect(text('.hero-word')).toBe('Installing');
    expect(text('.context-line')).toContain('30% done');
    expect(buttons()).toEqual([]);
  });

  it('has the figures of a device without a pane of its own', () => {
    const heater = entity('water_heater.boiler', 'eco', {
      current_temperature: null,
      temperature: 48.3,
      temperature_unit: '°C',
      supported_features: 15,
    });
    expect(mount(<ButtonTile entityId={heater.entity_id} />, [heater]).text('.stats')).toBe('Target48.3°C');
    const damp = entity('humidifier.den', 'on', { current_humidity: 45, humidity: 65 });
    expect(mount(<ButtonTile entityId={damp.entity_id} />, [damp]).text('.stats')).toBe(
      'Humidity45%Target65%',
    );
  });

  it('says how far a valve is open', () => {
    const trees = entity('valve.trees', 'open', { current_position: 30, supported_features: 15 });
    expect(mount(<ButtonTile entityId="valve.trees" />, [trees]).text('.context-line')).toContain('30% open');
    const all = { ...trees, attributes: { ...trees.attributes, current_position: 100 } };
    expect(mount(<ButtonTile entityId="valve.trees" />, [all]).text('.context-line')).not.toContain('%');
  });

  it('has one button that can be read rather than two that cannot', () => {
    const panel = entity('alarm_control_panel.house', 'disarmed', { supported_features: 63 });
    const at = (size: Size) => mount(<ButtonTile entityId={panel.entity_id} />, [panel], size).buttons();
    expect(at(M)).toEqual(['Arm away', 'Arm home']);
    expect(at(PHONE_M)).toEqual(['Arm away']);
  });

  it('writes a moment so that it fits', () => {
    const backup = entity('sensor.next_backup', '2026-12-25T03:45:00+00:00', { device_class: 'timestamp' });
    const { text } = mount(<ButtonTile entityId={backup.entity_id} />, [backup], S);
    expect(text('.hero-word')).toMatch(/^(Tomorrow |Today )?\d\d:45$/);
  });
});

describe('numbers and texts', () => {
  const shown = (e: HassEntity) =>
    mount(<ValueTile entityId={e.entity_id} />, [e], S).text('.hero__num, .hero-word');

  it('has the decimals of its step', () => {
    expect(shown(entity('number.volume', '42.0', { step: 1 }))).toBe('42');
    expect(shown(entity('number.pwm', '0.4', { step: 0.01 }))).toBe('0.40');
    expect(shown(entity('input_number.limit', '4', { step: 0.5 }))).toBe('4.0');
    // Set by something that does not care about the step.
    expect(shown(entity('number.level', '22.25', { step: 1 }))).toBe('22.25');
    expect(shown(entity('zone.home', '2'))).toBe('2');
  });

  it('writes the moment of the last press like any other moment', () => {
    for (const id of ['button.push', 'scene.movie_night', 'event.doorbell', 'notify.phone']) {
      expect(shown(entity(id, new Date(NOW - 3_600_000).toISOString())), id).toBe('19:47');
    }
  });

  it('keeps a password to itself, also one of digits', () => {
    expect(shown(entity('text.wifi', 'Hello world', { mode: 'password' }))).toBe('Hidden');
    expect(shown(entity('input_text.pin', '4321', { mode: 'password' }))).toBe('Hidden');
    expect(shown(entity('text.note', 'Hello world', { mode: 'text' }))).toBe('Hello world');
  });
});

describe('slats', () => {
  // Open at 60 and shut at 0, like the roof of a pergola.
  const roof = (tilt: number, state = 'open') =>
    entity('cover.roof', state, {
      supported_features: 240,
      current_tilt_position: tilt,
      open_tilt_position: 60,
      closed_tilt_positions: [0],
    });
  // Shut at both ends and open in the middle.
  const blind = (tilt: number) =>
    entity('cover.office', 'open', {
      supported_features: 255,
      current_position: 100,
      current_tilt_position: tilt,
      open_tilt_position: 50,
      closed_tilt_positions: [0, 100],
    });

  it('knows how far open they are, whichever way they turn', () => {
    expect([0, 30, 60, 100].map((t) => slatsOpen(roof(t)))).toEqual([0, 50, 100, 33]);
    expect([0, 25, 50, 75, 100].map((t) => slatsOpen(blind(t)))).toEqual([0, 50, 100, 50, 0]);
    // One that says nothing about it, as they all did until 2026.
    const plain = entity('cover.den', 'open', { current_tilt_position: 40 });
    expect(slatsOpen(plain)).toBe(40);
    // Open at 0.
    const other = { ...plain, attributes: { current_tilt_position: 30, open_tilt_position: 0 } };
    expect(slatsOpen(other)).toBe(70);
  });

  it('offers only the way that is left', () => {
    expect(coverIdle(roof(60), 'open')).toBe(true);
    expect(coverIdle(roof(60), 'close')).toBe(false);
    expect(coverIdle(roof(100), 'open')).toBe(false);
    expect(coverIdle(roof(0), 'close')).toBe(true);
  });

  it('has heard that they stopped', () => {
    const stop = coverCommand('stop', roof(40, 'closing'));
    expect(stop.done!(roof(30, 'closing'))).toBe(false);
    expect(stop.done!(roof(30))).toBe(true);
  });

  it('shows a cover that only turns as far open as its slats are', () => {
    const { text, q } = mount(<BlindsTile entityId="cover.roof" />, [roof(30)]);
    expect(text('.hero__num')).toBe('50');
    // They never leave the window.
    expect(q('.window')!.style.getPropertyValue('--open')).toBe('0');
    expect(q('.window')!.style.getPropertyValue('--tilt')).toBe('0.5');
  });

  it('says in the details how open they are, and not where the motor stands', () => {
    const window = details(mount(<BlindsTile entityId="cover.office" />, [blind(100)]));
    const slider = within(window).getByRole('slider', { name: /slats/ });
    expect(slider.getAttribute('aria-valuenow')).toBe('100');
    expect(slider.getAttribute('aria-valuetext')).toBe('0% open');
  });
});

describe('a robot that only reports', () => {
  it('has no button, in no size', () => {
    const robot = entity('vacuum.old', 'docked', { supported_features: 0 });
    for (const size of [S, M, L, [680, 328] as Size, [336, 328] as Size]) {
      expect(mount(<VacuumTile entityId="vacuum.old" />, [robot], size).buttons()).toEqual([]);
      cleanup();
    }
  });
});

describe('MediaPlayerTile', () => {
  const song = {
    media_title: 'Luv U More',
    media_duration: 213,
    volume_level: 1,
    supported_features: 1 + 4 + 8 + 16 + 32 + 16384,
  };

  it('has no clock for a player that does not say where it is', () => {
    const silent = entity('media_player.kitchen', 'playing', song);
    const { q, text } = mount(<MediaPlayerTile entityId={silent.entity_id} />, [silent]);
    expect(q('.media-progress')).toBeNull();
    expect(text('.tile')).not.toContain('0:00');
    cleanup();
    const told = { ...silent, attributes: { ...song, media_position: 0 } };
    expect(mount(<MediaPlayerTile entityId={told.entity_id} />, [told]).q('.media-progress')).not.toBeNull();
  });

  it('names no volume that cannot be set', () => {
    const fixed = entity('media_player.tv', 'playing', { ...song, supported_features: 1 + 16384 });
    const window = details(mount(<MediaPlayerTile entityId={fixed.entity_id} />, [fixed]));
    expect(window.textContent).not.toContain('Volume');
  });

  it('has no lamp in a short pane when there is nothing to press', () => {
    const browse = entity('media_player.browse', 'playing', { supported_features: 4325376 });
    const pane = mount(<MediaPlayerTile entityId={browse.entity_id} />, [browse], S);
    expect(pane.q('.lamp')).toBeNull();
    expect(pane.glyph()).not.toBe('');
  });

  it('gives its one word the room of the record in half a phone', () => {
    const plain = entity('media_player.group', 'playing', { supported_features: 1 });
    expect(mount(<MediaPlayerTile entityId={plain.entity_id} />, [plain], PHONE_M).q('.record')).toBeNull();
    cleanup();
    expect(mount(<MediaPlayerTile entityId={plain.entity_id} />, [plain]).q('.record')).not.toBeNull();
  });
});

describe('ClimateThermostatTile', () => {
  const pump = (current: number, action: string) =>
    entity('climate.pump', 'heat', {
      hvac_modes: ['heat', 'off'],
      min_temp: 7,
      max_temp: 35,
      current_temperature: current,
      temperature: 20,
      hvac_action: action,
    });

  it('draws no way to go when the room is past its target', () => {
    const fill = (e: HassEntity) =>
      mount(<ClimateThermostatTile entityId="climate.pump" />, [e], L).q('.climate-dial .dial__fill');
    expect(fill(pump(25, 'heating'))).toBeNull();
    expect(fill(pump(18, 'heating'))).not.toBeNull();
  });
});

describe('ColorPickerTile', () => {
  it('makes up no white for a light that shows a color', () => {
    const kitchen = entity('light.kitchen', 'on', {
      supported_color_modes: ['color_temp', 'hs'],
      color_mode: 'hs',
      brightness: 180,
      hs_color: [345, 75],
      min_color_temp_kelvin: 2000,
      max_color_temp_kelvin: 6535,
    });
    const said = (window: HTMLElement, name: string) =>
      within(window)
        .getByRole('slider', { name: `light.kitchen ${name}` })
        .getAttribute('aria-valuetext');
    let window = details(mount(<ColorPickerTile entityId="light.kitchen" />, [kitchen]));
    expect(said(window, 'white')).toBe('Not in use');
    expect(said(window, 'color')).toBe('Red');
    cleanup();
    const white = {
      ...kitchen.attributes,
      color_mode: 'color_temp',
      color_temp_kelvin: 2700,
      hs_color: [28, 65],
    };
    window = details(
      mount(<ColorPickerTile entityId="light.kitchen" />, [{ ...kitchen, attributes: white }]),
    );
    expect(said(window, 'white')).toBe('2700 K');
    expect(said(window, 'color')).toBe('Not in use');
  });
});

describe('AirPurifierTile', () => {
  it('does not say Off twice when there is no number for the air', () => {
    const fan = entity('fan.den', 'off', { supported_features: 49, percentage: null });
    const { text } = mount(<AirPurifierTile label="Air" fanEntityId="fan.den" pm25EntityId="" />, [fan]);
    expect(text('.hero-word')).toBe('Off');
    expect(text('.context-line')).toMatch(/^(Since|For) /);
  });
});

describe('VehicleTile', () => {
  it('has no switch for a climate that has none', () => {
    const car = entity('sensor.car', '64', { unit_of_measurement: '%' });
    const at = (supported_features: number) => {
      const heater = entity('climate.car', 'off', { supported_features });
      return mount(<VehicleTile entityId="sensor.car" climateEntityId="climate.car" />, [
        car,
        heater,
      ]).buttons();
    };
    expect(at(1 + 128 + 256)).toEqual(['Climate on']);
    expect(at(1)).toEqual([]);
  });
});

it('asks before the car starts, and not before a pump does', () => {
  const press = { domain: 'input_button', service: 'press', what: 'x' } as const;
  expect(asksFirst(press, entity('input_button.start_car', 'unknown'))).toBe(true);
  expect(asksFirst(press, entity('input_button.restart_pump', 'unknown'))).toBe(false);
});
