import { act, cleanup, fireEvent, render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetDecimalsCache } from '../../format/value';
import { HassProvider, HassStore } from '../../hass';
import { DAY_MS, HOUR_MS, MINUTE_MS, type RawPoint } from '../../hass/historySeries';
import { Pane } from '../../layout/PaneContext';
import type { HassEntity } from '../../types';
import { Stats } from '../pane';
import { AlarmTile } from './AlarmTile';
import { BaseTile } from './BaseTile';
import { GaugeTile } from './GaugeTile';
import { NetworkTile } from './NetworkTile';
import { StatusTile } from './StatusTile';
import { TankTile } from './TankTile';
import { ValueTile } from './ValueTile';

// The six reference panes against a real store with a history of our own, so a
// pane can be asked the question that matters: what does it say when it does
// NOT know. Layout and looks are checked in the browser (tests/pane.spec.ts).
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

interface Options {
  history?: Record<string, RawPoint[]>;
  size?: [w: number, h: number];
}

function mount(ui: ReactElement, entities: HassEntity[], { history = {}, size = [336, 216] }: Options = {}) {
  const store = new HassStore(Object.fromEntries(entities.map((e) => [e.entity_id, e])));
  store.setEnv({ locale: { language: 'en', time_format: '24', number_format: 'comma_decimal' } });
  store.setHistoryProvider((id) => history[id] ?? []);
  const { container } = render(
    <HassProvider store={store}>
      <Pane initial={{ w: size[0], h: size[1] }}>{ui}</Pane>
    </HassProvider>,
  );
  const q = (selector: string) => container.querySelector(selector);
  const text = (selector: string) => (q(selector)?.textContent ?? '').replace(/\s+/g, ' ');
  const all = (selector: string) =>
    [...container.querySelectorAll(selector)].map((n) => (n.textContent ?? '').replace(/\s+/g, ' '));
  return { q, text, all, container, store };
}

// Sizes, in px at 1440.
const S = [336, 104] as [number, number];
const T = [336, 328] as [number, number];
const L = [680, 216] as [number, number];
const XL = [680, 328] as [number, number];
const BAND = [1368, 104] as [number, number];

// One reading an hour, oldest first, ending an hour ago.
const hourly = (hours: number, at: (hoursAgo: number) => number): RawPoint[] =>
  Array.from({ length: hours }, (_, i) => ({ t: NOW - (hours - i) * HOUR_MS, s: String(at(hours - i)) }));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  resetDecimalsCache();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('ValueTile with something that is no number', () => {
  it('says when a timestamp is, and never cuts the end of it off', () => {
    const alarm = entity('sensor.alarm', '2026-12-25T11:08:00+00:00', { device_class: 'timestamp' });
    const { text } = mount(<ValueTile entityId="sensor.alarm" />, [alarm]);
    expect(text('.hero-word')).toBe('Tomorrow 06:08');
    expect(text('.context-line')).toBe('Fri, Dec 25');
    cleanup();
    const day = entity('sensor.pickup', '2026-12-27', { device_class: 'date' });
    expect(mount(<ValueTile entityId="sensor.pickup" />, [day]).text('.hero-word')).toBe('Sun');
  });

  it('is an alarm when the word is one', () => {
    const status = (id: string, state: string, attributes = {}) => {
      const { q } = mount(<ValueTile entityId={id} />, [entity(id, state, attributes)]);
      const found = ['alarm', 'warn', 'idle'].find((s) => q(`.tile--${s}`));
      cleanup();
      return found;
    };
    expect(status('alarm_control_panel.h', 'triggered')).toBe('alarm');
    expect(status('binary_sensor.smoke', 'on', { device_class: 'smoke' })).toBe('alarm');
    expect(status('binary_sensor.door', 'on', { device_class: 'door' })).toBe('warn');
    expect(status('alarm_control_panel.h', 'armed_away')).toBe('idle');
    expect(status('sensor.mode', 'eco')).toBe('idle');
  });
});

