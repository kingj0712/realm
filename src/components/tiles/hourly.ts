// Geometry of the next 24 hours: temperature as a line, the chance of rain as bars under
// it, on one time axis. Pure, in percent of its two plots. HourlyChart.tsx draws it.
import type { ForecastHour } from '../../hass/live/forecast';
import { minSpanFor, trendScale } from '../pane/trend';

interface Point {
  x: number;
  y: number;
}
export interface Extreme extends Point {
  value: number;
}
export interface RainBar {
  x: number;
  w: number;
  chance: number;
}

export interface HourlyPlot {
  start: number;
  end: number;
  // Of the temperature, as svg paths in a box of 100 by 100.
  line: string;
  area: string;
  hi: Extreme;
  // Null when it is as warm all day.
  lo: Extreme | null;
  // Where the line is at now. Null when the hours begin later.
  now: Point | null;
  // Empty when nothing is expected, or when the service does not say.
  bars: RainBar[];
  // The highest of them, the first one of a tie.
  peak: RainBar | null;
}

// Px of the plot of the temperature, with a row over the line and one under it for the
// number that stands there. The tint goes on under that number: it ended in the middle of
// the digits once.
export const TEMPS_PX = 120;
const NUMBER = (16 / TEMPS_PX) * 100;

const r2 = (n: number) => Math.round(n * 100) / 100;
// A row of bars two pixels high says "no rain" in the most complicated way there is.
const RAIN_MIN = 10;

export function hourlyPlot(hours: readonly ForecastHour[], unit: string, now: number): HourlyPlot {
  const first = hours[0];
  const last = hours[hours.length - 1];
  const start = first.t;
  // The hour that ends the 24 is a point of the line. A forecast that stops earlier has a
  // last hour that takes its time.
  const end = last.t - start >= 24 * 3_600_000 ? last.t : last.t + last.ms;
  const x = (t: number) => r2(((t - start) / (end - start)) * 100);

  const temps = hours.map((h) => h.temp);
  const [low, high] = [Math.min(...temps), Math.max(...temps)];
  const scale = trendScale({ lo: low, hi: high, minSpan: minSpanFor(unit, high) });
  const y = (v: number) =>
    r2(100 - NUMBER - ((v - scale.min) / (scale.max - scale.min)) * (100 - 2 * NUMBER));
  const points = hours.map((h) => ({ x: x(h.t), y: y(h.temp) }));
  // A forecast that stops holds its last number to the end of that hour.
  if (points[points.length - 1].x < 100) points.push({ x: 100, y: points[points.length - 1].y });
  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`).join('');
  const extreme = (value: number): Extreme => {
    const i = temps.indexOf(value);
    return { ...points[i], value };
  };

  const share = (now - first.t) / (hours[1].t - first.t);
  const bars = hours
    .filter((h) => h.t < end && h.rain != null && h.rain > 0)
    .map((h) => ({
      x: x(h.t),
      w: r2(x(Math.min(end, h.t + h.ms)) - x(h.t)),
      chance: Math.min(100, h.rain!),
    }));
  const most = Math.max(0, ...bars.map((b) => b.chance));
  return {
    start,
    end,
    line,
    area: `${line}L100,100L0,100Z`,
    hi: extreme(high),
    lo: Math.round(low) === Math.round(high) ? null : extreme(low),
    now:
      share < 0 ? null : { x: x(now), y: y(first.temp + (hours[1].temp - first.temp) * Math.min(1, share)) },
    bars: most >= RAIN_MIN ? bars : [],
    peak: most >= RAIN_MIN ? bars.find((b) => b.chance === most)! : null,
  };
}

// "Chance of rain" at 23 below is one of those things a machine says. Home Assistant has
// one number for all that falls, and the thermometer knows which it is.
export function rainWord(hours: readonly ForecastHour[], unit: string): string {
  const freezing = unit.includes('F') ? 32 : 0;
  const temps = hours.filter((h) => (h.rain ?? 0) >= RAIN_MIN).map((h) => h.temp);
  if (temps.every((t) => t > freezing)) return 'Chance of rain';
  return temps.every((t) => t <= freezing) ? 'Chance of snow' : 'Chance of rain or snow';
}

// The hour under the pointer, `share` of the way along the axis.
export function hourAt(hours: readonly ForecastHour[], plot: HourlyPlot, share: number): ForecastHour {
  const t = plot.start + Math.min(1, Math.max(0, share)) * (plot.end - plot.start);
  return [...hours].reverse().find((h) => h.t <= t) ?? hours[0];
}
