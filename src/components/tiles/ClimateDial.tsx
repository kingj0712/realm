import type { FC, ReactNode } from 'react';
import { Digits, dialGeometry, dialPoint, fractionOf } from '../pane';
import type { PaneBox } from '../../layout/paneSize';
import { cellOf } from '../pane/fit';
import { marksOf, workOf, type Climate } from './climate';

interface ClimateDialProps {
  climate: Climate;
  // The setpoint as it is printed, and whether it is only asked for so far. Left
  // out between two setpoints: their steppers print them.
  target?: string;
  asked?: boolean;
  format: (v: number) => string;
  // Lower and raise. They stand in the opening of the dial, right under the number
  // they change.
  controls?: ReactNode;
  // From dialSize().
  size: number;
}

// What the hero and the controls take from an L pane: four modes, or two buttons.
export const LEAD_L = 312;
const BIGGEST = 232;
// Under this the buttons run into the number they change.
export const DIAL_LEAST = 150;
// From here up the number is as big as a hero, and the ends of the scale clear the
// buttons.
const ROOMY = 176;
const ENDS_FROM = 208;

// The dial for a pane: tall enough for the arc, whose opening saves a seventh of
// the height. `foot` is what the controls under it take. In steps of 8px, so a
// resize does not redraw it for every px.
export function dialSize(box: PaneBox, foot: number): number {
  const wide = box.w >= 480;
  const height = box.h - 48 - (wide ? 0 : 76 + 16 + foot);
  const width = !wide ? box.w - 24 : box.h < 280 ? box.w - 24 - LEAD_L - 16 : cellOf(box);
  return Math.floor(Math.min(BIGGEST, width, height / 0.87) / 8) * 8;
}

// The thermostat on the wall: the range as a ring, the room as the pointer, the
// setpoint as the operator's mark, and the distance between the two lit while it
// is being worked on. For a pane that has the room and no trend to draw.
export const ClimateDial: FC<ClimateDialProps> = ({
  climate,
  target,
  asked = false,
  format,
  controls,
  size,
}) => {
  const { current, min, max } = climate;
  const g = dialGeometry(size);
  const inner = g.radius - g.stroke / 2;
  const at = (v: number) => fractionOf(v, min, max);
  const cross = (v: number, from: number, to: number) => {
    const a = dialPoint(g, at(v), from);
    const b = dialPoint(g, at(v), to);
    return { x1: a.x, y1: a.y, x2: b.x, y2: b.y };
  };
  const goals = climate.target != null ? [climate.target] : climate.range ? Object.values(climate.range) : [];
  const work = workOf(climate);
  const goal = work === 'heat' ? goals[0] : work === 'cool' ? goals[goals.length - 1] : null;
  const span = (a: number, b: number) => ({
    strokeDasharray: `${Math.abs(at(a) - at(b)) * 100} 200`,
    strokeDashoffset: -Math.min(at(a), at(b)) * 100,
  });
  const major = marksOf(min, max);
  // The two at the ends would touch the buttons.
  const numbered = major.filter(
    (m) => m % 10 === 0 && (size >= ENDS_FROM || !controls || (at(m) > 0.08 && at(m) < 0.92)),
  );
  const ring = { d: g.track, pathLength: 100, strokeWidth: g.stroke };
  return (
    <div
      className={`climate-dial${size < ROOMY ? ' climate-dial--small' : ''}`}
      style={{ width: size, height: Math.ceil(g.arcHeight) }}
    >
      <svg width={size} height={Math.ceil(g.arcHeight)} aria-hidden>
        <path className="dial__track" d={g.track} strokeWidth={g.stroke} />
        {goals.length === 2 && (
          <path className="climate-dial__band" {...ring} style={span(goals[0], goals[1])} />
        )}
        {goal != null && current != null && (
          <path className="dial__fill" {...ring} style={span(goal, current)} />
        )}
        {major.map((m) => (
          <line key={m} className="climate-dial__mark" {...cross(m, inner - 4, inner - (m % 10 ? 7 : 10))} />
        ))}
        {numbered.map((m) => {
          const p = dialPoint(g, at(m), inner - 21);
          return (
            <text key={m} className="dial__num" x={p.x} y={p.y + 4} textAnchor="middle">
              {format(m)}
            </text>
          );
        })}
        {goals.map((v) => (
          <line
            key={v}
            className="climate-dial__goal"
            {...cross(v, inner - 3, g.radius + g.stroke / 2 + 1)}
          />
        ))}
        {current != null && (
          <line className="climate-dial__room" {...cross(current, inner - 1, g.radius + g.stroke / 2 + 1)} />
        )}
      </svg>
      {target != null && (
        <div className="climate-dial__center" style={{ top: g.center }}>
          <span className="climate-dial__name">Target</span>
          <span className={`climate-dial__num${asked ? ' is-asked' : ''}`} aria-live="polite">
            <Digits>{target}</Digits>
            <span className="unit unit--deg">°</span>
          </span>
        </div>
      )}
      {controls && <div className="climate-dial__controls">{controls}</div>}
    </div>
  );
};