describe('ValueTile context', () => {
  const temp = entity('sensor.temp', '54', { unit_of_measurement: '\u00b0F', device_class: 'temperature' });
  const day = { 'sensor.temp': hourly(30, (h) => (h === 5 ? 61 : h === 12 ? 42 : 50)) };

  it('prints the high and low of the last 24 hours when it has no limits', () => {
    const { text, q } = mount(<ValueTile entityId="sensor.temp" precision={0} />, [temp], { history: day });
    expect(text('.context-line')).toBe('H 61 L 42 in 24 h');
    expect(q('.trend')).not.toBeNull();
    expect(q('.tile--idle')).not.toBeNull();
  });

  it('never prints two different lows: one window, and one place for it', () => {
    // 38 was last night, before midnight and inside the 24 hours.
    const night = { 'sensor.temp': hourly(30, (h) => (h === 22 ? 38 : h === 5 ? 61 : h >= 24 ? 48 : 50)) };
    const at = (size: [number, number]) =>
      mount(<ValueTile entityId="sensor.temp" precision={0} />, [temp], { history: night, size });
    for (const size of [S, [336, 216] as [number, number], [680, 160] as [number, number]]) {
      const small = at(size);
      expect(small.text('.context-line')).toBe('H 61 L 38 in 24 h');
      expect(small.q('.stats')).toBeNull();
      cleanup();
    }
    for (const size of [T, L, XL, BAND]) {
      const big = at(size);
      // 54 now, 48 a day ago.
      expect(big.text('.context-line')).toBe('+6 vs 24 h');
      expect(big.text('.stats')).toContain('Low38');
      expect(big.text('.stats')).not.toContain('Change');
      cleanup();
    }
  });

  it('tells "it came back" from "it never moved"', () => {
    const at = (state: (h: number) => number) =>
      mount(<ValueTile entityId="sensor.temp" precision={0} />, [temp], {
        history: { 'sensor.temp': hourly(30, state) },
        size: T,
      }).text('.context-line');
    expect(at((h) => (h > 20 ? 54 : 50))).toBe('Same as 24 h ago');
    cleanup();
    expect(at(() => 54)).toBe('No change in 24 h');
  });

  it('prints no high, low or change from an hour of history, at any size', () => {
    const thin = {
      'sensor.temp': [
        { t: NOW - HOUR_MS, s: '53' },
        { t: NOW - 30 * MINUTE_MS, s: '52' },
      ],
    };
    for (const size of [S, [336, 216] as [number, number], T, L, XL, BAND]) {
      const value = mount(<ValueTile entityId="sensor.temp" />, [temp], { history: thin, size });
      expect(value.q('.context-line')).toBeNull();
      expect(value.q('.stats')).toBeNull();
      expect(value.text('.trend__foot')).not.toContain('to');
      cleanup();
      const gauge = mount(<GaugeTile entityId="sensor.temp" />, [temp], { history: thin, size });
      expect(gauge.q('.dial__foot')).toBeNull();
      expect(gauge.q('.stats')).toBeNull();
      cleanup();
    }
  });

  it('stops blinking a minute after the alarm began, whatever the readings do', () => {
    const freezer = entity('sensor.freezer', '20.1', { unit_of_measurement: '\u00b0F' });
    const { q, store } = mount(<ValueTile entityId="sensor.freezer" thresholds={{ alarm: { gt: 10 } }} />, [
      freezer,
    ]);
    const blinks = () => q('.tile')!.classList.contains('is-blinking');
    const read = (state: string) => act(() => store.setEntity('sensor.freezer', { state }));
    expect(blinks()).toBe(true);
    act(() => vi.advanceTimersByTime(61_000));
    expect(blinks()).toBe(false);
    for (let i = 0; i < 10; i += 1) {
      read(String(20.2 + i / 10));
      expect(blinks()).toBe(false);
      act(() => vi.advanceTimersByTime(30_000));
    }
    // Over the limit and back within a few minutes is the same alarm.
    read('9.8');
    act(() => vi.advanceTimersByTime(60_000));
    read('10.2');
    expect(blinks()).toBe(false);
    // Cold again for a good while: the next one is new.
    read('0');
    act(() => vi.advanceTimersByTime(30 * MINUTE_MS));
    read('12');
    expect(blinks()).toBe(true);
  });

  it('draws no trend in a sliver, and a bare line where the well does not fit', () => {
    const at = (h: number) =>
      mount(<ValueTile entityId="sensor.temp" precision={0} thresholds={{ warn: { gt: 60 } }} />, [temp], {
        history: day,
        size: [336, h],
      });
    expect(at(152).q('.trend')).toBeNull();
    cleanup();
    const low = at(160);
    expect(low.q('.trend')).not.toBeNull();
    expect(low.q('.trend--well, .trend__foot, .trend__scale, .range-strip__labels')).toBeNull();
    cleanup();
    expect(at(188).q('.trend--well .trend__foot')).not.toBeNull();
  });

  it('writes a number shorter before it cuts it, and keeps the whole one at hand', () => {
    const energy = entity('sensor.kwh', '1234567.9', { unit_of_measurement: 'kWh' });
    const { q } = mount(<ValueTile entityId="sensor.kwh" />, [energy], { size: [150, 104] });
    expect(q('.hero__num')?.textContent).toBe('1.23M');
    expect(q('.hero')?.getAttribute('title')).toBe('1,234,567.9');
  });

  it('prints nothing, and draws no chart, when there is no history', () => {
    const { q } = mount(<ValueTile entityId="sensor.temp" precision={0} />, [temp]);
    expect(q('.hero__num')?.textContent).toBe('54');
    expect(q('.context-line')).toBeNull();
    expect(q('.trend')).toBeNull();
    expect(q('.stats')).toBeNull();
  });

  it('draws the range strip when it has limits, history or not', () => {
    const { q } = mount(<ValueTile entityId="sensor.temp" thresholds={{ warn: { lt: 40, gt: 80 } }} />, [
      temp,
    ]);
    expect(q('.range-strip')?.getAttribute('aria-label')).toBe('54, normal 40 to 80');
    expect(q('.tile--ok')).not.toBeNull();
  });
});

