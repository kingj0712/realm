import type { FC } from 'react';

interface TimerDialProps {
  // How much of it is left, 0 to 1.
  left: number;
  // The whole of it in minutes, for the marks around the dial.
  minutes: number;
  running: boolean;
}

const R = 41;
const point = (share: number, r: number) => {
  const a = (share * 360 - 90) * (Math.PI / 180);
  return [48 + r * Math.cos(a), 48 + r * Math.sin(a)].map((v) => Math.round(v * 100) / 100);
};

// A kitchen timer: a full turn is the whole time, the arc is what is left of it, and
// the pointer goes back to the top. The marks are minutes, or fives, tens or
// quarters of an hour for a longer one.
export const TimerDial: FC<TimerDialProps> = ({ left, minutes, running }) => {
  const step = [1, 5, 10, 15, 30, 60].find((s) => minutes / s <= 30) ?? 60;
  const marks =
    minutes > 0 ? Array.from({ length: Math.ceil(minutes / step) }, (_, i) => (i * step) / minutes) : [];
  const [x, y] = point(left, R);
  const [x0, y0] = point(left, 20);
  return (
    <svg className={`timer-dial${running ? ' is-running' : ''}`} viewBox="0 0 96 96" aria-hidden>
      <circle className="timer-dial__track" cx="48" cy="48" r={R} />
      <circle
        className="timer-dial__left"
        cx="48"
        cy="48"
        r={R}
        pathLength={100}
        strokeDasharray={`${left * 100} 200`}
        transform="rotate(-90 48 48)"
      />
      {marks.map((m) => {
        const [ax, ay] = point(m, 34);
        const [bx, by] = point(m, 30);
        return <path key={m} className="timer-dial__mark" d={`M${ax} ${ay}L${bx} ${by}`} />;
      })}
      <circle className="timer-dial__knob" cx="48" cy="48" r="20" />
      <path className="timer-dial__hand" d={`M${x0} ${y0}L${x} ${y}`} />
    </svg>
  );
};
