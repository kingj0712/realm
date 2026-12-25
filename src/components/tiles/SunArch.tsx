import type { FC } from 'react';
import { partsAt, viewZone } from '../../format/zone';
import { HOUR_MS, useHassEnv } from '../../hass';
import { sunArcFor, sunArcPath, sunArcPoint, type SunDay } from './sunArc';

interface SunArchProps {
  width: number;
  height: number;
  day: SunDay;
  // The hours of the day on the inside of the arc. Left out where they would be
  // closer than a few px.
  hours?: boolean;
}

// The way of the sun over the horizon, drawn 1:1 in px so its lines stay sharp.
// The part behind the sun is lit and the rest is track, like the fill of a gauge.
// At night there is no sun in it: the arc is what is to come.
export const SunArch: FC<SunArchProps> = ({ width, height, day, hours = false }) => {
  const { locale } = useHassEnv();
  const radius = width >= 200 ? 9 : 6;
  const arc = sunArcFor(width, height - 1, radius + 2);
  const sun = day.fraction == null ? null : sunArcPoint(arc, day.fraction);
  const ticks: Array<{ at: number; long: boolean }> = [];
  if (hours && day.rise != null && day.dayMs) {
    // Whole hours on the clock, not hours since sunrise. 6, 12 and 18 are longer.
    const zone = viewZone(locale);
    const { minute, second } = partsAt(day.rise, zone);
    const whole = day.rise - (minute * 60 + second) * 1000;
    for (let t = whole + HOUR_MS; t < day.rise + day.dayMs; t += HOUR_MS) {
      ticks.push({ at: (t - day.rise) / day.dayMs, long: partsAt(t, zone).hour % 6 === 0 });
    }
  }
  const cx = width / 2;
  return (
    <svg className="sun-arch" width={width} height={height} aria-hidden>
      <path className="sun-arch__way" d={sunArcPath(arc)} />
      {ticks.map(({ at, long }) => {
        const p = sunArcPoint(arc, at);
        // Toward the middle of the horizon, from just inside the line.
        const k = (px: number) => 1 - px / Math.hypot(p.x - cx, p.y - arc.horizonY);
        const from = k(5);
        const to = k(long ? 11 : 8);
        return (
          <line
            key={at}
            className="sun-arch__hour"
            x1={cx + (p.x - cx) * from}
            y1={arc.horizonY + (p.y - arc.horizonY) * from}
            x2={cx + (p.x - cx) * to}
            y2={arc.horizonY + (p.y - arc.horizonY) * to}
          />
        );
      })}
      {day.fraction != null && <path className="sun-arch__done" d={sunArcPath(arc, day.fraction)} />}
      <rect className="sun-arch__horizon" x="0" y={height - 1} width={width} height="1" />
      {sun && <circle className="sun-arch__sun" cx={sun.x} cy={sun.y} r={radius} />}
    </svg>
  );
};
