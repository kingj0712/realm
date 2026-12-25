import { act, cleanup, fireEvent, render, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetDecimalsCache } from '../../format/value';
import { HassProvider, HassStore } from '../../hass';
import { DAY_MS, HOUR_MS, MINUTE_MS, type RawPoint } from '../../hass/historySeries';
import { Pane } from '../../layout/PaneContext';
import type { HassEntity } from '../../types';
import { ApplianceTile } from './ApplianceTile';
import { BeehiveTile } from './BeehiveTile';
import { GeneratorTile } from './GeneratorTile';
import { HomelabTile } from './HomelabTile';
import { LaundryTile } from './LaundryTile';
import { NASTile } from './NASTile';
import { SpeedTestTile } from './SpeedTestTile';
import { StarlinkTile } from './StarlinkTile';
import { UDMTile } from './UDMTile';

// The panes for gear and machines, against a real store with a history of our own:
// what they say, and above all what they leave out when they do not know. Looks are
// in tests/panes.spec.ts, the layouts in homelab.test.ts and laundry.test.ts.
const NOW = new Date(2026, 11, 24, 20, 47).getTime();
const iso = (ageMs: number) => new Date(NOW - ageMs).toISOString();

function entity(id: string, state: string, attributes: Record<string, unknown> = {}, ageMs = 0): HassEntity {
  return {
    entity_id: id,
    state,
    attributes,
    last_changed: iso(ageMs),
    last_updated: iso(ageMs),
    context: { id: 'ctx', user_id: null, parent_id: null },
  };
}

type Size = [w: number, h: number];
const S: Size = [336, 104];
const M: Size = [336, 216];
const T: Size = [336, 328];
const L: Size = [680, 216];
const PHONE: Size = [175, 216];

interface Options {
  history?: Record<string, RawPoint[]>;
  size?: Size;
}

