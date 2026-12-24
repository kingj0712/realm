import type { FC, ReactNode } from 'react';
import { useEffect, useRef } from 'react';
import * as echarts from 'echarts/core';
import { LineChart } from 'echarts/charts';
import { GridComponent, TooltipComponent, MarkLineComponent } from 'echarts/components';
import { SVGRenderer } from 'echarts/renderers';
import { BaseTile, type TileStatus } from './BaseTile';
import { useEntity, useHistory } from '../../hass';
import { unitClass } from '../../format/value';

echarts.use([LineChart, GridComponent, TooltipComponent, MarkLineComponent, SVGRenderer]);

interface PlotTileProps {
  entityId: string;
  label?: string;
  icon?: ReactNode;
  precision?: number;
  points?: number;
  timeRange?: string;
  thresholds?: {
    warn?: { lt?: number; gt?: number };
    alarm?: { lt?: number; gt?: number };
  };
}

function evaluateStatus(value: number, t?: PlotTileProps['thresholds']): TileStatus {
  if (!t) return 'ok';
  if (t.alarm) {
    if (t.alarm.lt != null && value < t.alarm.lt) return 'alarm';
    if (t.alarm.gt != null && value > t.alarm.gt) return 'alarm';
  }
  if (t.warn) {
    if (t.warn.lt != null && value < t.warn.lt) return 'warn';
    if (t.warn.gt != null && value > t.warn.gt) return 'warn';
  }
  return 'ok';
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

// The trace is the series color unless the reading is past a limit. Checked and
// fine is not green: beside a value pane of the same sensor that drew one signal
// in two colors.
const TRACE_TOKEN: Partial<Record<TileStatus, string>> = {
  warn: '--status-warn',
  alarm: '--status-alarm',
  stale: '--status-stale',
};

// ECharts-backed plot. Interactive crosshair + value tooltip on hover.
export const PlotTile: FC<PlotTileProps> = ({
  entityId,
  label,
  icon,
  precision = 1,
  points = 60,
  timeRange = '60m',
  thresholds,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const entity = useEntity(entityId);
  const history = useHistory(entityId, points);
  const friendly = label ?? (entity?.attributes.friendly_name as string | undefined) ?? entityId;

  // Init once on mount. Resize observer keeps the chart aligned to its container.
  useEffect(() => {
    if (!ref.current) return;
    const chart = echarts.init(ref.current, null, { renderer: 'svg' });
    chartRef.current = chart;
    const ro = new ResizeObserver(() => chart.resize());
    ro.observe(ref.current);
    return () => {
      ro.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
  }, []);

  // Re-set options when data or formatting changes.
  useEffect(() => {
    const chart = chartRef.current;
    const host = ref.current;
    if (!chart || !host || history.length < 2) return;

    const displayFont = readToken(host, '--font-display', 'sans-serif');
    const monoFont = readToken(host, '--font-mono', 'monospace');
    const textTone = readToken(host, '--on-surface', '#e2e8f0');
    // 11px text takes the brighter of the two quiet tones (variant, not muted).
    const tickTone = readToken(host, '--on-surface-variant', '#b0bcd0');

    const cur = entity ? parseFloat(entity.state) : NaN;
    const unit = (entity?.attributes.unit_of_measurement as string | undefined) ?? '';
    const status: TileStatus = Number.isFinite(cur) ? evaluateStatus(cur, thresholds) : 'idle';
    const color = readToken(host, TRACE_TOKEN[status] ?? '--series-1', '#0ea5e9');

    chart.setOption({
      animation: true,
      animationDuration: 300,
      grid: { left: 38, right: 8, top: 10, bottom: 22 },
      tooltip: {
        trigger: 'axis',
        backgroundColor: 'rgba(26,29,34,0.95)',
        borderColor: 'rgba(255,255,255,0.10)',
        borderWidth: 1,
        textStyle: { color: textTone, fontFamily: monoFont, fontSize: 12, fontWeight: 500 },
        padding: [4, 8],
        formatter: (params: { value: number; dataIndex: number }[]) => {
          const p = params[0];
          const tFromNow = history.length - 1 - p.dataIndex;
          // Label and unit in the display face at 11px, value in the mono at 12px.
          // The unit keeps its true case (kW stays kW).
          const quiet = `color:${tickTone};font:500 11px/16px ${displayFont}`;
          return `<div style="${quiet}">T-${tFromNow}</div><div>${p.value.toFixed(precision)} <span style="${quiet}">${unit}</span></div>`;
        },
        axisPointer: {
          type: 'line',
          lineStyle: { color: 'rgba(255,255,255,0.25)', width: 1, type: 'solid' },
          label: { show: false },
        },
      },
      xAxis: {
        type: 'category',
        data: history.map((_, i) => i),
        axisLine: { lineStyle: { color: 'rgba(255,255,255,0.10)' } },
        axisLabel: { show: false },
        axisTick: { show: false },
        boundaryGap: false,
      },
      yAxis: {
        type: 'value',
        scale: true,
        axisLine: { lineStyle: { color: 'rgba(255,255,255,0.10)' } },
        axisLabel: {
          color: tickTone,
          fontFamily: displayFont,
          fontSize: 11,
          fontWeight: 500,
          formatter: (v: number) => v.toFixed(precision),
        },
        axisTick: { show: false },
        splitLine: { lineStyle: { color: 'rgba(255,255,255,0.04)' } },
      },
      series: [
        {
          type: 'line',
          data: history,
          showSymbol: false,
          smooth: 0.2,
          lineStyle: { width: 1.6, color },
          areaStyle: { color: `${color}1f` },
        },
      ],
    });
  }, [history, entity, precision, thresholds]);

  if (!entity) {
    return (
      <BaseTile label={friendly} status="stale" icon={icon} pill="unavail">
        <div className="plot-tile">n/a</div>
      </BaseTile>
    );
  }

  const unit = (entity.attributes.unit_of_measurement as string | undefined) ?? '';
  const cur = parseFloat(entity.state);
  const status: TileStatus = Number.isFinite(cur) ? evaluateStatus(cur, thresholds) : 'idle';
  const display = Number.isFinite(cur) ? cur.toFixed(precision) : entity.state;

  return (
    <BaseTile label={friendly} status={status} icon={icon}>
      <div className="plot-tile">
        <div className="plot-tile__head">
          <span className="plot-tile__num">{display}</span>
          {unit && <span className={unitClass('plot-tile__unit', unit)}>{unit}</span>}
          <span className="plot-tile__range">{timeRange}</span>
        </div>
        <div ref={ref} className="plot-tile__chart" />
      </div>
    </BaseTile>
  );
};
