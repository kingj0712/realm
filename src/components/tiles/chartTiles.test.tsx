import { act, cleanup, render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetDecimalsCache } from '../../format/value';
import { HassProvider, HassStore } from '../../hass';
import { HOUR_MS, MINUTE_MS, type RawPoint } from '../../hass/historySeries';
import { Pane } from '../../layout/PaneContext';
import type { HassEntity, HassEntityRegistryEntry } from '../../types';
import { BarTile } from './BarTile';
import { DonutTile } from './DonutTile';
import { EnergyFlowTile } from './EnergyFlowTile';
import { HVACScheduleTile } from './HVACScheduleTile';
import { HeatmapTile } from './HeatmapTile';
import { HistoryBarsTile } from './HistoryBarsTile';
import { PlotTile } from './PlotTile';
import { SparklineTile } from './SparklineTile';

// The chart panes against a store with a history of our own: what they say, and
// above all what they do not say when they do not know. ECharts draws into a box
// of no size here, so the plot itself is only checked in the browser.
const NOW = new Date(2026, 11, 24, 20, 47).getTime();
const DEG = '\u00b0F';

function entity(id: string, state: string, attributes: Record<string, unknown> = {}): HassEntity {
  const stamp = new Date(NOW - MINUTE_MS).toISOString();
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
const XL: Size = [680, 328];
const PHONE_S: Size = [175, 104];
const PHONE_M: Size = [175, 216];

function mount(
  ui: ReactElement,
  entities: HassEntity[],
  {
    history = {},
    size = M,
    entities: registry,
  }: {
    history?: Record<string, RawPoint[]>;
    size?: Size;
    entities?: Record<string, HassEntityRegistryEntry>;
  } = {},
) {
  const store = new HassStore(Object.fromEntries(entities.map((e) => [e.entity_id, e])));
  store.setEnv({
    locale: { language: 'en', time_format: '24', number_format: 'comma_decimal' },
    entities: registry,
  });
  store.setHistoryProvider((id) => history[id] ?? []);
  const { container } = render(
    <HassProvider store={store}>
      <Pane initial={{ w: size[0], h: size[1] }}>{ui}</Pane>
    </HassProvider>,
  );
  const q = (selector: string) => container.querySelector(selector);
  const text = (selector: string) => (q(selector)?.textContent ?? '').replace(/\s+/g, ' ');
  return { q, text, container };
}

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

const temp = entity('sensor.temp', '54', { unit_of_measurement: DEG, device_class: 'temperature' });
const day = { 'sensor.temp': hourly(30, (h) => (h === 5 ? 61 : h === 12 ? 42 : 50)) };
const thin = { 'sensor.temp': hourly(1, () => 50) };

describe('PlotTile', () => {
  it('names the window it draws and never prints a typed one', () => {
    const { text, container } = mount(<PlotTile entityId="sensor.temp" timeRange="60m" />, [temp], {
      history: day,
    });
    expect(text('.plot-chart__span')).toBe('24 h');
    expect(container.textContent).not.toMatch(/60m/i);
  });

  it('says how much there is when the recorder has less', () => {
    const six = { 'sensor.temp': hourly(6, () => 50) };
    expect(
      mount(<PlotTile entityId="sensor.temp" />, [temp], { history: six }).text('.plot-chart__span'),
    ).toBe('6 h');
  });

  it('keeps the high and low at every size, once', () => {
    for (const size of [S, M, L, XL, PHONE_M]) {
      const { container } = mount(<PlotTile entityId="sensor.temp" precision={0} />, [temp], {
        history: day,
        size,
      });
      expect(container.textContent!.match(/61/g), String(size)).toHaveLength(1);
      expect(container.textContent!.match(/42/g), String(size)).toHaveLength(1);
      cleanup();
    }
  });

  it('prints no figures from an hour of history', () => {
    for (const size of [M, L, XL]) {
      const { q } = mount(<PlotTile entityId="sensor.temp" />, [temp], { history: thin, size });
      expect(q('.stats')).toBeNull();
      expect(q('.context-line')).toBeNull();
      expect(q('.tile__meta')).toBeNull();
      cleanup();
    }
  });

  it('says a word as a word, with no empty chart under it', () => {
    const washer = entity('sensor.washer', 'running');
    const { text, q } = mount(<PlotTile entityId="sensor.washer" />, [washer]);
    expect(text('.hero-word')).toBe('Running');
    expect(q('.plot-chart')).toBeNull();
  });
});

describe('SparklineTile', () => {
  it('gives a phone pane its line in place of the words', () => {
    const phone = mount(<SparklineTile entityId="sensor.temp" />, [temp], { history: day, size: PHONE_S });
    expect(phone.q('.spark-under .trend__line')).not.toBeNull();
    expect(phone.q('.context-line')).toBeNull();
    cleanup();
    const desk = mount(<SparklineTile entityId="sensor.temp" />, [temp], { history: day, size: S });
    expect(desk.q('.spark-beside .trend__line')).not.toBeNull();
    expect(desk.text('.context-line')).toContain('in 24 h');
  });
});

describe('DonutTile', () => {
  const battery = (state: string) =>
    entity('sensor.ups', state, { unit_of_measurement: '%', device_class: 'battery' });

  it('does not take a battery that is offline or says a word for an empty one', () => {
    for (const state of ['unavailable', 'unknown', 'charging']) {
      const { q } = mount(<DonutTile entityId="sensor.ups" />, [battery(state)]);
      expect(q('.tile--alarm'), state).toBeNull();
      expect(q('.ring'), state).toBeNull();
      cleanup();
    }
  });

  it('is low at the limit, not only under it', () => {
    expect(mount(<DonutTile entityId="sensor.ups" />, [battery('25')]).q('.tile--warn')).not.toBeNull();
    cleanup();
    expect(mount(<DonutTile entityId="sensor.ups" />, [battery('10')]).q('.tile--alarm')).not.toBeNull();
    cleanup();
    expect(mount(<DonutTile entityId="sensor.ups" />, [battery('26')]).q('.dial__fill--ok')).not.toBeNull();
  });
});

describe('BarTile', () => {
  const sump = entity('sensor.sump', '15', { unit_of_measurement: 'in' });

  it('fills to the reading on its own scale, and is not green without a limit', () => {
    const { q, text } = mount(<BarTile entityId="sensor.sump" min={10} max={20} />, [sump], { size: S });
    expect((q('.level-strip__fill') as HTMLElement).style.width).toBe('50%');
    expect(q('.level-strip__fill--idle')).not.toBeNull();
    expect(text('.level-strip__labels')).toBe('1020');
  });

  it('prints the number of a mark where there is width for it', () => {
    const thresholds = { warn: { lt: 25 }, alarm: { lt: 10 } };
    const labels = (size: Size) => {
      const { container } = mount(
        <BarTile entityId="sensor.salt" min={0} max={100} thresholds={thresholds} />,
        [entity('sensor.salt', '22', { unit_of_measurement: '%' })],
        { size },
      );
      const found = [...container.querySelectorAll('.level-strip__labels > *')].map((n) => n.textContent);
      cleanup();
      return found.sort((a, b) => Number(a) - Number(b));
    };
    expect(labels(S)).toEqual(['0', '10', '25', '100']);
    // In half a phone the 10 would touch the 0.
    expect(labels([175, 104])).toEqual(['0', '25', '100']);
    // Of two that touch each other, the one it is past.
    const { container } = mount(
      <BarTile
        entityId="sensor.sump"
        min={0}
        max={20}
        thresholds={{ warn: { gt: 10 }, alarm: { gt: 12 } }}
      />,
      [sump],
      { size: [175, 104] },
    );
    expect(container.querySelector('.level-strip__labels')?.textContent).toContain('12');
  });

  it('marks its limits and turns with them', () => {
    const thresholds = { warn: { gt: 12 }, alarm: { gt: 18 } };
    const { q, container } = mount(
      <BarTile entityId="sensor.sump" min={0} max={20} thresholds={thresholds} />,
      [sump],
      { size: S },
    );
    expect(q('.level-strip__fill--warn')).not.toBeNull();
    expect(container.querySelectorAll('.level-strip__limit')).toHaveLength(2);
  });
});

describe('HistoryBarsTile and HeatmapTile', () => {
  const energy = entity('sensor.energy', '12', { unit_of_measurement: 'kWh', history_28d: [20, 40, 30, 12] });
  const meter = entity('sensor.meter', '4', { unit_of_measurement: 'kWh', state_class: 'total_increasing' });
  // Three days of a meter that starts over at midnight: 12, then 30, then 4 so far.
  const midnight = (daysAgo: number) => new Date(2026, 11, 24 - daysAgo).getTime();
  const counted: RawPoint[] = [
    { t: midnight(2), s: '0' },
    { t: midnight(2) + 10 * HOUR_MS, s: '12' },
    { t: midnight(1), s: '0' },
    { t: midnight(1) + 10 * HOUR_MS, s: '30' },
    { t: midnight(0), s: '0' },
    { t: NOW - 10 * HOUR_MS, s: '4' },
  ];

  it('draws a bar per day of the list, today last and marked', () => {
    const { container, text } = mount(
      <HistoryBarsTile entityId="sensor.energy" attributeKey="history_28d" />,
      [energy],
    );
    const bars = [...container.querySelectorAll('.day-bars__bar')];
    expect(bars).toHaveLength(4);
    expect(bars.map((b) => b.classList.contains('is-today'))).toEqual([false, false, false, true]);
    expect(text('.context-line')).toBe('Average 30.0 a day');
  });

  it('counts real days when the sensor has no list, and only the ones there are', () => {
    const { container } = mount(<HistoryBarsTile entityId="sensor.meter" bars={14} />, [meter], {
      history: { 'sensor.meter': counted },
      size: XL,
    });
    expect([...container.querySelectorAll('.day-bars__num')].map((n) => n.textContent)).toEqual([
      '12.0',
      '30.0',
      '4.0',
    ]);
    expect(container.textContent).toContain('Total, 3 d');
    expect(container.textContent).not.toContain('14 d');
  });

  it('writes small amounts with the decimals set in Home Assistant', () => {
    const gas = entity('sensor.gas', '0.42', {
      state_class: 'total_increasing',
      unit_of_measurement: 'CCF',
      history_28d: [0.38, 0.51, 0.42],
    });
    const { text, container } = mount(
      <HistoryBarsTile entityId="sensor.gas" attributeKey="history_28d" />,
      [gas],
      { entities: { 'sensor.gas': { entity_id: 'sensor.gas', display_precision: 2 } }, size: XL },
    );
    expect(text('.hero__num')).toBe('0.42');
    expect(text('.context-line')).toBe('Average 0.45 a day');
    expect(container.textContent).not.toMatch(/\b0\s*CCF/);
  });

  it('puts the same days in the calendar', () => {
    const { container, text } = mount(<HeatmapTile entityId="sensor.meter" />, [meter], {
      history: { 'sensor.meter': counted },
    });
    expect(container.querySelectorAll('.heatmap-tile__cell')).toHaveLength(3);
    expect(text('.tile__meta')).toBe('3 d');
  });

  it('writes every cell with as many decimals', () => {
    const cells = (history_28d: number[]) => {
      const sensor = entity('sensor.shed', '10.1', { unit_of_measurement: '\u00b0C', history_28d });
      const { container } = mount(<HeatmapTile entityId="sensor.shed" />, [sensor], { size: XL });
      const found = [...container.querySelectorAll('.heatmap-tile__cell b')].map((n) => n.textContent);
      cleanup();
      return found;
    };
    expect(cells([9.8, 10, 10.1])).toEqual(['9.8', '10.0', '10.1']);
    expect(cells([9, 10, 12])).toEqual(['9', '10', '12']);
  });

  it('says there are no days instead of drawing one bar of nothing', () => {
    const { q, text } = mount(<HistoryBarsTile entityId="sensor.meter" />, [meter]);
    expect(q('.day-bars')).toBeNull();
    expect(text('.missing-state')).toContain('No days recorded yet');
  });

  // The same two against a Home Assistant that takes its time.
  describe('on a real install', () => {
    const live = (rows: () => Promise<RawPoint[]>, house_zone?: string) => {
      const store = new HassStore();
      store.setLiveHistoryProvider(rows);
      store.setEnv({ locale: { language: 'en', house_zone } });
      store.syncFromLive({ [meter.entity_id]: { ...meter, attributes: { unit_of_measurement: 'kWh' } } });
      const { container } = render(
        <HassProvider store={store}>
          {[<HistoryBarsTile entityId={meter.entity_id} />, <HeatmapTile entityId={meter.entity_id} />].map(
            (tile, i) => (
              <Pane key={i} initial={{ w: L[0], h: L[1] }}>
                {tile}
              </Pane>
            ),
          )}
        </HassProvider>,
      );
      const all = (selector: string) => [...container.querySelectorAll(selector)];
      return { all, settle: () => act(() => vi.advanceTimersByTimeAsync(0)) };
    };

    it('shows the number while the days are on their way, and never that there are none', async () => {
      const { all, settle } = live(async () => counted);
      expect(all('.missing-state')).toEqual([]);
      expect(all('.hero__num')).toHaveLength(2);
      expect(all('.context-line, .day-bars__plot, .heat-grid__cells, .stats')).toEqual([]);
      // Their place is kept, or a long number beside them gets smaller when they come.
      expect(all('.tile__body').map((body) => body.classList.contains('has-flex'))).toEqual([true, true]);
      await settle();
      expect(all('.day-bars__bar')).toHaveLength(3);
      expect(all('.heatmap-tile__cell')).toHaveLength(3);
    });

    it('says once, in their place, that they are not to be had', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const { all, settle } = live(() => Promise.reject(new Error('500')));
      await settle();
      expect(all('.missing-state')).toEqual([]);
      expect(all('.context-line').map((line) => line.textContent)).toEqual([
        'History not available',
        'History not available',
      ]);
    });

    it('has the days of the house for somebody who looks from another zone', async () => {
      // 20:47 on Thursday here is 10:47 on Friday in Tokyo. Its Friday began at ten here.
      const tokyo = new Date(2026, 11, 24, 10).getTime();
      const rows = [
        { t: tokyo - 2 * 24 * HOUR_MS, s: '10' },
        { t: tokyo - 24 * HOUR_MS, s: '20' },
        { t: tokyo, s: '4' },
      ];
      const { all, settle } = live(async () => rows, 'Asia/Tokyo');
      await settle();
      const titles = all('.day-bars__col').map((col) => col.getAttribute('title'));
      expect(titles.map((title) => title?.replace(/\.0\s/, ' '))).toEqual([
        'Wed, Dec 23: 10 kWh',
        'Thu, Dec 24: 20 kWh',
        'Fri, Dec 25: 4 kWh so far',
      ]);
      expect(all('.day-bars__axis span').map((name) => name.textContent)).toEqual(['Wed', 'Thu', 'Fri']);
    });
  });
});

