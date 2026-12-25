import { act, cleanup, fireEvent, render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetDecimalsCache } from '../../format/value';
import { HassProvider, HassStore } from '../../hass';
import { HOUR_MS, MINUTE_MS, type RawPoint } from '../../hass/historySeries';
import { Pane } from '../../layout/PaneContext';
import type { HassEntity } from '../../types';
import { HeatmapTile } from './HeatmapTile';
import { HistoryBarsTile } from './HistoryBarsTile';

// The two panes with a figure per day. What they say about a meter, a net meter, a reading
// and a list, and what they do not say while they do not know. The arithmetic is in
// dailyValues.test.ts, how it looks in tests/panes/charts.ts.
const NOW = new Date(2026, 11, 24, 16, 30).getTime();
const midnight = (daysAgo: number) => new Date(2026, 11, 24 - daysAgo).getTime();

function entity(id: string, state: string, attributes: Record<string, unknown> = {}): HassEntity {
  const stamp = new Date(Date.now() - MINUTE_MS).toISOString();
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
const PHONE_S: Size = [175, 104];

// A sample with a past, or with `live` a real one whose past comes when the test says so.
function mount(ui: ReactElement, sensor: HassEntity, past: RawPoint[], size = L) {
  const store = new HassStore({ [sensor.entity_id]: sensor });
  store.setEnv({ locale: { language: 'en', time_format: '24', number_format: 'comma_decimal' } });
  store.setHistoryProvider(() => past);
  return look(store, ui, size);
}
function look(store: HassStore, ui: ReactElement, size: Size) {
  const { container } = render(
    <HassProvider store={store}>
      <Pane initial={{ w: size[0], h: size[1] }}>{ui}</Pane>
    </HassProvider>,
  );
  const clean = (n: Element | null) => (n?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const all = (selector: string, root: ParentNode = container) =>
    [...root.querySelectorAll(selector)].map(clean);
  return {
    container,
    q: (selector: string) => container.querySelector(selector),
    text: (selector: string) => clean(container.querySelector(selector)),
    all,
    figures: () => all('.tag-row, .stat-cell'),
    // Its window is drawn outside the pane.
    open: () => {
      act(() => fireEvent.click(container.querySelector('.tile')!));
      return (selector: string) => all(`.tile-modal ${selector}`, document);
    },
  };
}

const KWH = { unit_of_measurement: 'kWh', device_class: 'energy' };
const bars = (id: string, more = {}) => <HistoryBarsTile entityId={id} label="Energy" {...more} />;
const map = (id: string) => <HeatmapTile entityId={id} label="Energy" />;

// A house that uses one kWh an hour, and two from six in the evening on: 30 a day. On the
// day with an oven it is twice that.
const OVEN = 3;
function usedBy(t: number): number {
  let sum = 0;
  for (let ago = 40; ago >= 0; ago -= 1) {
    const hours = Math.min(24, Math.max(0, (t - midnight(ago)) / HOUR_MS));
    sum += (hours + Math.max(0, hours - 18)) * (ago === OVEN ? 2 : 1);
  }
  return sum;
}
// A reading every so many minutes, the last one of a day a minute before midnight: what it
// has counted then belongs to that day.
const every = (minutes: number, days: number, read: (t: number) => number, until = NOW): RawPoint[] => {
  const points: RawPoint[] = [];
  for (let t = midnight(days) - MINUTE_MS; t <= until; t += minutes * MINUTE_MS)
    points.push({ t, s: read(t).toFixed(2) });
  return points;
};
const START = 12_000;
const lifetime = (t: number) => START + usedBy(t);
const sinceMidnight = (t: number) => {
  const d = new Date(t);
  return usedBy(t) - usedBy(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime());
};
const total = () =>
  entity('sensor.total', lifetime(Date.now()).toFixed(2), { ...KWH, state_class: 'total_increasing' });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  resetDecimalsCache();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('a meter', () => {
  it('leads with today, and has what it shows itself among the figures', () => {
    const { text, figures } = mount(bars('sensor.total'), total(), every(30, 20, lifetime));
    expect(text('.hero')).toBe('16.5kWh');
    expect(text('.tile__meta')).toBe('Today');
    // Yesterday, a week with the oven in it, and all of the pane.
    expect(figures()).toEqual(['Yesterday30.0', 'Last 7 d226.5', 'Total, 14 d436.5', 'Meter13,247']);
  });

  it('is compared with what the other days had by now, and not with whole days', () => {
    const { text } = mount(bars('sensor.total'), total(), every(30, 20, lifetime));
    // 16.5 on twelve days and 33 on one. A whole day has 30, and today looked like half of one.
    expect(text('.context-line')).toBe('Usually 17.8 by now');
  });

  it('says the same whether it starts over at midnight or never', () => {
    const daily = entity('sensor.daily', sinceMidnight(NOW).toFixed(2), {
      ...KWH,
      state_class: 'total_increasing',
    });
    const one = mount(map('sensor.daily'), daily, every(30, 20, sinceMidnight));
    const said = [one.text('.hero'), one.text('.context-line'), one.text('.tile__meta')];
    cleanup();
    const other = mount(map('sensor.total'), total(), every(30, 20, lifetime));
    expect([other.text('.hero'), other.text('.context-line'), other.text('.tile__meta')]).toEqual(said);
    expect(said).toEqual(['16.5kWh', 'Usually 17.3 by now', 'Today']);
    // Only the first has nothing else to show: its own number is today.
    expect(one.figures().some((f) => f.startsWith('Meter'))).toBe(false);
  });

  it('is compared with yesterday until the morning, and while there are few days', () => {
    vi.setSystemTime(midnight(0) + 5 * HOUR_MS);
    const early = mount(bars('sensor.total'), total(), every(30, 20, lifetime, Date.now()));
    expect(early.text('.hero')).toBe('5.0kWh');
    expect(early.text('.context-line')).toBe('Yesterday 30.0');
    // And not a second time under it.
    expect(early.figures()[0]).toMatch(/^Last 7 d/);
    cleanup();
    vi.setSystemTime(NOW);
    const young = mount(bars('sensor.total'), total(), every(30, 3, lifetime));
    expect(young.text('.context-line')).toBe('Yesterday 30.0');
  });

  it('checks today against its limits, and not the kilowatt hours of ten years', () => {
    const limits = { thresholds: { warn: { gt: 20 }, alarm: { gt: 40 } } };
    const calm = mount(bars('sensor.total', limits), total(), every(30, 20, lifetime));
    expect(calm.q('.tile--alarm, .tile--warn')).toBeNull();
    // The day with the oven went over it.
    expect(calm.container.querySelectorAll('.day-bars__bar--alarm')).toHaveLength(1);
    cleanup();
    const low = { thresholds: { warn: { gt: 10 } } };
    expect(
      mount(bars('sensor.total', low), total(), every(30, 20, lifetime)).q('.tile--warn'),
    ).not.toBeNull();
  });

  it('has the days of an inverter that is offline every night', () => {
    const sun = (t: number) => {
      const hour = new Date(t).getHours();
      return hour < 8 || hour >= 17 ? null : hour - 8;
    };
    const points = every(30, 20, () => 0).map(({ t }) => {
      const days = Math.floor((t - midnight(20)) / (24 * HOUR_MS) + 0.01);
      const at = sun(t);
      return { t, s: at == null ? 'unavailable' : String(500 + days * 9 + at) };
    });
    const sensor = entity('sensor.sun', points[points.length - 1].s, {
      ...KWH,
      state_class: 'total_increasing',
    });
    const { container, text } = mount(bars('sensor.sun'), sensor, points);
    expect(container.querySelectorAll('.day-bars__bar')).toHaveLength(14);
    expect(text('.context-line')).toMatch(/^Usually \d by now$/);
  });

  it('is a meter without a state_class as well, and not the average of its morning and evening', () => {
    const template = entity('sensor.daily', sinceMidnight(NOW).toFixed(2), KWH);
    const { text, figures } = mount(bars('sensor.daily'), template, every(30, 20, sinceMidnight));
    expect(text('.hero')).toBe('16.5kWh');
    expect(figures()[0]).toBe('Yesterday30.0');
  });

  it('writes a long number shorter, and never the one of the meter in its place', () => {
    // Millions of Wh on the meter, and a day of 1,237,057 mL in 96px.
    const thousand = (t: number) => usedBy(t) * 74_822;
    const sensor = entity('sensor.ml', String(Math.round(thousand(NOW) + 9e8)), {
      ...{ unit_of_measurement: 'mL', device_class: 'water', state_class: 'total_increasing' },
    });
    const past = every(30, 20, (t) => Math.round(thousand(t) + 9e8));
    expect(mount(bars('sensor.ml'), sensor, past).text('.hero__num')).toBe('1,237,057');
    cleanup();
    expect(mount(bars('sensor.ml'), sensor, past, [120, 104]).text('.hero__num')).toBe('1.24M');
  });

  it('says on half a phone, where the header has no room, that it is today', () => {
    const { text, q } = mount(bars('sensor.total'), total(), every(30, 20, lifetime), PHONE_S);
    expect(text('.hero')).toBe('16.5kWh today');
    expect(q('.spark-under')).not.toBeNull();
  });
});

describe('a net meter', () => {
  // Twenty by night, and the sun takes back thirty on every other day.
  const net = (t: number) => {
    const ago = Math.ceil((midnight(0) - t) / (24 * HOUR_MS) - 1e-9);
    const hours = (t - midnight(ago)) / HOUR_MS;
    let sum = 0;
    for (let d = 40; d > ago; d -= 1) sum += d % 2 ? -10 : 20;
    return sum + (hours / 24) * (ago % 2 ? -10 : 20);
  };
  const sensor = () => entity('sensor.net', net(NOW).toFixed(2), { ...KWH, state_class: 'total' });

  it('has a sign, a line at zero, and nothing that is usual', () => {
    const { text, all, q, figures } = mount(bars('sensor.net'), sensor(), every(30, 20, net));
    expect(text('.hero')).toBe('13.7kWh');
    // The true minus, and no average that lies on zero.
    expect(text('.context-line')).toBe('Yesterday \u221210.0');
    expect(q('.day-bars__zero')).not.toBeNull();
    expect(q('.day-bars__average')).toBeNull();
    expect(all('.day-bars__num.is-low')).toContain('\u221210');
    expect(figures().map((f) => f.replace(/[\d.,\u2212]+$/, ''))).toEqual([
      'Last 7 d',
      'Total, 14 d',
      'Meter',
    ]);
  });
});

describe('a reading', () => {
  const DEG = { unit_of_measurement: '\u00b0C', device_class: 'temperature', state_class: 'measurement' };
  // Two at six in the morning and eighteen twelve hours later, and frost three days ago.
  const warm = (t: number) => {
    const hour = new Date(t).getHours();
    return hour === 6 ? (t < midnight(2) && t > midnight(3) ? -4.2 : 2) : hour === 18 ? 18.4 : 10;
  };
  const shed = (state = '10') => entity('sensor.shed', state, DEG);

  it('has its own number, the low and high of today, and the real ones of the window', () => {
    const { text, figures, q } = mount(bars('sensor.shed'), shed(), every(60, 20, warm));
    expect(text('.hero')).toBe('10.0\u00b0C');
    expect(text('.context-line')).toBe('H 10.0 L 2.0 today');
    expect(q('.tile__meta')).toBeNull();
    expect(figures()).toEqual(['High18.4Dec 11', 'Low\u22124.2Dec 21', 'Average10.0']);
  });

  it('is a stretch from the lowest to the highest of each day, and no bar from zero', () => {
    const { container, q } = mount(bars('sensor.shed'), shed(), every(60, 20, warm));
    const [first] = container.querySelectorAll<HTMLElement>('.day-bars__bar');
    expect(first.classList).toContain('is-span');
    expect(parseFloat(first.style.bottom)).toBeGreaterThan(20);
    expect(q('.day-bars__mean')).not.toBeNull();
    // The average of all days is of no day.
    expect(q('.day-bars__average')).toBeNull();
  });

  it('says of the night before what it does not know of the day yet', () => {
    vi.setSystemTime(midnight(0) + HOUR_MS);
    const { text } = mount(bars('sensor.shed'), shed(), every(60, 20, warm, Date.now()));
    expect(text('.context-line')).toBe('H 18.4 L 2.0 yesterday');
  });

  it('says one fact once: no high, low and average that print the same', () => {
    const { figures, text } = mount(
      bars('sensor.shed'),
      shed(),
      every(60, 20, () => 10),
    );
    expect(figures()).toEqual([]);
    expect(text('.context-line')).toBe('');
  });
});

describe('the digits', () => {
  const list = (history_28d: (number | null)[], more: Record<string, unknown> = {}) =>
    entity('sensor.list', String(history_28d[history_28d.length - 1]), { ...KWH, history_28d, ...more });
  const printed = (days: number[], more?: Record<string, unknown>) => {
    const { all, text } = mount(map('sensor.list'), list(days, more), []);
    const found = { hero: text('.hero__num'), cells: all('.heatmap-tile__cell b').slice(0, 2) };
    cleanup();
    return found;
  };
  const week = (...first: number[]) => [...first, ...Array(8 - first.length).fill(first[0])];

  it('are as many as anybody can use, decided by the highest day', () => {
    expect(printed(week(240.06, 379.93))).toEqual({ hero: '240', cells: ['240', '380'] });
    expect(printed(week(12.41, 19.99))).toEqual({ hero: '12.4', cells: ['12', '20'] });
    expect(printed(week(6.02, 4.5))).toEqual({ hero: '6.02', cells: ['6.0', '4.5'] });
    expect(printed(week(0.54, 0.12))).toEqual({ hero: '0.54', cells: ['0.54', '0.12'] });
    expect(printed(week(22_433.2, 9000.3))).toEqual({ hero: '22,433', cells: ['22K', '9K'] });
    // Whole litres stay whole.
    expect(printed(week(6, 4))).toEqual({ hero: '6', cells: ['6', '4'] });
  });

  it('are never more than Home Assistant shows, which is a limit and not a wish', () => {
    const at = (days: number[], display_precision: number) => {
      const store = new HassStore({ 'sensor.list': list(days) });
      store.setEnv({
        locale: { language: 'en' },
        entities: { 'sensor.list': { entity_id: 'sensor.list', display_precision } },
      });
      const { text, all } = look(store, map('sensor.list'), L);
      const found = [text('.hero__num'), all('.heatmap-tile__cell b')[0]];
      cleanup();
      return found;
    };
    expect(at(week(12.41, 19.99), 2)).toEqual(['12.4', '12']);
    expect(at(week(6.02, 4.5), 1)).toEqual(['6.0', '6.0']);
    // It was 9.00 every day.
    expect(at(week(9, 8), 2)).toEqual(['9', '9']);
  });

  it('leave a day of nothing without a number', () => {
    const { all } = mount(map('sensor.list'), list([0, 0, 0.54, 0, 0, 0, 0, 0.2]), []);
    expect(all('.heatmap-tile__cell b')).toEqual(['0.54', '0.20']);
    expect(all('.heatmap-tile__cell')).toHaveLength(8);
  });

  it('are those the pane asks for, where it does', () => {
    const { text } = mount(
      bars('sensor.list', { attributeKey: 'history_28d', precision: 2 }),
      list(week(12.41, 20)),
      [],
    );
    expect(text('.hero__num')).toBe('12.41');
  });

  it('keep the few there are between 34.0 and 34.5 degrees, and none between 9 and 18', () => {
    const DEG = { unit_of_measurement: '\u00b0C', device_class: 'temperature' };
    expect(printed(week(34, 34.4), DEG).cells).toEqual(['34.0', '34.4']);
    expect(printed(week(9.3, 17.8), DEG).cells).toEqual(['9', '18']);
  });
});

describe('a list in an attribute', () => {
  const energy = (history_28d: unknown) => entity('sensor.energy', '12', { ...KWH, history_28d });

  it('has no hours, so it is compared with a day', () => {
    const { container, text } = mount(
      bars('sensor.energy', { attributeKey: 'history_28d' }),
      energy([20, 40, 30, 12]),
      [],
    );
    const drawn = [...container.querySelectorAll('.day-bars__bar')];
    expect(drawn.map((b) => b.classList.contains('is-today'))).toEqual([false, false, false, true]);
    expect(text('.hero')).toBe('12kWh');
    expect(text('.context-line')).toBe('Average 30 a day');
  });

  it('that is no list has no days, and says so', () => {
    // Each of these used to throw "series is not iterable" while rendering.
    for (const history of [5, 'abc', { a: 1 }, null, undefined, true]) {
      const { text, container } = mount(map('sensor.energy'), energy(history), []);
      expect(text('.missing-state__line'), String(history)).toBe('No days recorded yet');
      expect(container.querySelectorAll('.heatmap-tile__cell, .day-bars__bar')).toHaveLength(0);
      cleanup();
    }
  });
});

describe('the calendar map', () => {
  it('leaves gaps empty, and says from where to where its colors run', () => {
    const days = [22, null, 45, 'x', 30, 31, 32, 28, 4];
    const { text, container } = mount(
      map('sensor.x'),
      entity('sensor.x', '4', { ...KWH, history_28d: days }),
      [],
      M,
    );
    expect(container.querySelectorAll('.heatmap-tile__cell')).toHaveLength(9);
    expect(container.querySelectorAll('.heatmap-tile__cell--empty')).toHaveLength(2);
    // Not from the 4 of a day that has just begun.
    expect(text('.tile__meta')).toBe('22 to 45 in 9 d');
    cleanup();
    // A dry month begins at zero, and one that is the same every day has no scale.
    const at = (history_28d: number[]) => {
      const view = mount(map('sensor.x'), entity('sensor.x', '0', { ...KWH, history_28d }), [], M);
      const found = view.text('.tile__meta');
      cleanup();
      return found;
    };
    expect(at([0, 0, 0.54, 0, 0, 0, 0, 0])).toBe('0 to 0.54 in 8 d');
    expect(at([5, 5, 5, 5, 5, 5, 5, 2])).toBe('Today');
    // Where every cell has its number that goes without saying.
    const big = mount(map('sensor.x'), entity('sensor.x', '4', { ...KWH, history_28d: days }), []);
    expect(big.text('.tile__meta')).toBe('Today');
  });

  it('is bars for less than a week, and only the number for one day', () => {
    const three = mount(map('sensor.total'), total(), every(30, 2, lifetime));
    expect(three.container.querySelectorAll('.heatmap-tile__cell')).toHaveLength(0);
    expect(three.container.querySelectorAll('.day-bars__bar')).toHaveLength(3);
    cleanup();
    const one = mount(map('sensor.total'), total(), every(30, 0, lifetime));
    expect(one.text('.hero')).toBe('16.5kWh');
    expect(one.text('.tile__meta')).toBe('Today');
    expect(one.text('.context-line')).toBe('');
    expect(one.q('.day-bars, .heat-grid, .stats')).toBeNull();
  });

  it('has the names of a row that is not full over its days', () => {
    const days = Array.from({ length: 10 }, (_, i) => i + 20);
    const sensor = entity('sensor.x', '29', { ...KWH, history_28d: days });
    const { container } = mount(<HeatmapTile entityId="sensor.x" cols={14} />, sensor, []);
    const [name] = container.querySelectorAll<HTMLElement>('.heat-grid__names > span');
    const [cell] = container.querySelectorAll<HTMLElement>('.heatmap-tile__cell');
    expect(name.style.gridColumnStart).toBe('5');
    expect(cell.style.gridColumnStart).toBe('5');
  });
});

describe('the window', () => {
  it('has the days with their numbers, today by the hour, and what the pane has rounded', () => {
    const { open } = mount(bars('sensor.total'), total(), every(30, 20, lifetime), S);
    const inWindow = open();
    expect(inWindow('.tile-modal__pill')).toEqual(['16.5 kWh today']);
    expect(inWindow('.day-window__days .day-bars__bar')).toHaveLength(14);
    expect(inWindow('.stat-cell')).toEqual([
      'Today16.5',
      'Usually by now17.8',
      'Yesterday30.0',
      'Last 7 d226.5',
      'Total, 14 d436.5',
      'Meter13,246.5',
    ]);
    // Seventeen hours have begun, and every one of the day has its usual.
    expect(inWindow('.hour-bars .day-bars__bar')).toHaveLength(17);
    expect(inWindow('.day-bars__col > .hour-bars__usual')).toHaveLength(24);
    const titles = [...document.querySelectorAll('.hour-bars .day-bars__col')].map((n) =>
      n.getAttribute('title'),
    );
    // One an hour on twelve days, and two on one.
    expect(titles[9]).toBe('09:00: 1.0\u202fkWh, usually 1.1\u202fkWh');
    expect(titles[23]).toBe('23:00: usually 2.2\u202fkWh');
    expect(inWindow('.entity-history')).toEqual([]);
    expect(inWindow('.entity-detail__attrs')).toHaveLength(1);
  });

  it('has the calendar for the map, and the last day under the days of a reading', () => {
    const one = mount(map('sensor.total'), total(), every(30, 28, lifetime), M);
    expect(one.open()('.heatmap-tile__cell b').length).toBeGreaterThan(26);
    cleanup();
    const DEG = { unit_of_measurement: '\u00b0C', device_class: 'temperature' };
    const shed = entity('sensor.shed', '10', DEG);
    const two = mount(
      bars('sensor.shed'),
      shed,
      every(60, 20, (t) => new Date(t).getHours()),
    );
    const inWindow = two.open();
    expect(inWindow('.day-window__days .day-bars__bar')).toHaveLength(14);
    expect(inWindow('.entity-history .plot-chart')).toHaveLength(1);
    expect(inWindow('.hour-bars')).toEqual([]);
  });
});

// The same against a Home Assistant that takes its time.
describe('on a real install', () => {
  function live(sensor: HassEntity, rows: () => Promise<RawPoint[]>, house_zone?: string) {
    const store = new HassStore();
    store.setLiveHistoryProvider(rows);
    store.setEnv({ locale: { language: 'en', time_format: '24', house_zone } });
    store.syncFromLive({ [sensor.entity_id]: sensor });
    const both = (
      <>
        {bars(sensor.entity_id)}
        {map(sensor.entity_id)}
      </>
    );
    return { ...look(store, both, L), settle: () => act(() => vi.advanceTimersByTimeAsync(0)) };
  }

  it('keeps the place of the number and the days, and does not say the total meanwhile', async () => {
    const view = live(total(), async () => every(30, 20, lifetime));
    const { q, all, container, settle } = view;
    expect(q('.missing-state')).toBeNull();
    expect(all('.tile__primary')).toEqual(['', '']);
    expect(all('.context-line, .tile__meta, .day-bars__plot, .heat-grid__cells, .stats')).toEqual([]);
    expect(
      [...container.querySelectorAll('.tile__body')].map((b) => b.classList.contains('has-flex')),
    ).toEqual([true, true]);
    await settle();
    expect(all('.hero')).toEqual(['16.5kWh', '16.5kWh']);
    expect(container.querySelectorAll('.day-bars__bar')).toHaveLength(14);
  });

  it('has what the meter shows when it takes longer than a second, and says so', async () => {
    const { all } = live(total(), () => new Promise(() => {}));
    await act(() => vi.advanceTimersByTimeAsync(900));
    expect(all('.tile__primary')).toEqual(['', '']);
    await act(() => vi.advanceTimersByTimeAsync(200));
    expect(all('.hero')).toEqual(['13,247kWh', '13,247kWh']);
    expect(all('.tile__meta')).toEqual(['Meter', 'Meter']);
  });

  it('has the number at once when the meter says that it started over at midnight', () => {
    const utility = entity('sensor.daily', '16.53', {
      ...KWH,
      state_class: 'total',
      last_reset: new Date(midnight(0)).toISOString(),
    });
    const { all } = live(utility, () => new Promise(() => {}));
    expect(all('.hero')).toEqual(['16.5kWh', '16.5kWh']);
    expect(all('.tile__meta')).toEqual(['Today', 'Today']);
  });

  it('shows a reading at once, and its days when they come', () => {
    const shed = entity('sensor.shed', '10', { unit_of_measurement: '\u00b0C', state_class: 'measurement' });
    const { all } = live(shed, () => new Promise(() => {}));
    expect(all('.hero')).toEqual(['10.0\u00b0C', '10.0\u00b0C']);
  });

  it('has what the meter shows when it is refused, and calls it that', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { q, all, settle } = live(total(), () => Promise.reject(new Error('500')));
    await settle();
    expect(q('.missing-state')).toBeNull();
    expect(all('.hero')).toEqual(['13,247kWh', '13,247kWh']);
    expect(all('.tile__meta')).toEqual(['Meter', 'Meter']);
    expect(all('.context-line')).toEqual(['History not available', 'History not available']);
  });

  it('has the days of the house for somebody who looks from another zone', async () => {
    vi.setSystemTime(new Date(2026, 11, 24, 20, 47).getTime());
    // That is 10:47 on Friday in Tokyo. Its Friday began at ten here.
    const tokyo = new Date(2026, 11, 24, 10).getTime();
    const rows = [
      { t: tokyo - 49 * HOUR_MS, s: '100' },
      { t: tokyo - 40 * HOUR_MS, s: '110' },
      { t: tokyo - 10 * HOUR_MS, s: '130' },
      { t: tokyo + HOUR_MS, s: '134' },
    ];
    const meter = entity('sensor.meter', '134', { ...KWH, state_class: 'total_increasing' });
    const { container, settle } = live(meter, async () => rows, 'Asia/Tokyo');
    await settle();
    const first = container.querySelector('.day-bars')!;
    const titles = [...first.querySelectorAll('.day-bars__col')].map((col) => col.getAttribute('title'));
    expect(titles.map((title) => title?.replace(/\.0\s/, ' '))).toEqual([
      'Wed, Dec 23: 10 kWh',
      'Thu, Dec 24: 20 kWh',
      'Fri, Dec 25: 4 kWh so far',
    ]);
    const names = [...first.querySelectorAll('.day-bars__axis > span')].map((n) => n.textContent);
    expect(names).toEqual(['Wed', 'Thu', 'Fri']);
  });
});
