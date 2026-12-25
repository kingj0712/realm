import type { FC } from 'react';

interface RobotVacuumProps {
  // Percent, or null when it does not say.
  battery: number | null;
  low: boolean;
  cleaning: boolean;
  docked: boolean;
}

// The robot seen from above: its battery is the ring around it, the brush at its
// front turns while it cleans, and it sits on its dock when it is home.
export const RobotVacuum: FC<RobotVacuumProps> = ({ battery, low, cleaning, docked }) => (
  <svg className="robot" viewBox="0 0 96 96" aria-hidden>
    {battery != null && (
      <>
        <circle className="robot__track" cx="48" cy="48" r="45" />
        <circle
          className={`robot__charge${low ? ' is-low' : ''}`}
          cx="48"
          cy="48"
          r="45"
          pathLength={100}
          strokeDasharray={`${battery} 200`}
          transform="rotate(-90 48 48)"
        />
      </>
    )}
    <circle className="robot__body" cx="48" cy="48" r="35" />
    {/* The bumper: the front half of the shell. */}
    <path className="robot__line" d="M18.5 41A30.5 30.5 0 0 1 77.5 41" />
    <circle className="robot__line" cx="48" cy="45" r="9" />
    <circle className="robot__eye" cx="48" cy="45" r="3" />
    <path className="robot__line" d="M41 66h14" />
    <g className={`robot__brush${cleaning ? ' is-turning' : ''}`}>
      <path d="M69 22l0 -8M69 22l6.9 4M69 22l-6.9 4" />
      <circle cx="69" cy="22" r="2" />
    </g>
    {docked && <path className="robot__dock" d="M34 80h28" />}
  </svg>
);