describe('figures in a wide pane', () => {
  it('stand in a row from the left where there is no chart, and in a column beside one', () => {
    const temp = entity('sensor.temp', '54', { unit_of_measurement: '\u00b0F' });
    const stats = (ui: ReactElement, history = {}) => {
      const { q } = mount(ui, [temp, entity('sensor.down', '940', { unit_of_measurement: 'Mbps' })], {
        size: L,
        history,
      });
      const found = q('.tile__attrs .stats')?.className;
      cleanup();
      return found;
    };
    const day = { 'sensor.temp': hourly(24, (h) => 50 + h / 4) };
    expect(stats(<ValueTile entityId="sensor.temp" />, day)).toBe('stats stats--rows');
    const open = (
      <BaseTile label="Router" primary="940" attrs={<Stats items={[{ label: 'Uptime', value: '42' }]} />} />
    );
    expect(stats(open)).toBe('stats stats--cells stats--open');
  });
});

describe('TankTile', () => {
  const oil = entity('sensor.oil', '47', { unit_of_measurement: '%' });
  const month = { 'sensor.oil': hourly(30 * 24, (h) => 47 + h / 24) };

  it('estimates the days left from a month of falling level', () => {
    const { text } = mount(<TankTile entityId="sensor.oil" capacity="275 GAL" />, [oil], { history: month });
    expect(text('.context-line')).toBe('~47 days left');
    expect(text('.tile__meta')).toBe('129 of 275 gal');
  });

  it('says when it will be empty, on a day that has yet to come', () => {
    const tall = mount(<TankTile entityId="sensor.oil" capacity="300 gal" />, [oil], {
      history: month,
      size: XL,
    });
    // 47 days after December 24.
    expect(tall.all('.stat-cell')).toEqual(['Use3.0gal/day', 'Low in~22days', 'Empty~Feb 9']);
  });

  it('gives a low tank on a phone a second figure instead of a hole', () => {
    const low = { 'sensor.oil': hourly(30 * 24, (h) => 18 + h / 24) };
    const at = (size: [number, number]) =>
      mount(<TankTile entityId="sensor.oil" capacity="500 gal" />, [entity('sensor.oil', '18')], {
        history: low,
        size,
      }).all('.stat-cell');
    expect(at([175, 216])).toEqual(['Use5.0gal/day', 'Left90gal']);
    cleanup();
    expect(at([175, 328])).toEqual(['Use5.0gal/day', 'Left90gal', 'Empty~Jan 11']);
  });

  it('works out the level of a sensor that reports gallons', () => {
    const gallons = entity('sensor.oil', '129', { unit_of_measurement: 'gal' });
    const history = { 'sensor.oil': hourly(30 * 24, (h) => 129 + (2.75 * h) / 24) };
    const { text, q } = mount(<TankTile entityId="sensor.oil" capacity="275 gal" />, [gallons], { history });
    expect(text('.tile__primary .hero')).toBe('47%');
    expect(text('.tile__meta')).toBe('129 of 275 gal');
    expect(text('.context-line')).toBe('~47 days left');
    expect(q('.vessel')).not.toBeNull();
    cleanup();
    // Nobody said how big the tank is.
    const bare = mount(<TankTile entityId="sensor.oil" />, [gallons]);
    expect(bare.text('.tile__primary .hero')).toBe('129gal');
    expect(bare.q('.vessel, .tile--warn, .tile--alarm')).toBeNull();
    cleanup();
    // The usual marks are percent, also for one that is nearly empty.
    const few = entity('sensor.oil', '8', { unit_of_measurement: 'gal' });
    expect(mount(<TankTile entityId="sensor.oil" />, [few]).q('.tile--warn, .tile--alarm')).toBeNull();
    cleanup();
    // The ones somebody gave it are gallons then, and it has always warned by them.
    const own = <TankTile entityId="sensor.oil" warnBelow={150} alarmBelow={30} />;
    expect(mount(own, [gallons]).q('.tile--warn')).not.toBeNull();
    cleanup();
    expect(mount(own, [entity('sensor.oil', '20', gallons.attributes)]).q('.tile--alarm')).not.toBeNull();
  });

  it('asks a live recorder for the month once, not for the day first', async () => {
    const store = new HassStore();
    const provider = vi.fn(async () => [] as RawPoint[]);
    store.setLiveHistoryProvider(provider);
    store.syncFromLive({ 'sensor.oil': oil });
    render(
      <HassProvider store={store}>
        <Pane initial={{ w: 336, h: 216 }}>
          <TankTile entityId="sensor.oil" />
        </Pane>
      </HassProvider>,
    );
    await act(async () => {});
    expect(provider).toHaveBeenCalledTimes(1);
    expect(provider).toHaveBeenCalledWith('sensor.oil', NOW - 30 * DAY_MS, NOW);
  });

  it('makes no estimate from a day of it, and has no strip beside a glass with the same marks', () => {
    const history = { 'sensor.oil': hourly(24, (h) => 47 + h / 24) };
    const { q, text } = mount(<TankTile entityId="sensor.oil" />, [oil], { history });
    expect(text('.context-line')).toBe('\u22121 vs 24 h');
    expect(q('.range-strip')).toBeNull();
    expect(q('.tile__meta')).toBeNull();
    cleanup();
    // A short pane has no glass.
    const short = mount(<TankTile entityId="sensor.oil" />, [oil], { history, size: S });
    expect(short.q('.range-strip')).not.toBeNull();
  });

  // On a real install the month comes some time after the pane.
  const live = (rows: () => Promise<RawPoint[]>, size: [number, number]) => {
    const store = new HassStore();
    store.setLiveHistoryProvider(rows);
    store.syncFromLive({ 'sensor.oil': oil });
    const { container } = render(
      <HassProvider store={store}>
        <Pane initial={{ w: size[0], h: size[1] }}>
          <TankTile entityId="sensor.oil" />
        </Pane>
      </HassProvider>,
    );
    const line = () => container.querySelector('.tile__context')?.textContent?.trim();
    return { container, line };
  };

  it('has one line under the number from the beginning, and no strip that gives way to it', async () => {
    for (const size of [S, L]) {
      const { container, line } = live(async () => month['sensor.oil'], size);
      expect(container.querySelector('.range-strip')).toBeNull();
      expect(container.querySelector('.tile__context')).not.toBeNull();
      expect(line()).toBe('');
      // Its place is kept, and nothing beside it moves.
      const chart = () => container.querySelector('.tile__flex') !== null;
      expect(chart()).toBe(size === L);
      await act(async () => {});
      expect(line()).toBe('~47 days left');
      expect(chart()).toBe(size === L);
      cleanup();
    }
  });

  it('says that the month was refused', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { line } = live(() => Promise.reject(new Error('500')), L);
    await act(async () => {});
    expect(line()).toBe('History not available');
  });

  it('opens on the month, with what it has worked out from that', () => {
    const { q } = mount(<TankTile entityId="sensor.oil" capacity="300 gal" />, [oil], { history: month });
    act(() => fireEvent.click(q('.tile')!));
    const all = (selector: string) =>
      [...document.querySelectorAll(`.tile-modal ${selector}`)].map((n) => n.textContent);
    expect(all('[role=radio]')).toEqual(['24 h', '7 d', '30 d']);
    expect(document.querySelector('.tile-modal [aria-checked=true]')?.textContent).toBe('30 d');
    expect(all('.stat-cell').slice(0, 4)).toEqual([
      'Lasts~47days',
      'Use3.0gal/day',
      'Low in~22days',
      'Empty~Feb 9',
    ]);
    expect(all('.stat-cell')).toContain('High77');
    act(() => fireEvent.click(document.querySelector('.tile-modal [role=radio]')!));
    expect(all('.stat-cell')).toContain('High48');
  });

  it('lights its range strip at the limit too', () => {
    const { q } = mount(<TankTile entityId="sensor.oil" />, [entity('sensor.oil', '25')], { size: S });
    expect(q('.tile--warn .range-strip__zone--warn')).not.toBeNull();
  });

  it('counts exactly at the limit as low, and lights the liquid with the pane', () => {
    const at = (state: string) => mount(<TankTile entityId="sensor.oil" />, [entity('sensor.oil', state)]);
    expect(at('26').q('.tile--ok .vessel__liquid--normal')).not.toBeNull();
    cleanup();
    expect(at('25').q('.tile--warn .vessel__liquid--warn')).not.toBeNull();
    cleanup();
    expect(at('10').q('.tile--alarm .vessel__liquid--alarm')).not.toBeNull();
  });

  it('draws no tank when the sensor is offline or not a number', () => {
    expect(
      mount(<TankTile entityId="sensor.oil" />, [entity('sensor.oil', 'unavailable')]).q('.vessel'),
    ).toBeNull();
    cleanup();
    const odd = mount(<TankTile entityId="sensor.oil" />, [entity('sensor.oil', 'full')]);
    expect(odd.q('.vessel')).toBeNull();
    expect(odd.text('.context-line')).toBe('full');
  });
});

