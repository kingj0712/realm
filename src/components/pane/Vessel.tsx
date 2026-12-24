import { useId, type FC } from 'react';
import type { Limit } from './thresholds';

interface VesselProps {
  // 0 to 100.
  level: number;
  // 'normal' is the commodity itself, always sky. Amber and red only once the
  // level is past the limit.
  tone: 'normal' | 'warn' | 'alarm';
  limits: readonly Limit[];
  height: number;
  // 'fine' adds the 10% ticks (tall panes). 'slim' is a phone half pane: no
  // scale on the left, so there is room for the numbers of the limits.
  detail: 'plain' | 'fine' | 'slim';
}

// The scale: 8px ticks and 2px of air, so it starts on the pane's left edge.
const GUTTER = 10;
const WALL = 2;
const GAP = 1;

// A tank as a sight glass (spec 7.4.1): a scale on its left, the low levels
// marked on its right, a meniscus on the liquid, and a hatched zone nobody
// should let it fall into. Drawn 1:1 in px, so a 2px wall is 2px at every size
// and the lines stay sharp.
export const Vessel: FC<VesselProps> = ({ level, tone, limits, height, detail }) => {
  // useId puts characters in its ids that url(#...) does not take.
  const hatch = `hatch${useId().replace(/[^\w-]/g, '')}`;
  const slim = detail === 'slim';
  const left = slim ? 0 : GUTTER;
  const width = slim ? 36 : detail === 'fine' ? 80 : 64;
  // The limit ticks and their numbers hang off the right wall.
  const slot = left + width + (slim ? 20 : 22);
  const inset = WALL + GAP;
  const inner = height - 2 * inset;
  const y = (pct: number) => Math.round(height - inset - (inner * Math.min(100, Math.max(0, pct))) / 100);
  const top = y(level);
  const alarmAt = limits.filter((l) => l.status === 'alarm').map((l) => l.value);
  const zoneTop = alarmAt.length ? y(Math.max(...alarmAt)) : height;
  const zone = height - inset - zoneTop;
  const right = left + width;
  // Two numbers closer than a line of text: the alarm's gives way, its tick
  // stays.
  const labeled = limits.filter(
    (l) => l.status === 'warn' || limits.every((o) => o === l || Math.abs(y(o.value) - y(l.value)) >= 13),
  );
  return (
    <svg className="vessel" width={slot} height={height} aria-hidden>
      <defs>
        <pattern id={hatch} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line className="vessel__hatch" x1="0.5" x2="0.5" y1="0" y2="6" />
        </pattern>
      </defs>
      <rect className="vessel__wall" x={left + 1} y={1} width={width - 2} height={height - 2} rx={2} />
      <rect
        className={`vessel__liquid vessel__liquid--${tone}`}
        x={left + inset}
        y={top}
        width={width - 2 * inset}
        height={height - inset - top}
      />
      {!slim && zone >= 14 && (
        <rect x={left + inset} y={zoneTop} width={width - 2 * inset} height={zone} fill={`url(#${hatch})`} />
      )}
      {level > 0 && (
        <rect className="vessel__meniscus" x={left + inset} y={top} width={width - 2 * inset} height={1} />
      )}
      {!slim &&
        [0, 25, 50, 75, 100].map((pct) => (
          <rect key={pct} className="vessel__tick" x={0} y={y(pct)} width={8} height={1} />
        ))}
      {detail === 'fine' &&
        [10, 20, 30, 40, 60, 70, 80, 90].map((pct) => (
          <rect key={pct} className="vessel__tick" x={4} y={y(pct)} width={4} height={1} />
        ))}
      {limits.map((l) => (
        <rect
          key={`${l.status}${l.value}`}
          className="vessel__limit"
          x={right - 6}
          y={y(l.value) - 1}
          width={slim ? 10 : 14}
          height={2}
        />
      ))}
      {labeled.map((l) => (
        <text
          key={`${l.status}${l.value}`}
          className="vessel__num"
          x={right + (slim ? 6 : 11)}
          y={y(l.value) + 4}
        >
          {l.value}
        </text>
      ))}
    </svg>
  );
};
