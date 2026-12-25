import { act, cleanup, fireEvent, render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetDecimalsCache } from '../../format/value';
import { HassProvider, HassStore, type HassEnv } from '../../hass';
import type { HassEntity } from '../../types';
import { AlarmTile } from './AlarmTile';
import { ClockTile } from './ClockTile';
import { SpeedTestTile } from './SpeedTestTile';
import { StatusTile } from './StatusTile';
import { ValueTile } from './ValueTile';

// The five tiles that read from src/format and MissingState, rendered against
// a real HassStore. Notes to self: dates are built from LOCAL parts so the
// clock assertions hold in any time zone.
const NOW = new Date(2026, 11, 24, 20, 47, 9); // Thursday evening

const EN_24: HassEnv = { locale: { language: 'en', time_format: '24', number_format: 'comma_decimal' } };
const EN_12: HassEnv = { locale: { language: 'en', time_format: '12', number_format: 'comma_decimal' } };

const plain = (s: string | null | undefined) => (s ?? '').replace(/\s/g, ' ');

function entity(
  id: string,
  state: string,
  attributes: Record<string, unknown> = {},
  changed: Date = NOW,
): HassEntity {
  return {
    entity_id: id,
    state,
    attributes,
    last_changed: changed.toISOString(),
    last_updated: changed.toISOString(),
    context: { id: 'ctx', user_id: null, parent_id: null },
  };
}