describe('GaugeTile', () => {
  const psi = (state: string) => entity('sensor.psi', state, { unit_of_measurement: 'psi' });
  const limits = { warn: { lt: 12, gt: 18 } };

  it('is green only when a limit was checked and met', () => {
    expect(
      mount(<GaugeTile entityId="sensor.psi" max={30} />, [psi('14.2')]).q('.dial__fill--idle'),
    ).not.toBeNull();
    cleanup();
    const ok = mount(<GaugeTile entityId="sensor.psi" max={30} thresholds={limits} />, [psi('14.2')]);
    expect(ok.q('.dial__fill--ok')).not.toBeNull();
    cleanup();
    const high = mount(<GaugeTile entityId="sensor.psi" max={30} thresholds={limits} />, [psi('19')]);
    expect(high.q('.tile--warn .dial__fill--warn')).not.toBeNull();
  });

  it('puts the number beside a small arc in a short pane and says what is normal', () => {
    const { q, text } = mount(
      <GaugeTile entityId="sensor.psi" max={30} thresholds={limits} />,
      [psi('14.2')],
      {
        size: [336, 104],
      },
    );
    expect(text('.tile__primary .hero__num')).toBe('14.2');
    expect(text('.context-line')).toBe('Normal 12 to 18');
    expect(q('.tile__micro .dial')).not.toBeNull();
    expect(q('.tile__visual')).toBeNull();
  });
});

