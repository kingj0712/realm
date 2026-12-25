import type { FC } from 'react';
import type { TileStatus } from '../tiles/BaseTile';
import { ContextLine } from './ContextLine';
import { dialGeometry, dialPoint, footFits, fractionOf } from './dialGeometry';
import { Digits } from './Digits';
import { NUMERAL_PX, fitForms } from './fit';
import type { Limit } from './thresholds';

interface DialProps {
  value: number;
  min: number;
  max: number;
  // ok fills green (checked and in band), idle fills sky (not checked).
  status: TileStatus;
  limits: readonly Limit[];
  size: number;
  // Writes a limit or a scale end (Reading.formatLimit).
  format: (value: number) => string;
  // The reading in the middle. Left out, only the arc is drawn (beside a short
  // pane's hero).
  text?: string;
  // Reading.shorter, for a number too long for the dial.
  shorter?: readonly string[];
  unit?: string;
  // One line in the opening, between the two ends of the scale ("H 16.2 L
  // 12.7"). Left out by itself when it would touch them.
  foot?: string | null;
}

// An arc gauge with its limits on it (spec 7.4). Every number is HTML or 1:1
// svg text, so nothing is scaled with the drawing: 11px is 11px at every size.
export const Dial: FC<DialProps> = ({
  value,
  min,
  max,
  status,
  limits,
  size,
  format,
  text,
  shorter = [],
  unit,
  foot,
}) => {
  const g = dialGeometry(size);
  const at = fractionOf(value, min, max);
  const shown = limits.filter((l) => l.value > min && l.value < max);
  const inner = g.radius - g.stroke / 2;
  const full = text != null;
  const ends = [dialPoint(g, 0, g.radius), dialPoint(g, 1, g.radius)];
  // The number may be as wide as the chord it sits on.
  const forms = full ? [text, ...shorter] : [''];
  const { form, rung } = fitForms(forms, '', inner * 1.64, 'regular');
  const cross = (fraction: number, over: number) => {
    const a = dialPoint(g, fraction, g.radius - g.stroke / 2 - over);
    const b = dialPoint(g, fraction, g.radius + g.stroke / 2 + over);
    return { x1: a.x, y1: a.y, x2: b.x, y2: b.y };
  };
  return (
    <div className="dial" style={{ width: size, height: Math.ceil(g.arcHeight) + (full ? 18 : 0) }}>
      <svg className="dial__svg" width={size} height={Math.ceil(g.arcHeight)} aria-hidden>
        <path className="dial__track" d={g.track} strokeWidth={g.stroke} />
        <path
          className={`dial__fill dial__fill--${status}`}
          d={g.track}
          pathLength={100}
          strokeWidth={g.stroke}
          style={{ strokeDasharray: `${at * 100} 200` }}
        />
        {shown.map((l) => (
          <line
            key={`${l.status}${l.side}`}
            className="dial__limit"
            {...cross(fractionOf(l.value, min, max), 2)}
          />
        ))}
        <line className="dial__pointer" {...cross(at, 0)} />
        {full &&
          size >= 140 &&
          shown.map((l) => {
            const p = dialPoint(g, fractionOf(l.value, min, max), inner - 12);
            // Level with the big number it would read as part of it.
            if (Math.abs(p.y - g.center) < 34) return null;
            return (
              <text
                key={`${l.status}${l.side}`}
                className="dial__num"
                x={p.x}
                y={p.y + 4}
                textAnchor="middle"
              >
                {format(l.value)}
              </text>
            );
          })}
      </svg>
      {full && (
        <>
          <div className="dial__center" style={{ top: g.center }}>
            <span
              className={`hero hero--${rung}`}
              style={{ height: NUMERAL_PX[rung] }}
              title={form > 0 ? text : undefined}
            >
              <span className="hero__num">
                <Digits>{forms[form]}</Digits>
              </span>
            </span>
            {unit && <span className="unit">{unit}</span>}
          </div>
          <span className="dial__end" style={{ left: ends[0].x }}>
            {format(min)}
          </span>
          <span className="dial__end" style={{ left: ends[1].x }}>
            {format(max)}
          </span>
          {foot && footFits(g, foot, format(min), format(max)) && (
            <div className="dial__foot">
              <ContextLine>{foot}</ContextLine>
            </div>
          )}
        </>
      )}
    </div>
  );
};
