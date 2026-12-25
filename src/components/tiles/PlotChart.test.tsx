import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HassProvider, HassStore, type HistoryPoint } from '../../hass';
import { HOUR_MS, MINUTE_MS } from '../../hass/historySeries';
import type { Thresholds } from '../pane';
import { PlotChart } from './PlotChart';

// How the plot treats its chart: ECharts itself is only looked at in the browser.
const chart = vi.hoisted(() => ({
  setOption: vi.fn(),
  resize: vi.fn(),
  dispose: vi.fn(),
  getWidth: () => 600,
}));
vi.mock('echarts/core', () => ({ use: vi.fn(), init: vi.fn(() => chart) }));

const NOW = new Date(2026, 11, 24, 15, 0).getTime();
const points = (last: number): HistoryPoint[] =>
  Array.from({ length: 24 }, (_, i) => ({ t: NOW - (24 - i) * HOUR_MS, v: i === 23 ? last : 20 + i }));

const plot = (data: readonly HistoryPoint[], decimals = 1, thresholds?: Thresholds) => (
  <HassProvider store={store}>
    <PlotChart
      points={data}
      buckets={24}
      windowMs={24 * HOUR_MS}
      // New ones with every render, as a pane makes them.
      format={(v) => v.toFixed(decimals)}
      formatLimit={(v) => v.toFixed(decimals)}
      unit="W"
      thresholds={thresholds}
    />
  </HassProvider>
);
let store: HassStore;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW - 20 * MINUTE_MS);
  vi.clearAllMocks();
  store = new HassStore();
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(600);
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(200);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('changes the line of the chart it has, so the reading under the pointer stays', () => {
  const first = points(43);
  const { rerender } = render(plot(first));
  expect(chart.setOption).toHaveBeenCalledTimes(1);
  // The pane renders at every reading. Nothing to draw when the line is the same.
  rerender(plot(first));
  expect(chart.setOption).toHaveBeenCalledTimes(1);
  rerender(plot(points(50)));
  expect(chart.setOption).toHaveBeenCalledTimes(2);
  // notMerge starts the chart again, and with it the tooltip.
  expect(chart.setOption.mock.lastCall?.[1]).toEqual({ replaceMerge: ['series', 'visualMap'] });
  rerender(plot(points(50), 2));
  expect(chart.setOption.mock.calls.length).toBeGreaterThan(2);
});

it('writes the value under the pointer with the decimals of now', () => {
  const { rerender } = render(plot(points(43)));
  rerender(plot(points(43), 2));
  const { formatter } = chart.setOption.mock.calls[0][0].tooltip;
  expect(formatter([{ value: [NOW, 21.5] }])).toContain('21.50');
});

it('lets go of the chart when the pane goes', () => {
  const { unmount } = render(plot(points(43)));
  expect(chart.dispose).not.toHaveBeenCalled();
  act(() => unmount());
  expect(chart.dispose).toHaveBeenCalledTimes(1);
});

it('gives every color a beginning and an end, also with a single limit', () => {
  render(plot(points(43), 1, { warn: { gt: 30 } }));
  const { pieces } = chart.setOption.mock.calls[0][0].visualMap;
  expect(pieces).toHaveLength(2);
  for (const { gte, lt } of pieces) expect(Number.isFinite(gte) && Number.isFinite(lt)).toBe(true);
  expect(pieces[0].lt).toBe(30);
  expect(pieces[0].gte).toBeLessThan(0);
  expect(pieces[0].color).not.toBe(pieces[1].color);
});
