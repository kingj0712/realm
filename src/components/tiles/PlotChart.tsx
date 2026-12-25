import { useEffect, useLayoutEffect, useRef, useState, type FC } from 'react';
import * as echarts from 'echarts/core';
import { LineChart } from 'echarts/charts';
import {
  GridComponent,
  MarkAreaComponent,
  MarkLineComponent,
  TooltipComponent,
  VisualMapPiecewiseComponent,
} from 'echarts/components';
import { SVGRenderer } from 'echarts/renderers';
import { formatNumber, joinUnitText } from '../../format/value';
import { formatSince } from '../../format/time';
import { useHassEnv, type HistoryPoint } from '../../hass';
import { observeSize } from '../../layout/observeSize';
import { bandOf, evaluateThresholds, limitsOf, type Thresholds } from '../pane';
import { useMinute } from '../pane/clock';
import { coveredSpan, drawnSpan, labelsThatFit, trendScale, trendWindow } from '../pane/trend';
import { plotLine, plotSpread, timeTicks, valueTicks } from './plotAxis';

echarts.use([
  LineChart,
  GridComponent,
  TooltipComponent,
  MarkLineComponent,
  MarkAreaComponent,
  VisualMapPiecewiseComponent,
  SVGRenderer,
]);

interface PlotChartProps {
  // From useHistoryPoints(entityId, buckets, windowMs), same two numbers here.
  points: readonly HistoryPoint[];
  buckets: number;
  windowMs: number;
  // Reading.format and Reading.formatLimit.
  format: (value: number) => string;
  formatLimit: (value: number) => string;
  unit: string;
  thresholds?: Thresholds;
  minSpan?: number;
  // What is around it says how long the stretch is.
  named?: boolean;
}