describe('HVACScheduleTile', () => {
  const plan = (attributes: Record<string, unknown> = {}) =>
    entity('sensor.plan', 'active', {
      schedule: [62, 62, 62, 62, 62, 62, 68, 70, 70, ...Array(8).fill(68), 70, 72, 72, 70, 68, 66, 64],
      ...attributes,
    });

  it('says the setpoint, until when, and what then, in the clock of the dashboard', () => {
    const { text } = mount(<HVACScheduleTile entityId="sensor.plan" />, [plan()]);
    expect(text('.hero__num')).toBe('70');
    expect(text('.context-line')).toBe('Until 21:00, then 68\u00b0');
  });

  it('lists the next changes where there is room, and says none of them twice', () => {
    const { text } = mount(<HVACScheduleTile entityId="sensor.plan" />, [plan()], { size: L });
    expect(text('.context-line')).toBe('Until 21:00');
    expect(text('.stats')).toBe('21:0068\u00b022:0066\u00b023:0064\u00b000:0062\u00b0');
  });

  it('obeys the hour a sensor reports', () => {
    const { text } = mount(<HVACScheduleTile entityId="sensor.plan" />, [plan({ current_hour: 7 })]);
    expect(text('.hero__num')).toBe('70');
    expect(text('.context-line')).toBe('Until 09:00, then 68\u00b0');
  });

  it('says so when there is no schedule', () => {
    const { text } = mount(<HVACScheduleTile entityId="sensor.temp" />, [temp]);
    expect(text('.missing-state')).toContain('No schedule');
  });
});