describe('trend limits', () => {
  const temp = entity('sensor.temp', '54', { unit_of_measurement: '\u00b0F' });
  const history = { 'sensor.temp': hourly(30, (h) => 50 + (h % 7)) };
  const scale = (thresholds: object, size?: [number, number]) =>
    mount(<ValueTile entityId="sensor.temp" thresholds={thresholds} />, [temp], { history, size }).all(
      '.trend__scale > span:not(.trend__scale-width)',
    );

  it('drops the alarm number that would print over the warn number', () => {
    expect(scale({ warn: { gt: 57 }, alarm: { gt: 58 } })).toEqual(['57']);
    cleanup();
    expect(scale({ warn: { lt: 51, gt: 57 } }, L)).toEqual(['51', '57']);
  });

  it('draws two limits at one value without a complaint from React', () => {
    const complaint = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(scale({ warn: { gt: 57 }, alarm: { gt: 57 } })).toEqual(['57']);
    expect(complaint).not.toHaveBeenCalled();
    complaint.mockRestore();
  });

  it('shortens the axis to what the recorder has, and says so', () => {
    const { text } = mount(<TankTile entityId="sensor.oil" />, [entity('sensor.oil', '47')], {
      history: { 'sensor.oil': hourly(10 * 24, (h) => 47 + h / 24) },
    });
    expect(text('.trend__foot')).toBe('10 d');
    // The line starts at the left edge of that shorter axis.
    const start = document.querySelector('.trend__line')!.getAttribute('d')!;
    expect(Number(/^M([\d.]+)/.exec(start)![1])).toBeLessThan(5);
  });
});