// Chart text comes from the design tokens, read off the chart's own element at
// draw time. Notes to self: ECharts writes the family into each SVG text node
// as an inline style, so CSS cannot restyle it afterwards and a literal family
// name here would go stale the day the token changes (it named the retired
// readout face once already). No redraw when a web font arrives late: the SVG
// renderer's labels are real text nodes, so the browser repaints them itself,
// and the grid's margins are fixed px. (A second setOption would not re-measure
// anyway: zrender caches text widths per font string.) Tick labels use the display face at the 11px
// floor, because the mono is never set below 12px; the tooltip value is a live
// numeral, so it takes the mono.
// Double quotes become single quotes: the build minifier rewrites the family
// names in tokens.css with double quotes, and the tooltip puts the family
// inside a style="..." attribute, which a double quote would end early.
function readToken(el: Element, name: string, fallback: string): string {
  const value = getComputedStyle(el).getPropertyValue(name).trim().replace(/"/g, "'");
  return value || fallback;
}

const TICK_PX = 11;
const MIN_LEFT = 24; // the name of the window (24 h) stands in this corner
const DIGIT_PX = 6; // one digit of the display face at 11px, with air
const AXIS_H = 18; // the hours under the plot
const Y_PITCH = 24; // least distance between two lines
const TWO_LINES = 34; // px of plot from which there are two of them in any case
const PLOT_TOP = 6; // half of a number that stands on the top edge
const CORNER = 7; // px over the bottom edge that belong to the name of the window
const X_PITCH = 58; // least distance between two hours
const HOUR_HALF = 16; // half of a whole hour (12 PM). Minute ticks can be wider.

// How many lines and hours there is room for. Kept as one string, so a resize
// draws again only when the answer changes.
const roomFor = (w: number, h: number) =>
  `${Math.min(5, Math.max(h - AXIS_H - PLOT_TOP >= TWO_LINES ? 2 : 1, Math.floor((h - AXIS_H - PLOT_TOP) / Y_PITCH)))}|${Math.max(1, Math.floor(w / X_PITCH))}|${Math.round(h)}`;

// The chart you can read a value off: round numbers up the side, round hours
// under it, limits with their numbers, and the reading under the pointer.
// TrendSlot is the picture of a day, this is its ruler.
export const PlotChart: FC<PlotChartProps> = ({
  points,
  buckets,
  windowMs,
  format,
  formatLimit,
  unit,
  thresholds,
  minSpan = 0,
  named = false,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const [room, setRoom] = useState('');
  const { locale } = useHassEnv();
  const now = useMinute();
  const span = points.length > 1 && !named ? drawnSpan(points, now, windowMs, buckets) : '';
  // The two are made anew with every render of the pane. What they write is compared
  // instead, or every reading would draw the chart again for nothing.
  const writes = `${format(1.23456)}|${formatLimit(1.23456)}`;
  const write = useRef({ format, formatLimit });
  useEffect(() => {
    write.current = { format, formatLimit };
  });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Not before the box has a size: a chart started in a hidden pane stays 100px
    // wide until something else resizes it.
    const fit = (w: number, h: number) => {
      if (chartRef.current) chartRef.current.resize();
      else chartRef.current = echarts.init(el, null, { renderer: 'svg' });
      setRoom(roomFor(w, h));
    };
    if (el.clientWidth > 0 && el.clientHeight > 0) fit(el.clientWidth, el.clientHeight);
    const stop = observeSize(el, fit);
    return () => {
      stop();
      chartRef.current?.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    const chart = chartRef.current;
    const host = ref.current;
    if (!chart || !host || !room || points.length < 2) return;
    const { formatLimit } = write.current;
    const [lines, hours, height] = room.split('|').map(Number);

    const token = (name: string, fallback: string) => readToken(host, name, fallback);
    const displayFont = token('--font-display', 'sans-serif');
    const monoFont = token('--font-mono', 'monospace');
    const textTone = token('--on-surface', '#e2e8f0');
    // 11px text takes the brighter of the two quiet tones (variant, not muted).
    const tickTone = token('--on-surface-variant', '#b0bcd0');
    const lineTone = token('--line-required', '#6b7791');
    // The trace is the series color, and only the piece past a limit takes the
    // status color. Checked and fine is not green: beside a value pane of the same
    // sensor that drew one signal in two colors.
    const tones = {
      warn: token('--status-warn', '#f59e0b'),
      alarm: token('--status-alarm', '#f87171'),
      plain: token('--series-1', '#0ea5e9'),
    };

    // A recorder with ten days of a thirty day window gets a ten day axis.
    const full = trendWindow(now, windowMs, buckets);
    const start = full.end - coveredSpan(points, full);
    const { bucketMs } = full;
    const data = plotLine(points, bucketMs, now);
    const last = points[points.length - 1];
    const live = last.t + bucketMs >= now;

    // The real low and high of every stretch and not of the averages: the pane prints
    // them beside this chart, and a line that never reaches its own High is a riddle.
    const spread = plotSpread(points, bucketMs, now);
    const band = bandOf(thresholds);
    const y = trendScale({
      lo: Math.min(...points.map((p) => p.lo ?? p.v)),
      hi: Math.max(...points.map((p) => p.hi ?? p.v)),
      band,
      minSpan,
    });
    const plotH = height - AXIS_H - PLOT_TOP;
    const up = (v: number) => ((v - y.min) / (y.max - y.min)) * plotH;
    // Not in the bottom corner, which names the window.
    const marks = valueTicks(y.min + (CORNER / plotH) * (y.max - y.min), y.max, lines);
    const limits = limitsOf(thresholds).filter((l) => l.value > y.min && l.value < y.max);
    // Not where a limit already has a line and a number.
    const rungs = marks.values.filter((v) => limits.every((l) => Math.abs(up(l.value) - up(v)) > 5));
    const yText = (v: number) => formatNumber(v, marks.decimals, locale);
    const labeled = labelsThatFit(
      limits.map((l) => ({ ...l, at: 100 - (up(l.value) / plotH) * 100 })),
      plotH,
    );
    const widest = (texts: string[]) => Math.max(0, ...texts.map((t) => t.length)) * DIGIT_PX;
    const right = labeled.length > 0 ? widest(labeled.map((i) => formatLimit(limits[i].value))) + 8 : 4;
    const left = Math.max(MIN_LEFT, widest(rungs.map(yText)) + 10);
    // The left corner under the plot says the window, so an hour that would touch
    // it, or run out of the right edge, is left out.
    const width = chart.getWidth() - left - right;
    const xOf = (t: number) => ((t - start) / (now - start)) * width;
    // "90 min" can extend past the y-axis, and "12:30 PM" needs more room than "12 PM".
    const reserved = Math.max(0, span.length * DIGIT_PX + 8 - left);
    const ticks = timeTicks(start, now, hours, locale).filter(({ t, text }) => {
      const half = Math.max(HOUR_HALF, (text.length * DIGIT_PX) / 2);
      return xOf(t) > reserved + half && xOf(t) < width + right - half;
    });

    // One color per stretch between two limits. The status of a stretch is the
    // status of a reading in the middle of it.
    const cuts = [...new Set(limitsOf(thresholds).map((l) => l.value))].sort((a, b) => a - b);
    const pieces = [null, ...cuts].map((from, i) => {
      const to = cuts[i] ?? null;
      const inside = from == null ? to! - 1 : to == null ? from + 1 : (from + to) / 2;
      const verdict = evaluateThresholds(inside, thresholds);
      return {
        ...(from == null ? {} : { gte: from }),
        ...(to == null ? {} : { lt: to }),
        color: verdict === 'warn' || verdict === 'alarm' ? tones[verdict] : tones.plain,
      };
    });

    chart.setOption(
      {
        // Drawn at once: a trace that draws itself in again on every tab switch
        // is motion that means nothing.
        animation: false,
        grid: {
          left,
          right,
          top: PLOT_TOP,
          bottom: AXIS_H,
          outerBoundsMode: 'none',
        },
        tooltip: {
          trigger: 'axis',
          confine: true,
          transitionDuration: 0,
          backgroundColor: token('--bg-overlay', '#20242a'),
          borderColor: token('--line-control', 'rgba(255,255,255,0.12)'),
          borderWidth: 1,
          textStyle: { color: textTone, fontFamily: monoFont, fontSize: 12, fontWeight: 500 },
          padding: [4, 8],
          formatter: (params: { value: [number, number | null] }[]) => {
            const [t, v] = params[0].value;
            if (v == null) return '';
            // Label and unit in the display face at 11px, value in the mono at
            // 12px. The unit keeps its true case (kW stays kW).
            const quiet = `color:${tickTone};font:500 11px/16px ${displayFont}`;
            const read = `${write.current.format(v)}<span style="${quiet}">${joinUnitText('', unit)}</span>`;
            return `<div style="${quiet}">${formatSince(t, { locale })}</div><div>${read}</div>`;
          },
          axisPointer: { type: 'line', lineStyle: { color: lineTone, width: 1, type: 'solid' } },
        },
        xAxis: {
          type: 'value',
          min: start,
          max: now,
          axisLine: {
            onZero: false,
            lineStyle: { color: token('--line-control', 'rgba(255,255,255,0.12)') },
          },
          axisLabel: {
            customValues: ticks.map((k) => k.t),
            color: tickTone,
            fontFamily: displayFont,
            fontSize: TICK_PX,
            fontWeight: 500,
            margin: 5,
            hideOverlap: true,
            formatter: (t: number) => ticks.find((k) => k.t === t)?.text ?? '',
          },
          axisTick: { customValues: ticks.map((k) => k.t), length: 3 },
          splitLine: { show: false },
          axisPointer: { label: { show: false } },
        },
        yAxis: {
          type: 'value',
          min: y.min,
          max: y.max,
          axisLine: { show: false },
          // The grid lines follow the ticks, so these are both.
          axisTick: { show: false, customValues: rungs },
          axisLabel: {
            customValues: rungs,
            color: tickTone,
            fontFamily: displayFont,
            fontSize: TICK_PX,
            fontWeight: 500,
            margin: 6,
            formatter: yText,
          },
          splitLine: { lineStyle: { color: token('--line-edge', 'rgba(255,255,255,0.08)') } },
        },
        ...(cuts.length > 0 && {
          visualMap: { type: 'piecewise', show: false, seriesIndex: 0, dimension: 1, pieces },
        }),
        series: [
          {
            type: 'line',
            data,
            showSymbol: false,
            smooth: 0.2,
            smoothMonotone: 'x',
            // With limits the color is the visualMap's: one named here would win.
            lineStyle: cuts.length > 0 ? { width: 1.5 } : { width: 1.5, color: tones.plain },
            // The point under the pointer. The day's own color, not ECharts' purple.
            symbol: 'circle',
            symbolSize: 7,
            itemStyle: { color: tones.plain, borderWidth: 0 },
            emphasis: { scale: false },
            areaStyle: { color: token('--status-active-bg', 'rgba(14,165,233,0.12)'), opacity: 1 },
            markArea: band && {
              silent: true,
              itemStyle: { color: token('--ink-band-area', 'rgba(255,255,255,0.06)') },
              data: [
                [{ yAxis: Math.max(y.min, band.lo ?? y.min) }, { yAxis: Math.min(y.max, band.hi ?? y.max) }],
              ],
            },
            markLine: {
              silent: true,
              symbol: 'none',
              lineStyle: { type: 'solid', width: 1, color: lineTone },
              label: {
                position: 'end',
                distance: 6,
                color: tickTone,
                fontFamily: displayFont,
                fontSize: TICK_PX,
                fontWeight: 500,
              },
              data: limits.map((l, i) => ({
                yAxis: l.value,
                label: { show: labeled.includes(i), formatter: formatLimit(l.value) },
              })),
            },
          },
          // The dot at now. Its own series, so it stays white when the line turns.
          {
            type: 'line',
            data: live ? [[Math.min(now, last.t + bucketMs), last.v]] : [],
            symbol: 'circle',
            symbolSize: 6,
            silent: true,
            itemStyle: { color: textTone, borderColor: token('--bg-well', '#0a0c0f'), borderWidth: 1 },
            tooltip: { show: false },
            z: 5,
          },
          // From the lowest to the highest reading of every stretch, behind the line. A
          // pump that ran for five minutes is a tenth of itself in an average of
          // twenty-four, and here it is a spike. ECharts draws a band as a second area
          // that stands on an invisible first one.
          ...[spread.floor, spread.height].map((edge, i) => ({
            type: 'line' as const,
            data: edge,
            stack: 'spread',
            stackStrategy: 'all' as const,
            symbol: 'none',
            silent: true,
            smooth: 0.2,
            smoothMonotone: 'x' as const,
            lineStyle: { width: 0, opacity: 0 },
            areaStyle:
              i === 0
                ? { opacity: 0 }
                : { color: token('--status-active-bg-strong', 'rgba(14,165,233,0.24)'), opacity: 1 },
            tooltip: { show: false },
            z: 1,
          })),
        ],
      },
      // Only the line and its limits are put in place of the old ones, the rest is
      // merged. A chart that starts from nothing at every reading also forgets where
      // the pointer is, and the value somebody was reading off went out under it.
      { replaceMerge: ['series', 'visualMap'] },
    );
  }, [points, buckets, windowMs, writes, unit, thresholds, minSpan, locale, now, room, span]);

  return (
    <div className="plot-chart chart-first">
      <div ref={ref} className="plot-tile__chart" />
      {/* The stretch that is really drawn, not a name somebody typed. */}
      {span && <span className="plot-chart__span">{span}</span>}
    </div>
  );
};