function mount(ui: ReactElement, entities: HassEntity[], { history = {}, size = M }: Options = {}) {
  const store = new HassStore(Object.fromEntries(entities.map((e) => [e.entity_id, e])));
  store.setEnv({ locale: { language: 'en', time_format: '24', number_format: 'comma_decimal' } });
  store.setHistoryProvider((id) => history[id] ?? []);
  const calls: Array<[string, unknown]> = [];
  store.setServiceHandler((domain, service, data) => void calls.push([`${domain}.${service}`, data]));
  const { container } = render(
    <HassProvider store={store}>
      <Pane initial={{ w: size[0], h: size[1] }}>{ui}</Pane>
    </HassProvider>,
  );
  const q = <E extends Element = HTMLElement>(selector: string) => container.querySelector<E>(selector);
  const clean = (n: Element | null) => (n?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const text = (selector: string) => clean(q(selector));
  const all = (selector: string) => [...container.querySelectorAll(selector)].map(clean);
  const set = (id: string, change: Partial<HassEntity>) => act(() => store.setEntity(id, change));
  return { q, text, all, container, store, calls, set, view: within(container) };
}

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

// A reading every six hours, oldest first.
const steady = (days: number, at: (daysAgo: number) => number): RawPoint[] =>
  Array.from({ length: days * 4 }, (_, i) => {
    const ago = days - i / 4;
    return { t: NOW - ago * DAY_MS, s: String(at(ago)) };
  });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  resetDecimalsCache();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('NASTile', () => {
  const nas = (state: string, attributes: Record<string, unknown> = {}) =>
    entity('sensor.nas', state, { unit_of_measurement: '%', ...attributes });
  const full = { total_tb: 24, used_tb: 10.1, read_mbps: 12.4, write_mbps: 5.7, connected_users: 3 };

  it('says how full it is and what is free', () => {
    const { text, all } = mount(<NASTile entityId="sensor.nas" />, [nas('42', full)]);
    expect(text('.ring .hero')).toBe('42%');
    expect(text('.ring .context-line')).toBe('13.9 TB free');
    expect(text('.tile__meta')).toBe('10.1 of 24 TB');
    expect(all('.stat-cell')).toEqual(['Read12.4MB/s', 'Write5.7MB/s', 'Users3']);
  });

  it('leaves out what the box does not report, and never prints "undefined"', () => {
    const { text, q, container } = mount(<NASTile entityId="sensor.nas" />, [nas('42')]);
    expect(text('.ring .context-line')).toBe('58% free');
    expect(q('.stats')).toBeNull();
    expect(q('.tile__meta')).toBeNull();
    expect(container.textContent).not.toMatch(/undefined|NaN|--/);
  });

  it('keeps the ring where it is when the month comes in', async () => {
    const store = new HassStore();
    let answer!: (points: RawPoint[]) => void;
    store.setLiveHistoryProvider(() => new Promise((resolve) => (answer = resolve)));
    store.syncFromLive({ 'sensor.nas': nas('42') });
    const { container } = render(
      <HassProvider store={store}>
        <Pane initial={{ w: L[0], h: L[1] }}>
          <NASTile entityId="sensor.nas" />
        </Pane>
      </HassProvider>,
    );
    await wait(0);
    const body = () => container.querySelector('.tile__body')!.className;
    const waiting = body();
    expect(waiting).toContain('has-flex');
    // Not "58% free" first and something else a moment later.
    expect(container.querySelector('.ring .context-line')?.textContent?.trim()).toBe('');
    answer(steady(30, (ago) => 42 - ago / 2));
    await wait(0);
    expect(container.querySelector('.trend')).not.toBeNull();
    expect(body()).toBe(waiting);
    // Without a capacity in TB the line has when it is full, and not the same number again.
    expect(container.querySelector('.ring .context-line')?.textContent).toBe('Full in ~4 months');
    expect(container.querySelector('.stats')).toBeNull();
  });

  it('is a warning from 85%, and never an alarm: nobody runs for a full disk', () => {
    const at = (state: string) => mount(<NASTile entityId="sensor.nas" />, [nas(state)]);
    expect(at('84').q('.tile--ok')).not.toBeNull();
    cleanup();
    expect(at('85').q('.tile--warn')).not.toBeNull();
    cleanup();
    expect(at('99').q('.tile--alarm')).toBeNull();
  });

  it('is not 0% when it is offline', () => {
    // It used to draw an empty ring with a green edge.
    const { q } = mount(<NASTile entityId="sensor.nas" />, [nas('unavailable', full)]);
    expect(q('.missing-state')).not.toBeNull();
    expect(q('.ring')).toBeNull();
  });

  it('says when it will be full only after it has seen it filling', () => {
    const at = (history: RawPoint[]) =>
      mount(<NASTile entityId="sensor.nas" />, [nas('42', full)], {
        history: { 'sensor.nas': history },
        size: L,
      }).all('.stat-cell');
    // Half a point a day, 58 to go.
    const filling = at(steady(30, (ago) => 42 - ago / 2));
    expect(filling[filling.length - 1]).toMatch(/^Full in~4months$/);
    cleanup();
    expect(at(steady(2, (ago) => 42 - ago / 2)).join()).not.toContain('Full in');
    cleanup();
    expect(at(steady(30, () => 42)).join()).not.toContain('Full in');
  });
});

describe('SpeedTestTile', () => {
  const test = (attributes: Record<string, unknown> = {}, state = 'idle') =>
    entity('sensor.st', state, {
      download: 942.1,
      upload: 35.8,
      ping: 16,
      last_run: iso(2 * HOUR_MS),
      ...attributes,
    });

  it('presses a button, calls what it is told to, and offers nothing it cannot do', () => {
    const run = (ui: ReactElement, id: string) => {
      const { calls, view } = mount(ui, [entity(id, 'unknown')]);
      const button = view.queryByRole('button', { name: /^Run test/ });
      if (button) fireEvent.click(button);
      cleanup();
      return calls;
    };
    expect(run(<SpeedTestTile entityId="button.st" />, 'button.st')).toEqual([['button.press', undefined]]);
    const service = { domain: 'script', service: 'speedtest' };
    expect(run(<SpeedTestTile entityId="sensor.st" runService={service} />, 'sensor.st')).toEqual([
      ['script.speedtest', undefined],
    ]);
    expect(run(<SpeedTestTile entityId="binary_sensor.st" />, 'binary_sensor.st')).toEqual([]);
  });

  it('is pending until the new result is in, and takes no second press meanwhile', async () => {
    const { q, text, set, calls, view } = mount(<SpeedTestTile entityId="sensor.st" />, [test()]);
    fireEvent.click(view.getByRole('button', { name: /^Run test/ }));
    expect(calls).toEqual([['homeassistant.update_entity', undefined]]);
    await wait(1100);
    expect(text('.tile__tag')).toBe('Pending');
    expect(q<HTMLButtonElement>('.btn')!.disabled).toBe(true);

    // Home Assistant says that it runs: the state word takes over.
    set('sensor.st', { state: 'running' });
    expect(q('.tile__tag')).toBeNull();
    expect(text('.tile__word')).toBe('Testing');
    expect(q('.btn.is-busy')).not.toBeNull();
    // The old numbers are not the line right now.
    expect(q('.hero-parts.hero--muted')).not.toBeNull();

    set('sensor.st', test({ download: 905, last_run: iso(0) }));
    expect(q('.tile.is-confirmed')).not.toBeNull();
    expect(text('.hero__num')).toBe('905');
    expect(q('.btn.is-busy')).toBeNull();
    await wait(700);
    expect(q('.tile.is-confirmed')).toBeNull();
  });

  it('says so when no result comes', async () => {
    const { text, q, view } = mount(<SpeedTestTile entityId="sensor.st" />, [test()]);
    fireEvent.click(view.getByRole('button', { name: /^Run test/ }));
    await wait(121_000);
    expect(text('.request-line--failed')).toContain('No response');
    expect(q('.btn.is-busy')).toBeNull();
  });

  it('uses the service set on the pane', () => {
    const { calls, view } = mount(
      <SpeedTestTile entityId="sensor.st" runService={{ domain: 'script', service: 'speedtest' }} />,
      [test()],
    );
    fireEvent.click(view.getByRole('button', { name: /^Run test/ }));
    expect(calls).toEqual([['script.speedtest', undefined]]);
  });

  it('tells its age in the line on a phone, where the header has no room for it', () => {
    const { text, all } = mount(<SpeedTestTile entityId="sensor.st" />, [test()], { size: PHONE });
    expect(text('.context-line')).toBe('Mbps, 2 h ago');
    expect(all('.tag-row')).toEqual(['Ping16ms']);
  });

  it('draws the results once there is a sensor with their history', () => {
    const sensors = [
      entity('sensor.d', '942', { unit_of_measurement: 'Mbps' }),
      entity('sensor.u', '36', { unit_of_measurement: 'Mbps' }),
    ];
    const history = { 'sensor.d': steady(7, () => 900), 'sensor.u': steady(7, () => 35) };
    const { q, all } = mount(
      <SpeedTestTile entityId="sensor.st" downloadEntityId="sensor.d" uploadEntityId="sensor.u" />,
      [test(), ...sensors],
      { history, size: T },
    );
    expect(q('.trend--mirror')).not.toBeNull();
    expect(q('.trend__foot')?.textContent).toContain('7 d');
    expect(all('.stat-cell')[0]).toMatch(/^Avg down/);
  });
});

describe('StarlinkTile', () => {
  const dish = (state: string, attributes: Record<string, unknown> = {}) =>
    entity('sensor.dish', state, {
      download_mbps: 187,
      upload_mbps: 18,
      ping_ms: 38,
      obstruction_pct: 1.2,
      uptime_pct: 99.4,
      ...attributes,
    });

  it('shows the speeds, the ping, and how much of the sky is blocked', () => {
    const { all, text } = mount(<StarlinkTile entityId="sensor.dish" />, [dish('online')], { size: S });
    expect(all('.hero__num')).toEqual(['187', '18']);
    expect(text('.context-line')).toBe('Ping 38 ms, 1.2% obstructed');
  });

  it('is a warning when the sky is blocked, and says that first', () => {
    const { q, text, all } = mount(<StarlinkTile entityId="sensor.dish" />, [
      dish('online', { obstruction_pct: 8.4 }),
    ]);
    expect(q('.tile--warn')).not.toBeNull();
    expect(text('.context-line')).toBe('8.4% obstructed, ping 38 ms');
    // Not again among the figures.
    expect(all('.tag-row').join()).not.toContain('Obstructed');
  });

  it('is down in any state but online, and says which', () => {
    const { q, text } = mount(<StarlinkTile entityId="sensor.dish" />, [dish('searching')]);
    expect(q('.tile--warn')).not.toBeNull();
    expect(text('.hero-word')).toBe('Searching');
    expect(q('.hero__num')).toBeNull();
  });

  it('is not down when nobody knows', () => {
    const { q } = mount(<StarlinkTile entityId="sensor.dish" />, [dish('unavailable')]);
    expect(q('.tile--stale .missing-state')).not.toBeNull();
  });
});

describe('UDMTile', () => {
  const udm = (attributes: Record<string, unknown>, state = 'online') =>
    entity('sensor.udm', state, {
      wan_status: 'connected',
      clients_count: 28,
      download_mbps: 124,
      upload_mbps: 8,
      uptime_days: 42,
      ...attributes,
    });

  it('counts its clients and its days', () => {
    const { text, all } = mount(<UDMTile entityId="sensor.udm" />, [udm({})], { size: S });
    expect(text('.context-line')).toBe('28 clients, up 42 d');
    expect(all('.hero__num')).toEqual(['124', '8']);
  });

  it('is down when the WAN is, while the box itself is fine', () => {
    const { q, text, container } = mount(<UDMTile entityId="sensor.udm" />, [
      udm({ wan_status: 'disconnected' }),
    ]);
    expect(q('.tile--warn')).not.toBeNull();
    expect(text('.hero-word')).toBe('WAN down');
    expect(text('.context-line')).toBe('28 clients');
    // "Uptime 42 d" next to WAN DOWN reads as the opposite.
    expect(container.textContent).not.toContain('42');
  });

  it('claims no outages from the history of the box', () => {
    const history = { 'sensor.udm': [{ t: NOW - 9 * DAY_MS, s: 'online' }] };
    const { container } = mount(<UDMTile entityId="sensor.udm" />, [udm({})], { history, size: T });
    expect(container.textContent).not.toMatch(/Outages/);
  });
});

describe('HomelabTile', () => {
  const load = (id: string, state: string) => entity(id, state, { unit_of_measurement: '%' });
  const host = (name: string, extra: Record<string, string> = {}) => ({
    name,
    cpuEntityId: `sensor.${name}_cpu`,
    memoryEntityId: `sensor.${name}_ram`,
    ...extra,
  });
  const loads = (name: string, cpu: string, ram: string) => [
    load(`sensor.${name}_cpu`, cpu),
    load(`sensor.${name}_ram`, ram),
  ];

  it('keeps the hosts in their order, whoever is busy', () => {
    const { all, text } = mount(<HomelabTile hosts={[host('ha'), host('nas'), host('docker')]} />, [
      ...loads('ha', '12', '40'),
      ...loads('nas', '88', '70'),
      ...loads('docker', '30', '50'),
    ]);
    expect(all('.host__name')).toEqual(['ha', 'nas', 'docker']);
    expect(text('.tile__meta')).toBe('3 hosts');
  });

  it('puts a host that is down first, with no meters at zero', () => {
    const { all, text, q } = mount(
      <HomelabTile hosts={[host('ha'), host('media', { statusEntityId: 'binary_sensor.media_up' })]} />,
      [
        ...loads('ha', '12', '40'),
        ...loads('media', 'unavailable', 'unavailable'),
        entity('binary_sensor.media_up', 'off', {}, 3 * HOUR_MS),
      ],
    );
    expect(all('.host__name')).toEqual(['media', 'ha']);
    expect(text('.host__state')).toBe('Offline3 h');
    expect(q('.tile--warn')).not.toBeNull();
    expect(text('.tile__meta')).toBe('1 of 2 down');
    expect(all('.host:first-child .meter')).toEqual([]);
  });

  it('is no warning when nobody hears a host that has no status sensor', () => {
    const { q, text } = mount(<HomelabTile hosts={[host('ha'), host('old')]} />, loads('ha', '12', '40'));
    expect(q('.tile--warn')).toBeNull();
    expect(text('.host__state')).toBe('No data');
    expect(text('.tile__meta')).toBe('1 of 2 silent');
  });

  it('shows a full disk also where there is only room for two meters', () => {
    const disk = { diskEntityId: 'sensor.nas_disk' };
    const { all, q } = mount(<HomelabTile hosts={[host('ha'), host('nas', disk), host('docker')]} />, [
      ...loads('ha', '12', '40'),
      ...loads('nas', '10', '70'),
      ...loads('docker', '30', '50'),
      load('sensor.nas_disk', '91'),
    ]);
    expect(q('.tile--warn')).not.toBeNull();
    // The one with news is the first, and the disk has taken the processor's place.
    expect(all('.host:first-child .meter__label')).toEqual(['RAM', 'Disk']);
  });

  it('reads an uptime as a boot time and as a number of days', () => {
    const hosts = [
      host('ha', { uptimeEntityId: 'sensor.boot' }),
      host('nas', { uptimeEntityId: 'sensor.days' }),
    ];
    const { all } = mount(
      <HomelabTile hosts={hosts} />,
      [
        ...loads('ha', '12', '40'),
        ...loads('nas', '10', '70'),
        entity('sensor.boot', iso(12 * DAY_MS + HOUR_MS)),
        entity('sensor.days', '96.4', { unit_of_measurement: 'd' }),
      ],
      { size: L },
    );
    expect(all('.host__meta')).toEqual(['up 12 d', 'up 96 d']);
  });

  it('says that an empty list is empty', () => {
    expect(mount(<HomelabTile hosts={[]} />, []).text('.missing-state')).toContain('No hosts');
  });
});

describe('GeneratorTile', () => {
  const gen = (state: string, attributes: Record<string, unknown> = {}, ageMs = 6 * DAY_MS) =>
    entity(
      'sensor.gen',
      state,
      { fuel_level: 78, last_run: iso(6 * DAY_MS), runtime_hours: 42.5, ...attributes },
      ageMs,
    );
  // Its weekly test, twenty minutes long.
  const weekly: RawPoint[] = [
    { t: NOW - 12 * DAY_MS, s: 'standby' },
    { t: NOW - 6 * DAY_MS - 20 * MINUTE_MS, s: 'exercising' },
    { t: NOW - 6 * DAY_MS, s: 'standby' },
  ];

  it('leads with its state, and says when it last ran', () => {
    const { text, all, q } = mount(<GeneratorTile entityId="sensor.gen" />, [gen('standby')], {
      history: { 'sensor.gen': weekly },
    });
    expect(text('.hero-word')).toBe('Standby');
    expect(text('.context-line')).toBe('Last ran 6 d ago');
    expect(q('.vessel')).not.toBeNull();
    expect(all('.tag-row')).toEqual(['Fuel78%', 'Engine hours42.5h', 'Ran, 7 d20min']);
  });

  it('does not say whether it ran in a week it has not seen', () => {
    const { container } = mount(<GeneratorTile entityId="sensor.gen" />, [gen('standby')], {
      history: { 'sensor.gen': [{ t: NOW - DAY_MS, s: 'standby' }] },
    });
    expect(container.textContent).not.toContain('Ran, 7 d');
  });

  it('is not a warning while it runs: that is what it is for', () => {
    const { q, text } = mount(<GeneratorTile entityId="sensor.gen" />, [gen('running', {}, 35 * MINUTE_MS)]);
    expect(q('.tile--info')).not.toBeNull();
    expect(text('.context-line')).toBe('Since 20:12');
  });

  it('is a warning on a fault, and on a tank to fill before the next outage', () => {
    expect(mount(<GeneratorTile entityId="sensor.gen" />, [gen('fault')]).q('.tile--warn')).not.toBeNull();
    cleanup();
    const low = mount(<GeneratorTile entityId="sensor.gen" />, [gen('standby', { fuel_level: 18 })], {
      size: S,
    });
    expect(low.q('.tile--warn')).not.toBeNull();
    expect(low.q('.meter__fill--warn')).not.toBeNull();
  });

  it('draws no empty tank when it does not report its fuel', () => {
    const { q, container } = mount(<GeneratorTile entityId="sensor.gen" />, [
      entity('sensor.gen', 'standby', {}),
    ]);
    expect(q('.vessel, .meter')).toBeNull();
    expect(container.textContent).not.toMatch(/--|NaN/);
  });
});

describe('BeehiveTile', () => {
  const scale = entity('sensor.w', '47.3', { unit_of_measurement: 'lb' });
  const temp = (state: string, unit = '\u00b0F') => entity('sensor.t', state, { unit_of_measurement: unit });
  const week = { 'sensor.w': steady(8, (ago) => 47.3 - ago * 0.4) };

  it('says what it gained in the week it knows', () => {
    const { text } = mount(<BeehiveTile weightEntityId="sensor.w" />, [scale], { history: week });
    expect(text('.hero')).toBe('47.3lb');
    expect(text('.context-line')).toBe('+2.8 lb in 7 d');
  });

  it('names the stretch when it knows less, and says nothing after an afternoon', () => {
    const at = (days: number) =>
      mount(<BeehiveTile weightEntityId="sensor.w" />, [scale], {
        history: { 'sensor.w': steady(days, (ago) => 47.3 - ago * 0.4) },
      }).text('.context-line');
    expect(at(3)).toBe('+1.2 lb in 3 d');
    cleanup();
    expect(at(1)).toBe('');
  });

  it('is quiet about warm brood, and never calls a hive healthy that has no thermometer', () => {
    const { q, container } = mount(
      <BeehiveTile weightEntityId="sensor.w" tempEntityId="sensor.t" />,
      [scale, temp('92')],
      { history: week },
    );
    expect(q('.tile--ok')).not.toBeNull();
    expect(container.textContent).not.toMatch(/healthy/i);
    cleanup();
    expect(mount(<BeehiveTile weightEntityId="sensor.w" />, [scale]).q('.tile--idle')).not.toBeNull();
  });

  it('is an advisory a little off the brood range, a warning far off, and never an alarm', () => {
    const at = (state: string, unit?: string) =>
      mount(<BeehiveTile weightEntityId="sensor.w" tempEntityId="sensor.t" />, [scale, temp(state, unit)]);
    const cool = at('88');
    expect(cool.q('.status-glyph--advisory')).not.toBeNull();
    expect(cool.text('.context-line')).toBe('Brood cool, 88 \u00b0F');
    cleanup();
    const cold = at('60');
    expect(cold.q('.tile--warn')).not.toBeNull();
    expect(cold.text('.context-line')).toBe('Brood cold, 60 \u00b0F');
    cleanup();
    // The usual range in the sensor's own unit: 34 degrees Celsius is a warm nest.
    expect(at('34', '\u00b0C').q('.tile--ok')).not.toBeNull();
  });

  it('checks nothing when told so, for a hive without brood in winter', () => {
    const { q, all } = mount(
      <BeehiveTile weightEntityId="sensor.w" tempEntityId="sensor.t" brood={{}} />,
      [scale, temp('41')],
      { history: week },
    );
    expect(q('.tile--idle')).not.toBeNull();
    expect(all('.tag-row')).toEqual(['Temp41\u00b0F']);
  });

  it('does not print NaN for a scale that is offline', () => {
    const { q, container } = mount(<BeehiveTile weightEntityId="sensor.w" />, [
      entity('sensor.w', 'unavailable'),
    ]);
    expect(q('.missing-state')).not.toBeNull();
    expect(container.textContent).not.toContain('NaN');
  });
});

describe('ApplianceTile', () => {
  const dish = (state: string, attributes: Record<string, unknown> = {}, ageMs = 58 * MINUTE_MS) =>
    entity('sensor.dish', state, attributes, ageMs);
  const running = dish('running', {
    cycle: 'Normal',
    completion_time: new Date(NOW + 32 * MINUTE_MS).toISOString(),
    power_w: 1400,
  });
  const started = {
    'sensor.dish': [
      { t: NOW - 3 * DAY_MS, s: 'idle' },
      { t: NOW - 58 * MINUTE_MS, s: 'running' },
    ],
  };

  it('leads with the time left, and says when it is done', () => {
    const { text, all, q } = mount(<ApplianceTile entityId="sensor.dish" />, [running], { history: started });
    expect(text('.ring .hero')).toBe('32');
    expect(text('.ring .unit')).toBe('min');
    expect(text('.ring .context-line')).toBe('Done 21:19');
    expect(text('.tile__word')).toBe('Running');
    expect(text('.tile__meta')).toBe('Normal');
    expect(all('.stat-cell')).toEqual(['Power1,400W', 'Running for58min']);
    // 58 of 90 minutes.
    expect(q<SVGCircleElement>('.dial__fill')!.style.strokeDasharray).toMatch(/^64/);
  });

  it('counts down by itself', async () => {
    const { text } = mount(<ApplianceTile entityId="sensor.dish" />, [running], { history: started });
    await wait(5 * MINUTE_MS + 20_000);
    expect(text('.ring .hero')).toBe('27');
  });

  it('draws no progress when it does not know when the program began', () => {
    const { q, text } = mount(<ApplianceTile entityId="sensor.dish" />, [running], {
      // The recorder starts in the middle of it.
      history: { 'sensor.dish': [{ t: NOW - 2 * HOUR_MS, s: 'running' }] },
    });
    expect(text('.ring .hero')).toBe('32');
    expect(q('.is-unmeasured')).not.toBeNull();
  });

  it('says how long it has been idle, not "0:00"', () => {
    const idle = dish('idle', { cycle: '\u2014', time_remaining: '0:00' }, 3 * HOUR_MS);
    const { text, q, container } = mount(<ApplianceTile entityId="sensor.dish" />, [idle]);
    expect(text('.hero-word')).toBe('Idle');
    expect(text('.context-line')).toBe('Since 17:47');
    expect(q('.ring')).toBeNull();
    expect(container.textContent).not.toMatch(/0:00|\u2014/);
  });

  it('shows the heat of an oven that has no end', () => {
    const { text } = mount(<ApplianceTile entityId="sensor.dish" />, [
      dish('preheating', { current_temp: 387, target_temp: 425, unit: '\u00b0F' }),
    ]);
    expect(text('.ring .hero')).toBe('387');
    expect(text('.ring .context-line')).toBe('Set to 425 \u00b0F');
  });

  it('shows the two temperatures of a fridge, and an open door as worth knowing', () => {
    const fridge = { fridge_temp: 38, freezer_temp: 0, unit: '\u00b0F', door_open: true };
    const { all, text, q } = mount(<ApplianceTile entityId="sensor.dish" />, [dish('cooling', fridge)]);
    expect(all('.hero__num')).toEqual(['38', '0']);
    expect(text('.context-line')).toBe('Door open');
    expect(q('.status-glyph--advisory')).not.toBeNull();
    expect(q('.tile--warn, .tile--alarm')).toBeNull();
  });

  it('keeps the switches that leave a part out', () => {
    const { container, q } = mount(
      <ApplianceTile entityId="sensor.dish" showCycle={false} showTimeRemaining={false} showPower={false} />,
      [running],
      { history: started },
    );
    expect(q('.ring')).toBeNull();
    expect(container.textContent).not.toMatch(/Normal|1,400|32/);
  });

  it('takes the end and the power from sensors of their own', () => {
    const { text, all } = mount(
      <ApplianceTile entityId="sensor.dish" finishEntityId="sensor.end" powerEntityId="sensor.power" />,
      [
        dish('running', { power_w: 1 }),
        entity('sensor.end', new Date(NOW + 20 * MINUTE_MS).toISOString()),
        entity('sensor.power', '1.24', { unit_of_measurement: 'kW' }),
      ],
      { history: started },
    );
    expect(text('.ring .hero')).toBe('20');
    expect(all('.stat-cell')[0]).toBe('Power1.2kW');
  });
});

describe('LaundryTile', () => {
  const machine = (
    id: string,
    state: string,
    attributes: Record<string, unknown> = {},
    ageMs = 22 * MINUTE_MS,
  ) => entity(id, state, attributes, ageMs);
  const pair = <LaundryTile washerEntityId="sensor.washer" dryerEntityId="sensor.dryer" />;
  const washing = machine('sensor.washer', 'running', {
    cycle: 'Heavy Duty',
    completion_time: new Date(NOW + 48 * MINUTE_MS).toISOString(),
  });

  it('turns the drum of the machine that runs, and only that one', () => {
    const { all, container } = mount(pair, [washing, machine('sensor.dryer', 'idle', {}, 3 * HOUR_MS)]);
    const drums = [...container.querySelectorAll('.drum')];
    expect(drums.map((d) => d.classList.contains('is-running'))).toEqual([true, false]);
    expect(all('.machine__name')).toEqual(['Washer', 'Dryer']);
    expect(all('.machine__left')).toEqual(['48min left']);
    expect(all('.machine__word')).toEqual(['Idle']);
    expect(all('.machine .context-line')).toEqual(['Done 21:35', 'Since 17:47']);
  });

  it('says that a machine is done, and warns about one that is stuck', () => {
    const { all, q } = mount(pair, [machine('sensor.washer', 'finished'), machine('sensor.dryer', 'error')]);
    expect(all('.machine__word')).toEqual(['Done', 'Error']);
    expect(q('.tile--warn')).not.toBeNull();
  });

  it('keeps the place of a machine it cannot find, and says so', () => {
    const { all, q } = mount(pair, [washing]);
    expect(all('.machine__word')).toEqual(['Not found']);
    expect(q('.drum.is-unknown')).not.toBeNull();
  });

  it('gives a house with one machine one drum', () => {
    const { all, container } = mount(
      <LaundryTile label="Washer" washerEntityId="sensor.washer" dryerEntityId="" />,
      [washing],
    );
    expect(container.querySelectorAll('.drum')).toHaveLength(1);
    // The pane is called that already.
    expect(all('.machine__name')).toEqual([]);
  });

  it('is a missing pane only when neither is there', () => {
    expect(mount(pair, []).q('.missing-state')).not.toBeNull();
  });

  it('prints the extra sensors where there is room, with their own words and units', () => {
    const { all } = mount(
      <LaundryTile
        washerEntityId="sensor.washer"
        dryerEntityId="sensor.dryer"
        washerExtras={[
          { label: 'Door', entityId: 'binary_sensor.door' },
          { label: 'Power', entityId: 'sensor.power' },
        ]}
      />,
      [
        washing,
        machine('sensor.dryer', 'idle'),
        entity('binary_sensor.door', 'off', { device_class: 'door' }),
        entity('sensor.power', '420', { unit_of_measurement: 'W' }),
      ],
      { size: L },
    );
    expect(all('.machine .tag-row')).toEqual(['DoorClosed', 'Power420W']);
  });
});