describe('StatusTile and AlarmTile history', () => {
  const door = entity('binary_sensor.door', 'off', { device_class: 'door' }, 2 * HOUR_MS);
  const day: RawPoint[] = [
    { t: NOW - 2 * DAY_MS, s: 'off' },
    { t: NOW - 5 * HOUR_MS, s: 'on' },
    { t: NOW - 4 * HOUR_MS, s: 'off' },
    { t: NOW - 3 * HOUR_MS, s: 'on' },
    { t: NOW - 2 * HOUR_MS, s: 'off' },
  ];

  it('says how long, and how often it was open', () => {
    const { text, container } = mount(<StatusTile entityId="binary_sensor.door" />, [door], {
      history: { 'binary_sensor.door': day },
    });
    expect(text('.hero-word')).toBe('Closed');
    expect(text('.tile__meta')).toBe('2 h');
    expect(text('.context-line')).toBe('Since 18:47');
    expect([...container.querySelectorAll('.tag-row')].map((r) => r.textContent)).toEqual([
      'Open, 24 h2times',
      'Open time2h',
    ]);
  });

  it('sees through a Home Assistant restart', () => {
    const restarted = entity('binary_sensor.door', 'off', { device_class: 'door' }, 10 * MINUTE_MS);
    const at = (rows: RawPoint[]) =>
      mount(<StatusTile entityId="binary_sensor.door" />, [restarted], {
        history: { 'binary_sensor.door': rows },
      });
    const dropout = [
      { t: NOW - 11 * MINUTE_MS, s: 'unavailable' },
      { t: NOW - 10 * MINUTE_MS, s: 'off' },
    ];
    const known = at([{ t: NOW - 5 * HOUR_MS, s: 'on' }, { t: NOW - 3 * HOUR_MS, s: 'off' }, ...dropout]);
    expect(known.text('.tile__meta')).toBe('3 h');
    expect(known.text('.context-line')).toBe('Since 17:47');
    cleanup();
    const older = at([{ t: NOW - 5 * DAY_MS, s: 'off' }, ...dropout]);
    expect(older.text('.tile__meta')).toBe('over 24 h');
    expect(older.text('.context-line')).toBe('For over 24 h');
  });

  it('says in one line that a detector was quiet, and draws no blank bars', () => {
    const smoke = entity('binary_sensor.smoke', 'off', { device_class: 'smoke' }, 41 * DAY_MS);
    const history = { 'binary_sensor.smoke': [{ t: NOW - 41 * DAY_MS, s: 'off' }] };
    for (const [size, text] of [
      [[336, 216], 'No alarms in 24 h'],
      [T, 'No alarms in 7 days'],
      [XL, 'No alarms in 7 days'],
    ] as Array<[[number, number], string]>) {
      const { all, q } = mount(<AlarmTile entityId="binary_sensor.smoke" />, [smoke], { history, size });
      expect(all('.context-line')).toEqual(['Since Nov 13', text]);
      expect(q('.state-strip, .state-days, .stats')).toBeNull();
      cleanup();
    }
    const short = mount(<AlarmTile entityId="binary_sensor.smoke" />, [smoke], { history, size: S });
    expect(short.q('.tile__micro')).toBeNull();
  });

  it('does not call a day offline a quiet day', () => {
    const smoke = entity('binary_sensor.smoke', 'off', { device_class: 'smoke' }, 10 * MINUTE_MS);
    const { all, q } = mount(<AlarmTile entityId="binary_sensor.smoke" />, [smoke], {
      history: {
        'binary_sensor.smoke': [
          { t: NOW - 5 * DAY_MS, s: 'off' },
          { t: NOW - 23 * HOUR_MS, s: 'unavailable' },
          { t: NOW - 10 * MINUTE_MS, s: 'off' },
        ],
      },
    });
    expect(all('.context-line').join()).not.toContain('No alarms');
    expect(q('.stats')).toBeNull();
    // It shows the hole instead.
    expect(q('.state-strip__run--gap')).not.toBeNull();
  });

  it('never says Clear about something that is not an alarm', () => {
    const pit = entity('sensor.pit', '8.2', { device_class: 'distance', unit_of_measurement: 'in' });
    const { container, q } = mount(<AlarmTile entityId="sensor.pit" label="Sump pump" />, [pit]);
    expect(container.textContent).not.toMatch(/clear/i);
    expect(q('[data-missing="needs-setup"]')?.textContent).toContain('Not an alarm');
    cleanup();
    // One that was saved with a word of its own goes by that.
    const guard = entity('alarm_control_panel.home', 'triggered');
    const own = mount(<AlarmTile entityId="alarm_control_panel.home" alarmWhen={'triggered' as 'on'} />, [
      guard,
    ]);
    expect(own.q('[data-missing]')).toBeNull();
  });

  it('lists the changes beside the week only when there are a few', () => {
    const leak = entity('binary_sensor.leak', 'on', { device_class: 'moisture' }, 2 * HOUR_MS);
    const once = mount(<AlarmTile entityId="binary_sensor.leak" />, [leak], {
      size: XL,
      history: {
        'binary_sensor.leak': [
          { t: NOW - 9 * DAY_MS, s: 'off' },
          { t: NOW - 2 * HOUR_MS, s: 'on' },
        ],
      },
    });
    expect(once.q('.state-days')).not.toBeNull();
    expect(once.q('.state-log__row')).toBeNull();
    // How long is in the header already.
    expect(once.all('.stat-cell')).toEqual(['Alarm, 24 h1time']);
    cleanup();
    const often = mount(<StatusTile entityId="binary_sensor.door" />, [door], {
      size: XL,
      history: { 'binary_sensor.door': day },
    });
    expect(often.container.querySelectorAll('.state-log__row')).toHaveLength(4);
  });

  it('still shows today in the last minute before midnight', () => {
    vi.setSystemTime(new Date(2026, 11, 24, 23, 59, 30).getTime());
    const { all, q } = mount(<StatusTile entityId="binary_sensor.door" />, [door], {
      size: T,
      history: { 'binary_sensor.door': [{ t: NOW - 9 * DAY_MS, s: 'off' }, ...day.slice(1)] },
    });
    expect(all('.state-days__name')).toEqual(['Fri', 'Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu']);
    expect((q('.is-today .state-strip__track') as HTMLElement).style.width).toBe('100%');
  });

  it('draws a day to scale, also today, whose track is not a whole day long', () => {
    const { q } = mount(<StatusTile entityId="binary_sensor.door" />, [door], {
      size: T,
      history: { 'binary_sensor.door': day },
    });
    // 20:48 of 24 hours, and the door opened at 15:47.
    const px = (selector: string, side: 'left' | 'width') =>
      parseFloat((q(selector) as HTMLElement).style[side]);
    expect(px('.is-today .state-strip__track', 'width')).toBeCloseTo((20.8 / 24) * 100, 0);
    expect(px('.is-today .state-strip__run--active', 'left')).toBeCloseTo((15.78 / 20.8) * 100, 0);
  });

  it('gives an alarm pane the type size of the status pane beside it', () => {
    const smoke = entity('binary_sensor.smoke', 'off', { device_class: 'smoke' });
    const leak = entity('binary_sensor.leak', 'on', { device_class: 'moisture' });
    const rung = (ui: ReactElement, e: HassEntity, size: [number, number]) => {
      const found = /hero-word--(\w+)/.exec(mount(ui, [e], { size }).q('.hero-word')!.className)![1];
      cleanup();
      return found;
    };
    for (const size of [S, [336, 216], T, L, XL, [242, 104], [242, 216]] as Array<[number, number]>) {
      const status = rung(<StatusTile entityId="binary_sensor.door" />, door, size);
      expect(rung(<AlarmTile entityId="binary_sensor.smoke" />, smoke, size), `clear ${size}`).toBe(status);
      expect(rung(<AlarmTile entityId="binary_sensor.leak" />, leak, size), `leak ${size}`).toBe(status);
    }
    // In half a phone they match each other: LEAK beside HIGH WATER, two equal alarms.
    const phone = [
      <AlarmTile entityId="binary_sensor.leak" />,
      <AlarmTile entityId="binary_sensor.leak" activeText="High water" />,
    ].map((ui) => rung(ui, leak, [175, 104]));
    expect(phone).toEqual(['min', 'min']);
  });

  it('looks the same open and closed in a pane with barely room for the strip', () => {
    const at = (state: string, w: number) => {
      const { q } = mount(
        <StatusTile entityId="binary_sensor.door" />,
        [entity('binary_sensor.door', state, { device_class: 'door' }, 2 * HOUR_MS)],
        { size: [w, 104], history: { 'binary_sensor.door': day.slice(0, state === 'off' ? 5 : 4) } },
      );
      const seen = `${/hero-word--\w+/.exec(q('.hero-word')!.className)![0]} ${q('.tile__micro') != null}`;
      cleanup();
      return seen;
    };
    for (const w of [270, 276, 300, 336]) expect(at('on', w), `${w}px`).toBe(at('off', w));
    expect(at('on', 336)).toBe('hero-word--short true');
  });

  it('has one mark for its alarm, in the body, and a name for it', () => {
    const leak = entity('binary_sensor.leak', 'on', { device_class: 'moisture' });
    const { container, q } = mount(<AlarmTile entityId="binary_sensor.leak" />, [leak]);
    expect(q('.tile__header .status-glyph')).toBeNull();
    expect(container.querySelectorAll('.annunciator')).toHaveLength(1);
    expect(q('.annunciator .sr-only')?.textContent).toBe('Alarm');
  });

  it('blinks again for a leak that came back while another tab was open', () => {
    const leak = (ageMs: number) => entity('binary_sensor.leak', 'on', { device_class: 'moisture' }, ageMs);
    const blinks = (ageMs: number) => {
      const { q } = mount(<AlarmTile entityId="binary_sensor.leak" />, [leak(ageMs)]);
      return q('.tile')!.classList.contains('is-blinking');
    };
    expect(blinks(5 * HOUR_MS)).toBe(true);
    act(() => vi.advanceTimersByTime(61_000));
    cleanup();
    expect(blinks(5 * HOUR_MS)).toBe(false);
    cleanup();
    expect(blinks(MINUTE_MS)).toBe(true);
  });

  it('claims nothing about the day when it only knows the last two hours', () => {
    const { q, text } = mount(<StatusTile entityId="binary_sensor.door" />, [door]);
    expect(text('.context-line')).toBe('Since 18:47');
    expect(q('.state-strip')).toBeNull();
    expect(q('.stats')).toBeNull();
  });

  it('uses the short words of an alarm in a phone half pane', () => {
    const leak = entity('binary_sensor.leak', 'on', { device_class: 'moisture' }, 12 * 60_000);
    expect(mount(<AlarmTile entityId="binary_sensor.leak" />, [leak]).text('.hero-word')).toBe(
      'Leak detected',
    );
    cleanup();
    const phone = mount(<AlarmTile entityId="binary_sensor.leak" />, [leak], { size: [175, 104] });
    expect(phone.text('.hero-word')).toBe('Leak');
    expect(phone.text('.context-line')).toBe('For 12 min');
  });

  it('says the words set on the pane', () => {
    const sump = entity('binary_sensor.sump', 'on', { device_class: 'moisture' });
    const { text } = mount(<AlarmTile entityId="binary_sensor.sump" activeText="High water" />, [sump]);
    expect(text('.hero-word')).toBe('High water');
  });
});

