import { useState, type FC, type PointerEvent } from 'react';
import { mdiWaterOutline } from '@mdi/js';
import type { ForecastHour } from '../../hass/live/forecast';
import { HOUR_MS, useHassEnv } from '../../hass';
import type { FormatLocale } from '../../format/locale';
import { formatClock, formatWeekday } from '../../format/time';
import { partsAt, viewZone } from '../../format/zone';
import { Icon } from '../Icon';
import { TEMPS_PX, hourAt, hourlyPlot, rainWord } from './hourly';
import { timeTicks, type TimeTick } from './plotAxis';
import { useSlotSize } from './useSlotSize';

interface HourlyChartProps {
  hours: readonly ForecastHour[];
  // Of the entity, for the least span of the scale.
  unit: string;
  now: number;
}

const X_PITCH = 58; // least distance between two hours, as in PlotChart
const NOW_PX = 44; // "Now" in the left corner, and air
const EDGE_PX = 18; // half an hour's name

const temp = (v: number) => `${Math.round(v)}\u00b0`;
const pct = (n: number) => `${n}%`;

// Midnight is the name of the day that begins there.
function nameOf(tick: TimeTick, locale: FormatLocale | undefined): string {
  const { hour, minute } = partsAt(tick.t, viewZone(locale));
  return hour === 0 && minute === 0 ? formatWeekday(tick.t, { locale }) : tick.text;
}

// The next 24 hours, for the window of the weather pane. Two plots on one time axis and
// not two scales on one plot: where a line in degrees crosses a bar in percent means
// nothing, and it asks to be read.
// Notes to self: the highest and the lowest are printed where they are on the line, and
// the best chance of rain on its bar. That is the scale. Everything in between is under
// the pointer.
export const HourlyChart: FC<HourlyChartProps> = ({ hours, unit, now }) => {
  const { locale } = useHassEnv();
  const [ref, size] = useSlotSize();
  const [pointed, setPointed] = useState<number | null>(null);
  const plot = hourlyPlot(hours, unit, now);
  const { start, end, hi, lo, bars, peak } = plot;
  const x = (t: number) => ((t - start) / (end - start)) * 100;
  const w = size?.w ?? 720;
  const ticks = timeTicks(start, end, Math.max(1, Math.floor(w / X_PITCH)), locale).filter(({ t }) => {
    const px = (x(t) / 100) * w;
    return px >= (plot.now ? NOW_PX : EDGE_PX) && px <= w - EDGE_PX;
  });
  const span = Math.round((end - start) / HOUR_MS);
  const title = plot.now ? `Next ${span} hours` : 'Hour by hour';
  const chance = rainWord(hours, unit);

  const at = pointed == null ? null : hourAt(hours, plot, pointed);
  const point = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    setPointed((e.clientX - box.left) / box.width);
  };
  const said = [
    title,
    lo ? `${temp(lo.value)} to ${temp(hi.value)}` : temp(hi.value),
    peak && `${chance.toLowerCase()} up to ${Math.round(peak.chance)}%`,
  ];

  return (
    <div className="hourly">
      <div className="hourly__title">{title}</div>
      <div className="hourly__well">
        <div
          ref={ref}
          className="hourly__plots"
          role="img"
          aria-label={said.filter(Boolean).join(', ')}
          onPointerMove={point}
          onPointerDown={point}
          onPointerLeave={() => setPointed(null)}
        >
          <div className="hourly__temps trend__plot" style={{ height: TEMPS_PX }}>
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
              <path className="trend__area" d={plot.area} />
              <path className="trend__line" d={plot.line} />
            </svg>
            {plot.now && (
              <span className="trend__dot" style={{ left: pct(plot.now.x), top: pct(plot.now.y) }} />
            )}
            <span className="hourly__num hourly__num--hi" style={{ left: pct(hi.x), top: pct(hi.y) }}>
              <span style={{ transform: `translateX(-${hi.x}%)` }}>{temp(hi.value)}</span>
            </span>
            {lo && (
              <span className="hourly__num hourly__num--lo" style={{ left: pct(lo.x), top: pct(lo.y) }}>
                <span style={{ transform: `translateX(-${lo.x}%)` }}>{temp(lo.value)}</span>
              </span>
            )}
          </div>
          {peak && (
            <div className="hourly__rain">
              <span className="hourly__name">
                <Icon path={mdiWaterOutline} size={12} />
                {chance}
              </span>
              <div className="hourly__bars">
                {bars.map((bar) => (
                  <span
                    key={bar.x}
                    className="hourly__bar"
                    style={{ left: pct(bar.x), width: pct(bar.w), height: pct(bar.chance) }}
                  />
                ))}
                <span
                  className="hourly__num hourly__num--hi"
                  style={{ left: pct(peak.x + peak.w / 2), top: pct(100 - peak.chance) }}
                >
                  <span style={{ transform: `translateX(-${peak.x + peak.w / 2}%)` }}>
                    {Math.round(peak.chance)}%
                  </span>
                </span>
              </div>
            </div>
          )}
          <div className="hourly__axis">
            {plot.now && <span className="is-now">Now</span>}
            {ticks.map((tick) => (
              <span key={tick.t} style={{ left: pct(x(tick.t)) }}>
                {nameOf(tick, locale)}
              </span>
            ))}
          </div>
          {at && (
            <div className="hourly__pointer" style={{ left: pct(x(at.t)) }}>
              <div className={`hourly__read${x(at.t) > 50 ? ' is-left' : ''}`}>
                <span className="hourly__when">{formatClock(at.t, { locale })}</span>
                {temp(at.temp)}
                {at.rain != null && <span className="hourly__chance">{Math.round(at.rain)}%</span>}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