function mount(ui: ReactElement, entities: HassEntity[] = [], env: HassEnv = EN_24) {
  const store = new HassStore(Object.fromEntries(entities.map((e) => [e.entity_id, e])));
  store.setEnv(env);
  const view = render(<HassProvider store={store}>{ui}</HassProvider>);
  const q = (selector: string) => view.container.querySelector(selector);
  return { store, q, ...view };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  resetDecimalsCache();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('ValueTile', () => {
  const temp = (state: string, attrs: Record<string, unknown> = {}) =>
    entity('sensor.outdoor_temperature', state, {
      unit_of_measurement: '°F',
      friendly_name: 'Outdoor',
      ...attrs,
    });

  it('shows the precision set on the pane when it has one', () => {
    const { q } = mount(<ValueTile entityId="sensor.outdoor_temperature" precision={0} />, [temp('54.36')]);
    expect(q('.hero__num')?.textContent).toBe('54');
    expect(q('.unit')?.textContent).toBe('°F');
  });

  it('lets the shared resolver decide when it has none', () => {
    const { q } = mount(<ValueTile entityId="sensor.outdoor_temperature" />, [temp('54.36')]);
    expect(q('.hero__num')?.textContent).toBe('54.4');
  });

  it('takes the display precision of the entity registry for a limit', () => {
    const env: HassEnv = {
      ...EN_24,
      entities: {
        'sensor.outdoor_temperature': { entity_id: 'sensor.outdoor_temperature', display_precision: 0 },
      },
    };
    const { q } = mount(<ValueTile entityId="sensor.outdoor_temperature" />, [temp('54.36')], env);
    expect(q('.hero__num')?.textContent).toBe('54');
  });

  it('keeps the pane precision above the registry precision', () => {
    const env: HassEnv = {
      ...EN_24,
      entities: {
        'sensor.outdoor_temperature': { entity_id: 'sensor.outdoor_temperature', display_precision: 2 },
      },
    };
    const { q } = mount(
      <ValueTile entityId="sensor.outdoor_temperature" precision={0} />,
      [temp('54.36')],
      env,
    );
    expect(q('.hero__num')?.textContent).toBe('54');
  });

  it('holds its decimals when a reading crosses 100', () => {
    const flow = (state: string) => entity('sensor.flow', state, { unit_of_measurement: 'gpm' });
    const { q, store } = mount(<ValueTile entityId="sensor.flow" />, [flow('99.8')]);
    expect(q('.hero__num')?.textContent).toBe('99.8');
    act(() => store.setEntity('sensor.flow', { state: '100.2' }));
    expect(q('.hero__num')?.textContent).toBe('100.2');
  });

  it('writes numbers in the number format of the HA profile', () => {
    const power = entity('sensor.house_power', '12345.6', { unit_of_measurement: 'W' });
    const german: HassEnv = { locale: { language: 'en', number_format: 'decimal_comma' } };
    expect(mount(<ValueTile entityId="sensor.house_power" />, [power]).q('.hero__num')?.textContent).toBe(
      '12,346',
    );
    cleanup();
    expect(
      mount(<ValueTile entityId="sensor.house_power" />, [power], german).q('.hero__num')?.textContent,
    ).toBe('12.346');
  });

  it('re-renders when the locale changes', () => {
    const power = entity('sensor.house_power', '1234.5', { unit_of_measurement: 'kW' });
    const { q, store } = mount(<ValueTile entityId="sensor.house_power" />, [power]);
    expect(q('.hero__num')?.textContent).toBe('1,234.5');
    act(() => store.setEnv({ locale: { language: 'de', number_format: 'language' } }));
    expect(q('.hero__num')?.textContent).toBe('1.234,5');
  });

  it('humanizes a state that is a word', () => {
    const washer = entity('sensor.washer', 'spin_cycle');
    const { q } = mount(<ValueTile entityId="sensor.washer" />, [washer]);
    // A word is set in the label face, never as a numeral.
    expect(q('.hero-word')?.textContent).toBe('Spin cycle');
    expect(q('.hero__num')).toBeNull();
    expect(q('.unit')).toBeNull();
  });

  it('does not show a date as a number', () => {
    // parseFloat('2026-05-14') is 2026. It must not come out as "2,026.0".
    const { q } = mount(<ValueTile entityId="sensor.next_pickup" />, [
      entity('sensor.next_pickup', '2026-05-14'),
    ]);
    expect(q('.hero__num')?.textContent).toBe('2026-05-14');
  });

  it('does not show hex-looking text as a number', () => {
    // Number('0x1A') is 26, which came out as "26.0".
    const { q } = mount(<ValueTile entityId="sensor.last_tag" />, [entity('sensor.last_tag', '0x1A')]);
    expect(q('.hero__num')?.textContent).toBe('0x1A');
    expect(q('.tile')?.classList.contains('tile--idle')).toBe(true);
  });

  it('gives a rain gauge its decimals from the first reading that is not zero', () => {
    const rain = (state: string) => entity('sensor.rain_today', state, { unit_of_measurement: 'in' });
    const { q, store } = mount(<ValueTile entityId="sensor.rain_today" />, [rain('0')]);
    expect(q('.hero__num')?.textContent).toBe('0.0');
    // The 0 at first paint used to pin the pane at one decimal: "0.0".
    act(() => store.setEntity('sensor.rain_today', { state: '0.04' }));
    expect(q('.hero__num')?.textContent).toBe('0.04');
  });

  it('shows a not-found pane, with the id, when the entity does not exist', () => {
    const { q } = mount(<ValueTile entityId="sensor.outdoor_humidity" label="Humidity" />);
    expect(q('.tile__label')?.textContent).toBe('Humidity');
    expect(q('.tile__word')?.textContent).toBe('Not found');
    expect(q('.missing-state__line')?.textContent).toBe('sensor.outdoor_humidity is missing');
    expect(q('.missing-state__action')?.textContent).toBe('Replace');
    expect(q('.hero__num')).toBeNull();
    // Not clickable: there is no reading to open.
    expect(q('.tile')?.getAttribute('role')).toBeNull();
  });

  it('shows an offline pane, stale, when the sensor is unavailable', () => {
    const offline = temp('unavailable', {});
    offline.last_changed = new Date(2026, 11, 24, 14, 2).toISOString();
    const { q } = mount(<ValueTile entityId="sensor.outdoor_temperature" />, [offline]);
    expect(q('.tile')?.classList.contains('tile--stale')).toBe(true);
    expect(q('.tile__word')?.textContent).toBe('Offline');
    expect(q('.tile__label')?.textContent).toBe('Outdoor');
    expect(q('.missing-state__line')?.textContent).toBe('Offline since 14:02');
  });

  it('shows a no-data pane for unknown and a no-entity pane for an empty slot', () => {
    const first = mount(<ValueTile entityId="sensor.outdoor_temperature" />, [temp('unknown')]);
    expect(first.q('.missing-state')?.getAttribute('data-missing')).toBe('no-data');
    expect(first.q('.missing-state__line')?.textContent).toBe('Waiting for first reading');
    cleanup();
    const second = mount(<ValueTile entityId="" label="New pane" />);
    expect(second.q('.missing-state')?.getAttribute('data-missing')).toBe('no-entity');
    expect(second.q('.tile__word')).toBeNull();
    expect(second.q('.missing-state__action')?.textContent).toBe('Choose device');
  });

  it('comes back from missing when the sensor reports again', () => {
    const { q, store } = mount(<ValueTile entityId="sensor.outdoor_temperature" />, [temp('unavailable')]);
    expect(q('.missing-state')).not.toBeNull();
    act(() => store.setEntity('sensor.outdoor_temperature', { state: '54.3' }));
    expect(q('.missing-state')).toBeNull();
    expect(q('.hero__num')?.textContent).toBe('54.3');
  });
});

describe('StatusTile', () => {
  const door = (state: string) =>
    entity('binary_sensor.garage_door', state, { device_class: 'garage_door', friendly_name: 'Garage Door' });

  it('takes its words from the device class', () => {
    const closed = mount(<StatusTile entityId="binary_sensor.garage_door" />, [door('off')]);
    expect(closed.q('.hero-word')?.textContent).toBe('Closed');
    expect(closed.q('.tile')?.classList.contains('tile--ok')).toBe(true);
    cleanup();
    const open = mount(<StatusTile entityId="binary_sensor.garage_door" />, [door('on')]);
    expect(open.q('.hero-word')?.textContent).toBe('Open');
    expect(open.q('.tile')?.classList.contains('tile--warn')).toBe(true);
  });

  it('says Leak in red for a wet moisture sensor', () => {
    const leak = entity('binary_sensor.water_leak', 'on', { device_class: 'moisture' });
    const { q } = mount(<StatusTile entityId="binary_sensor.water_leak" />, [leak]);
    expect(q('.hero-word')?.textContent).toBe('Leak');
    expect(q('.tile')?.classList.contains('tile--alarm')).toBe(true);
  });

  it('says On and Off when there is no device class', () => {
    const { q } = mount(<StatusTile entityId="switch.porch_light" />, [entity('switch.porch_light', 'off')]);
    expect(q('.hero-word')?.textContent).toBe('Off');
    // A calm Off is a reading. It must not get the missing-state markup.
    expect(q('.missing-state')).toBeNull();
    expect(q('.tile')?.classList.contains('tile--idle')).toBe(true);
  });

  it('still obeys a state map set on the pane', () => {
    const states = {
      on: { text: 'RUNNING', status: 'ok' as const },
      off: { text: 'STOPPED', status: 'alarm' as const },
    };
    const { q } = mount(<StatusTile entityId="binary_sensor.garage_door" states={states} />, [door('off')]);
    expect(q('.hero-word')?.textContent).toBe('STOPPED');
    expect(q('.tile')?.classList.contains('tile--alarm')).toBe(true);
  });

  it('falls back to the device class for the half of a state map that is not set', () => {
    const states = { on: { text: 'AJAR', status: 'alarm' as const } };
    const { q } = mount(<StatusTile entityId="binary_sensor.garage_door" states={states} />, [door('off')]);
    expect(q('.hero-word')?.textContent).toBe('Closed');
  });

  it('never shows an offline sensor as a calm Closed, state map or not', () => {
    const states = {
      on: { text: 'OPEN', status: 'warn' as const },
      off: { text: 'CLOSED', status: 'ok' as const },
    };
    const { q } = mount(<StatusTile entityId="binary_sensor.garage_door" states={states} />, [
      door('unavailable'),
    ]);
    expect(q('.hero-word')).toBeNull();
    expect(q('.tile__word')?.textContent).toBe('Offline');
    // A garage door guards the house, so losing it is a warning.
    expect(q('.tile')?.classList.contains('tile--warn')).toBe(true);
  });

  it('uses the HA formatter on a non-English install', () => {
    const env: HassEnv = {
      locale: { language: 'de' },
      formatEntityState: (e) => (e.state === 'on' ? 'Offen' : 'Geschlossen'),
    };
    const { q } = mount(<StatusTile entityId="binary_sensor.garage_door" />, [door('on')], env);
    expect(q('.hero-word')?.textContent).toBe('Offen');
    expect(q('.tile')?.classList.contains('tile--warn')).toBe(true);
  });
});

describe('AlarmTile', () => {
  const smoke = (state: string) =>
    entity('binary_sensor.smoke_basement', state, { device_class: 'smoke', friendly_name: 'Basement Smoke' });

  it('says Clear at rest and names the alarm when it is active', () => {
    const clear = mount(<AlarmTile entityId="binary_sensor.smoke_basement" />, [smoke('off')]);
    expect(clear.q('.tile')?.classList.contains('tile--ok')).toBe(true);
    expect(clear.q('.hero-word')?.textContent).toBe('Clear');
    cleanup();
    const active = mount(<AlarmTile entityId="binary_sensor.smoke_basement" />, [smoke('on')]);
    expect(active.q('.tile')?.classList.contains('tile--alarm')).toBe(true);
    // What is wrong, not just that something is.
    expect(active.q('.hero-word')?.textContent).toBe('Smoke detected');
  });

  it('shows an offline smoke detector as a warning, never as a green CLEAR', () => {
    const offline = smoke('unavailable');
    offline.last_changed = new Date(2026, 11, 24, 14, 2).toISOString();
    const { q } = mount(<AlarmTile entityId="binary_sensor.smoke_basement" />, [offline]);
    expect(q('.hero-word')).toBeNull();
    expect(q('.tile')?.classList.contains('tile--warn')).toBe(true);
    expect(q('.tile')?.classList.contains('tile--ok')).toBe(false);
    expect(q('.tile__word')?.textContent).toBe('Offline');
    expect(q('.missing-state__line')?.textContent).toBe('Offline since 14:02');
  });

  it('does not read an offline sensor as an alarm when the pane alarms on off', () => {
    const { q } = mount(<AlarmTile entityId="binary_sensor.smoke_basement" alarmWhen="off" />, [
      smoke('unavailable'),
    ]);
    expect(q('.tile')?.classList.contains('tile--alarm')).toBe(false);
    expect(q('.is-blinking')).toBeNull();
  });

  it('rewrites the offline time when the dashboard clock format changes', () => {
    // AlarmTile formats nothing itself; the hook it uses has to bring the
    // locale change to it.
    const offline = smoke('unavailable');
    offline.last_changed = new Date(2026, 11, 24, 14, 2).toISOString();
    const { q, store } = mount(<AlarmTile entityId="binary_sensor.smoke_basement" />, [offline]);
    expect(q('.missing-state__line')?.textContent).toBe('Offline since 14:02');
    act(() => store.setEnv(EN_12));
    expect(plain(q('.missing-state__line')?.textContent)).toBe('Offline since 2:02 PM');
  });

  it('shows not-found in place of the old "n/a"', () => {
    const { q, container } = mount(<AlarmTile entityId="binary_sensor.gone" label="Leak" />);
    expect(container.textContent).not.toContain('n/a');
    expect(container.textContent).not.toContain('unavail');
    expect(q('.tile__word')?.textContent).toBe('Not found');
    expect(q('.missing-state__line')?.textContent).toBe('binary_sensor.gone is missing');
  });
});

describe('ClockTile', () => {
  const time = (q: (s: string) => Element | null) => plain(q('.clock-tile__time')?.textContent);

  it('follows the dashboard clock format when the pane does not set one', () => {
    expect(time(mount(<ClockTile />, [], EN_24).q)).toBe('20:47');
    cleanup();
    expect(time(mount(<ClockTile />, [], EN_12).q)).toBe('8:47 PM');
  });

  it('follows the HA language when the profile says "language"', () => {
    const german: HassEnv = { locale: { language: 'de', time_format: 'language' } };
    const { q } = mount(<ClockTile />, [], german);
    expect(time(q)).toBe('20:47');
    expect(q('.clock-tile__date')?.textContent).toMatch(/Dez/);
  });

  it('lets the pane force 12 or 24 hours either way', () => {
    expect(time(mount(<ClockTile hour12={false} />, [], EN_12).q)).toBe('20:47');
    cleanup();
    expect(time(mount(<ClockTile hour12 />, [], EN_24).q)).toBe('8:47 PM');
  });

  it('writes 12-hour time with no leading zero', () => {
    vi.setSystemTime(new Date(2026, 11, 24, 8, 5, 0));
    expect(time(mount(<ClockTile hour12 />, [], EN_24).q)).toBe('8:05 AM');
  });

  it('shows seconds on request', () => {
    expect(time(mount(<ClockTile showSeconds />, [], EN_24).q)).toBe('20:47:09');
  });

  it('writes the date with the weekday and no year', () => {
    const { q } = mount(<ClockTile />, [], EN_24);
    expect(q('.clock-tile__date')?.textContent).toBe('Thu, Dec 24');
  });

  it('switches format when the HA profile changes', () => {
    const { q, store } = mount(<ClockTile />, [], EN_24);
    expect(time(q)).toBe('20:47');
    act(() => store.setEnv(EN_12));
    expect(time(q)).toBe('8:47 PM');
  });

  it('labels itself in natural case (the stylesheet does the uppercase)', () => {
    expect(mount(<ClockTile />, [], EN_24).q('.tile__label')?.textContent).toBe('Time');
  });
});

describe('SpeedTestTile', () => {
  const speedtest = (attrs: Record<string, unknown>, state = 'idle') =>
    entity('sensor.speedtest', state, { friendly_name: 'Speedtest', ...attrs });
  const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();
  const nums = (container: HTMLElement) =>
    [...container.querySelectorAll('.hero__num')].map((el) => el.textContent);

  it('gives download and upload the same decimals', () => {
    const { container } = mount(<SpeedTestTile entityId="sensor.speedtest" />, [
      speedtest({ download: 942.1, upload: 35.8, ping: 16, last_run: hoursAgo(3) }),
    ]);
    // Was "942" next to "35.8".
    expect(nums(container)).toEqual(['942', '36']);
  });

  it('shows a decimal on both when the line is slow', () => {
    const { container } = mount(<SpeedTestTile entityId="sensor.speedtest" />, [
      speedtest({ download: 48.26, upload: 9.84, ping: 31.4, last_run: hoursAgo(3) }),
    ]);
    expect(nums(container)).toEqual(['48.3', '9.8']);
    expect(container.querySelector('.context-line')?.textContent).toBe('Ping 31 ms');
  });

  it('reads numbers that arrive as strings and shows dashes for ones that do not arrive', () => {
    const { container } = mount(<SpeedTestTile entityId="sensor.speedtest" />, [
      speedtest({ download: '512.4', last_run: hoursAgo(1) }),
    ]);
    expect(nums(container)).toEqual(['512', '--']);
    // A ping nobody measured is left out. A dash is for one of a pair.
    expect(container.querySelector('.context-line')).toBeNull();
  });

  it('shows the age of the result as a relative time', () => {
    const { q } = mount(<SpeedTestTile entityId="sensor.speedtest" />, [
      speedtest({ download: 942.1, upload: 35.8, last_run: hoursAgo(3) }),
    ]);
    expect(q('.tile__meta')?.textContent).toBe('3 h ago');
    expect(q('.tile')?.classList.contains('tile--ok')).toBe(true);
  });

  it('stops calling a result healthy once it is more than two days old', () => {
    const { q } = mount(<SpeedTestTile entityId="sensor.speedtest" />, [
      speedtest({ download: 942.1, upload: 35.8, last_run: hoursAgo(24 * 224) }),
    ]);
    expect(q('.tile__meta')?.textContent).toBe('7 mo ago');
    expect(q('.tile')?.classList.contains('tile--stale')).toBe(true);
    expect(q('.tile')?.classList.contains('tile--ok')).toBe(false);
    // The last known numbers, and they look it.
    expect(q('.hero-parts.hero--muted')).not.toBeNull();
  });

  it('is still healthy at 47 hours', () => {
    const { q } = mount(<SpeedTestTile entityId="sensor.speedtest" />, [
      speedtest({ download: 942.1, upload: 35.8, last_run: hoursAgo(47) }),
    ]);
    expect(q('.tile__meta')?.textContent).toBe('1 d ago');
    expect(q('.tile')?.classList.contains('tile--ok')).toBe(true);
  });

  it('is idle, not green, when it has never run', () => {
    const { q } = mount(<SpeedTestTile entityId="sensor.speedtest" />, [speedtest({})]);
    expect(q('.tile__meta')?.textContent).toBe('Never run');
    expect(q('.tile')?.classList.contains('tile--idle')).toBe(true);
  });

  it('says Testing while a test runs', () => {
    const { q } = mount(<SpeedTestTile entityId="sensor.speedtest" />, [
      speedtest({ download: 942.1, upload: 35.8, last_run: hoursAgo(24 * 30) }, 'running'),
    ]);
    expect(q('.tile__word')?.textContent).toBe('Testing');
    expect(q('.tile')?.classList.contains('tile--info')).toBe(true);
  });

  it('shows a missing pane with a rows ghost when the entity is gone or offline', () => {
    const gone = mount(<SpeedTestTile entityId="sensor.speedtest" />);
    expect(gone.q('.tile__word')?.textContent).toBe('Not found');
    expect(gone.q('.missing-state__ghost--rows')).not.toBeNull();
    expect(gone.container.textContent).not.toContain('n/a');
    cleanup();
    const offline = mount(<SpeedTestTile entityId="sensor.speedtest" />, [speedtest({}, 'unavailable')]);
    expect(offline.q('.tile__word')?.textContent).toBe('Offline');
    expect(offline.q('.hero-parts')).toBeNull();
    // Nothing to press when there is nothing to run the test on.
    expect(offline.q('.btn')).toBeNull();
  });

  it('keeps its rows and the run button for an entity that has never reported', () => {
    // A test that was never run reads `unknown`. A missing pane here would leave no
    // way to start the first one.
    const { q, container, store } = mount(<SpeedTestTile entityId="sensor.speedtest" />, [
      speedtest({}, 'unknown'),
    ]);
    expect(q('.missing-state')).toBeNull();
    expect(nums(container)).toEqual(['--', '--']);
    expect(container.querySelector('.context-line')).toBeNull();
    expect(q('.tile__meta')?.textContent).toBe('Never run');
    expect(q('.tile')?.classList.contains('tile--idle')).toBe(true);

    const callService = vi.spyOn(store, 'callService').mockResolvedValue();
    const run = q('.tile__footer .btn');
    expect(run).not.toBeNull();
    fireEvent.click(run!);
    // A sensor cannot be pressed. Asked to update, Home Assistant's own runs a test.
    expect(callService).toHaveBeenCalledWith('homeassistant', 'update_entity', undefined, {
      entity_id: 'sensor.speedtest',
    });
  });
});