describe('NetworkTile', () => {
  const net = (state: string, attrs = {}) =>
    entity('sensor.net', state, { download_mbps: 940, upload_mbps: 38.4, ping_ms: 14, ...attrs });

  it('gives both speeds the same decimals and one unit', () => {
    const { container, text } = mount(<NetworkTile entityId="sensor.net" />, [net('online')]);
    expect([...container.querySelectorAll('.hero__num')].map((n) => n.textContent)).toEqual(['940', '38']);
    expect(container.querySelectorAll('.hero-parts .unit')).toHaveLength(1);
    expect(text('.context-line')).toContain('Ping 14 ms');
  });

  it("is a warning when the line is down, and does not show yesterday's speed as today's", () => {
    const { q, text } = mount(<NetworkTile entityId="sensor.net" />, [net('offline')]);
    expect(q('.tile--warn')).not.toBeNull();
    expect(text('.hero-word')).toBe('Offline');
    expect(q('.hero__num')).toBeNull();
  });

  it('is not a warning when nobody knows', () => {
    // It used to be a pulsing red OFFLINE.
    const { q } = mount(<NetworkTile entityId="sensor.net" />, [net('unavailable')]);
    expect(q('.tile--stale .missing-state')).not.toBeNull();
  });

  it('prefers the sensors to the attributes', () => {
    const { container } = mount(<NetworkTile entityId="sensor.net" downloadEntityId="sensor.down" />, [
      net('online'),
      entity('sensor.down', '512', { unit_of_measurement: 'Mbps' }),
    ]);
    expect(container.querySelector('.hero__num')?.textContent).toBe('512');
  });

  const rate = (id: string, state: string, unit: string) =>
    entity(id, state, { unit_of_measurement: unit, device_class: 'data_rate' });
  const pair = (
    <NetworkTile entityId="sensor.net" downloadEntityId="sensor.down" uploadEntityId="sensor.up" />
  );

  it('prints the unit the sensor reports, not Mbps', () => {
    const { text } = mount(<NetworkTile entityId="sensor.net" downloadEntityId="sensor.down" />, [
      entity('sensor.net', 'online'),
      rate('sensor.down', '117.5', 'MB/s'),
    ]);
    expect(text('.hero-parts')).toContain('MB/s');
    expect(text('.hero-parts')).not.toContain('Mbps');
  });

  it('brings two sensors to one unit, and prints both units when it cannot', () => {
    const both = mount(pair, [
      net('online'),
      rate('sensor.down', '940', 'Mbit/s'),
      rate('sensor.up', '38000', 'kbit/s'),
    ]);
    expect(both.all('.hero__num')).toEqual(['940', '38']);
    expect(both.all('.hero-parts .unit')).toEqual(['Mbit/s']);
    cleanup();
    const odd = mount(pair, [
      net('online'),
      rate('sensor.down', '940', 'Mbit/s'),
      rate('sensor.up', '7', 'widgets/s'),
    ]);
    expect(odd.all('.hero-parts .unit')).toEqual(['Mbit/s', 'widgets/s']);
  });

  it('prints the real peak of the day, not the peak of the averages', () => {
    const burst: RawPoint[] = [
      { t: NOW - 2 * DAY_MS, s: '5' },
      { t: NOW - 5 * HOUR_MS, s: '900' },
      { t: NOW - 5 * HOUR_MS + 5 * MINUTE_MS, s: '5' },
    ];
    const { all } = mount(
      pair,
      [net('online'), rate('sensor.down', '940', 'Mbps'), rate('sensor.up', '5', 'Mbps')],
      {
        history: { 'sensor.down': [{ t: NOW - 2 * DAY_MS, s: '940' }], 'sensor.up': burst },
      },
    );
    expect(all('.trend__peak')).toEqual(['940', '900']);
  });

  it('names both numbers for a screen reader without hiding them', () => {
    const { q, all } = mount(<NetworkTile entityId="sensor.net" />, [net('online')]);
    expect(q('.hero-parts [aria-label]')).toBeNull();
    expect(all('.hero-parts__part')).toEqual(['Download 940', 'Upload 38Mbps']);
  });

  it('keeps its numbers full size on a phone and moves the unit under them', () => {
    const { q, text } = mount(<NetworkTile entityId="sensor.net" />, [net('online')], { size: [175, 216] });
    expect(q('.hero-parts.hero--short')).not.toBeNull();
    expect(q('.hero-parts .unit')).toBeNull();
    expect(text('.context-line')).toBe('Mbps, ping 14 ms');
  });

  it('counts the outages, and says no figure twice', () => {
    const day: RawPoint[] = [
      { t: NOW - 3 * DAY_MS, s: 'online' },
      { t: NOW - 10 * HOUR_MS, s: 'offline' },
      { t: NOW - 4 * HOUR_MS, s: 'online' },
    ];
    const { all, q, text } = mount(
      <NetworkTile entityId="sensor.net" />,
      [entity('sensor.net', 'online', { download_mbps: 940, upload_mbps: 38, ping_ms: 14 }, 4 * HOUR_MS)],
      { history: { 'sensor.net': day }, size: XL },
    );
    expect(all('.stat-cell')).toEqual(['Uptime, 24 h75.0%', 'Outages1']);
    expect(text('.context-line')).toBe('Ping 14 ms, online for 4 h');
    expect(q('.state-days .state-strip__run--warn')).not.toBeNull();
  });

  it('draws no week of blank bars for a connection that never dropped', () => {
    const { all, q } = mount(<NetworkTile entityId="sensor.net" />, [net('online')], {
      history: { 'sensor.net': [{ t: NOW - 9 * DAY_MS, s: 'online' }] },
      size: T,
    });
    expect(q('.state-days, .tile__flex')).toBeNull();
    expect(all('.stat-cell')).toEqual(['Uptime, 24 h100%', 'OutagesNone']);
  });
});
