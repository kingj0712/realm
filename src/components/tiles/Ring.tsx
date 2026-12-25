import type { FC, ReactNode } from 'react';
import { Digits } from '../pane/Digits';
import { dialGeometry } from '../pane/dialGeometry';
import { NUMERAL_PX, fitForms } from '../pane/fit';
import type { Limit } from '../pane';
import type { TileStatus } from './BaseTile';

interface RingProps {
  value: number; // 0 to 100
  // ok fills green (checked and in band), idle fills sky (not checked).
  status: TileStatus;
  limits: readonly Limit[];
  size: number;
  // Writes a limit (Reading.formatLimit).
  format: (value: number) => string;
  // The reading in the middle. Left out, only the ring is drawn (beside a short
  // pane's hero).
  text?: string;
  shorter?: readonly string[];
  unit?: string;
  // One line under the number, inside the ring. Dropped in a ring too small for
  // it.
  line?: ReactNode;
  // There is room beside the ring for the numbers at its limits.
  labels?: boolean;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

// A whole circle, starting at twelve o'clock: one part of a whole (spec 7.4).
// The stroke, the ticks and the pointer are the Dial's, so a ring and a gauge in
// one band are one family. Notes to self: flat ends, no round caps. A cap adds
// half the stroke at each end, and 87% read as 90.
export const Ring: FC<RingProps> = ({
  value,
  status,
  limits,
  size,
  format,
  text,
  shorter = [],
  unit = '',
  line,
  labels = false,
}) => {
  const { center, radius, stroke } = dialGeometry(size);
  const inner = radius - stroke / 2;
  const outer = radius + stroke / 2;
  const at = Math.min(100, Math.max(0, value)) / 100;
  const point = (fraction: number, r: number) => {
    const a = (fraction - 0.25) * 2 * Math.PI;
    return { x: r1(center + r * Math.cos(a)), y: r1(center + r * Math.sin(a)) };
  };
  const cross = (fraction: number, over: number) => {
    const a = point(fraction, inner - over);
    const b = point(fraction, outer + over);
    return { x1: a.x, y1: a.y, x2: b.x, y2: b.y };
  };
  const shown = limits.filter((l) => l.value > 0 && l.value < 100);
  // Percent belongs to its number. Any other unit goes under it, like a gauge's.
  const tight = unit === '%';
  const { form, rung } = fitForms([text ?? '', ...shorter], tight ? unit : '', inner * 1.64, 'regular');
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg className="ring__svg" width={size} height={size} aria-hidden>
        <circle className="dial__track" cx={center} cy={center} r={radius} strokeWidth={stroke} />
        <circle
          className={`dial__fill dial__fill--${status}`}
          cx={center}
          cy={center}
          r={radius}
          pathLength={100}
          strokeWidth={stroke}
          transform={`rotate(-90 ${center} ${center})`}
          style={{ strokeDasharray: `${at * 100} 200` }}
        />
        {shown.map((l) => (
          <line key={`${l.status}${l.side}`} className="dial__limit" {...cross(l.value / 100, 2)} />
        ))}
        <line className="dial__pointer" {...cross(at, 0)} />
        {labels &&
          shown.map((l) => {
            // Outside the ring: inside, 25 is level with the reading and the two
            // are one number.
            const p = point(l.value / 100, outer + 6);
            const side = p.x - center;
            if (p.y < 6 || p.y > size - 2) return null;
            return (
              <text
                key={`${l.status}${l.side}`}
                className="dial__num"
                x={p.x}
                y={p.y + 4}
                textAnchor={side < -4 ? 'end' : side > 4 ? 'start' : 'middle'}
              >
                {format(l.value)}
              </text>
            );
          })}
      </svg>
      {text != null && (
        <div className="ring__center">
          <span
            className={`hero hero--${rung}`}
            style={{ height: NUMERAL_PX[rung] }}
            title={form > 0 ? text : undefined}
          >
            <span className="hero__num">
              <Digits>{[text, ...shorter][form]}</Digits>
            </span>
            {tight && <span className="unit unit--tight">{unit}</span>}
          </span>
          {unit && !tight && <span className="unit">{unit}</span>}
          {size >= 140 && line}
        </div>
      )}
    </div>
  );
};