describe('EnergyFlowTile', () => {
  const power = (id: string, state: string, unit = 'kW') =>
    entity(id, state, { unit_of_measurement: unit, device_class: 'power' });
  const ids = {
    gridEntityId: 'sensor.grid',
    solarEntityId: 'sensor.solar',
    batteryEntityId: 'sensor.battery',
    homeEntityId: 'sensor.home',
  };
  const flow = (states: Record<string, [string, string?]>, size: Size = L) =>
    mount(
      <EnergyFlowTile {...ids} />,
      Object.entries(states).map(([id, [state, unit]]) => power(`sensor.${id}`, state, unit)),
      { size },
    );
  const words = (container: HTMLElement) =>
    [...container.querySelectorAll('.flow__node')].map((n) => n.textContent!.replace(/\s+/g, ' '));

  it('says home use and where it comes from, at every size', () => {
    const states: Record<string, [string]> = {
      grid: ['1.8'],
      solar: ['3.2'],
      battery: ['-0.5'],
      home: ['4.5'],
    };
    for (const size of [S, M, L, XL]) {
      const { text } = flow(states, size);
      expect(text('.hero__num')).toBe('4.5');
      expect(text('.context-line')).toBe('Home use, 64% solar, 36% grid');
      cleanup();
    }
  });

  it('says which way every source runs, in words and by its arrow', () => {
    const { container } = flow({ grid: ['-1.2'], solar: ['4'], battery: ['0.4'], home: ['3.2'] });
    expect(words(container)).toEqual([
      'Solar4.0kWProducing',
      'Grid1.2kWExporting',
      'Battery0.4kWDischarging',
    ]);
    expect(container.querySelectorAll('.flow__dash--out')).toHaveLength(1);
    expect(container.querySelectorAll('.flow__arrow')).toHaveLength(3);
  });

  it('writes watts and kilowatts in one unit', () => {
    const { container, text } = flow({ grid: ['800', 'W'], solar: ['3.2'], home: ['4000', 'W'] });
    expect(text('.hero')).toBe('4,000W');
    expect(words(container).slice(0, 2)).toEqual(['Solar3,200WProducing', 'Grid800WImporting']);
  });

  it('does not run a trickle, nor a source that is asleep, which is no zero either', () => {
    const { container, text } = flow({
      grid: ['1.8'],
      solar: ['unavailable'],
      battery: ['0.02'],
      home: ['1.8'],
    });
    expect(words(container)).toEqual(['SolarOffline', 'Grid1.8kWImporting', 'Battery0.0kWIdle']);
    expect(container.querySelectorAll('.flow__dash')).toHaveLength(1);
    expect(container.querySelectorAll('.flow__idle')).toHaveLength(2);
    // The grid covers the house, so nothing is missing from this.
    expect(text('.context-line')).toBe('Home use, all from the grid');
  });

  it('does not run the house on 0.6 kW of sun when the grid meter is offline', () => {
    for (const size of [S, M, L, XL]) {
      const { container, text } = flow(
        { grid: ['unavailable'], solar: ['0.6'], battery: ['0'], home: ['3.4'] },
        size,
      );
      expect(text('.context-line')).toBe('Home use');
      expect(container.querySelector('.mix-bar')).toBeNull();
      if (size === L || size === XL) expect(words(container)[1]).toBe('GridOffline');
      cleanup();
    }
    // Nor when every meter answers and most of the use has no source.
    expect(flow({ grid: ['0'], solar: ['0.6'], battery: ['0'], home: ['3.4'] }).text('.context-line')).toBe(
      'Home use',
    );
  });

  it('draws no house from nothing', () => {
    const { q } = flow({ grid: ['1.8'] });
    expect(q('.missing-state')).not.toBeNull();
    expect(q('.flow')).toBeNull();
  });
});
