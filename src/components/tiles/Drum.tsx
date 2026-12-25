import type { FC } from 'react';
import { dialGeometry } from '../pane/dialGeometry';

export type MachineKind = 'washer' | 'dryer';

interface DrumProps {
  kind: MachineKind;
  size: number;
  // It turns, and the washer holds water, only while the machine really runs.
  running: boolean;
  // How far along it is, 0 to 1, on the rim. Null = not known, or not running.
  share: number | null;
  fault?: boolean;
  // Nobody knows what it does: an outline, with nothing in it.
  unknown?: boolean;
}

const r1 = (n: number) => Math.round(n * 10) / 10;
// Three lifters, as every front loader has.
const LIFTERS = [0, 120, 240];

// The door of a front loader, straight on (spec 7.4.1): the program on the rim, a
// glass, and the drum behind it. Drawn 1:1 in px, so its lines are as heavy as
// the tank's and the gauge's at every size.
//
// Notes to self: the rim is the Ring's (same stroke, same pointer), so progress
// looks the same here and on the Appliance pane. What turns is the drum alone.
// The water stays level, that is what makes the turning visible.
export const Drum: FC<DrumProps> = ({ kind, size, running, share, fault = false, unknown = false }) => {
  const { center, radius, stroke } = dialGeometry(size);
  const glass = r1(radius - stroke / 2 - Math.max(3, size * 0.04));
  const drum = glass - 2;
  const on = (deg: number, r: number) => {
    const a = (deg * Math.PI) / 180;
    return { x: r1(center + r * Math.cos(a)), y: r1(center + r * Math.sin(a)) };
  };
  // Holes about 9px apart, whatever the size, and never so many that they blur.
  const rings = [0.86, 0.6]
    .map((share) => drum * share)
    .filter((r) => r > 12)
    .map((r) => ({ r, n: Math.floor((2 * Math.PI * r) / 9 / 3) * 3 }));
  const small = size < 80;
  // The top of the water, under the middle.
  const level = drum * 0.36;
  const half = r1(Math.sqrt(drum ** 2 - level ** 2));
  const tip = (at: number, over: number) => {
    const a = on(at * 360 - 90, radius - stroke / 2 - over);
    const b = on(at * 360 - 90, radius + stroke / 2 + over);
    return { x1: a.x, y1: a.y, x2: b.x, y2: b.y };
  };
  const classes = ['drum', `drum--${kind}`];
  if (running) classes.push('is-running');
  if (unknown) classes.push('is-unknown');
  return (
    <svg className={classes.join(' ')} width={size} height={size} aria-hidden>
      <circle className="dial__track" cx={center} cy={center} r={radius} strokeWidth={stroke} />
      {fault && (
        <circle
          className="dial__fill dial__fill--warn"
          cx={center}
          cy={center}
          r={radius}
          strokeWidth={stroke}
        />
      )}
      {share != null && (
        <>
          <circle
            className="dial__fill"
            cx={center}
            cy={center}
            r={radius}
            pathLength={100}
            strokeWidth={stroke}
            transform={`rotate(-90 ${center} ${center})`}
            style={{ strokeDasharray: `${share * 100} 200` }}
          />
          <line className="dial__pointer" {...tip(share, 0)} />
        </>
      )}
      <circle className="drum__glass" cx={center} cy={center} r={glass - 1} />
      <g className="drum__turns" style={{ transformOrigin: `${center}px ${center}px` }}>
        {(unknown ? [] : rings).map(({ r, n }) =>
          Array.from({ length: n }, (_, i) => {
            const p = on((i * 360) / n, r);
            return <circle key={`${r}|${i}`} className="drum__hole" cx={p.x} cy={p.y} r={small ? 0.8 : 1} />;
          }),
        )}
        {(unknown ? [] : LIFTERS).map((deg) => {
          const [a, b, c] = [on(deg - 9, drum), on(deg, drum * 0.68), on(deg + 9, drum)];
          return <path key={deg} className="drum__lifter" d={`M${a.x},${a.y}L${b.x},${b.y}L${c.x},${c.y}`} />;
        })}
      </g>
      {/* What does not turn: the vent a dryer blows through, the water a washer
          stands in. */}
      {kind === 'dryer' && !unknown && (
        <g className="drum__vent">
          <circle cx={center} cy={center} r={r1(drum * 0.32)} />
          {Array.from({ length: small ? 6 : 12 }, (_, i) => {
            const [a, b] = [on(i * (small ? 60 : 30), drum * 0.12), on(i * (small ? 60 : 30), drum * 0.23)];
            return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />;
          })}
        </g>
      )}
      {kind === 'washer' && running && (
        <>
          <path
            className="drum__water"
            d={`M${r1(center - half)},${r1(center + level)}A${drum},${drum} 0 0 0 ${r1(center + half)},${r1(center + level)}Z`}
          />
          <line
            className="drum__surface"
            x1={r1(center - half)}
            x2={r1(center + half)}
            y1={r1(center + level)}
            y2={r1(center + level)}
          />
        </>
      )}
    </svg>
  );
};
