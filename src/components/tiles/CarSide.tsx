import type { FC } from 'react';

interface CarSideProps {
  // How full, in percent: the battery between the axles, or the tank. Null when the
  // car does not say.
  level: number | null;
  low: boolean;
  charging: boolean;
  driving: boolean;
}

// The car from its right side, with what is left in it where it really sits. On the
// cable while it charges; the wheels turn while it drives.
export const CarSide: FC<CarSideProps> = ({ level, low, charging, driving }) => (
  <svg
    className={`car${driving ? ' is-driving' : ''}${charging ? ' is-charging' : ''}`}
    viewBox="0 0 160 59"
    preserveAspectRatio="xMidYMax meet"
    aria-hidden
  >
    <path className="car__ground" d="M0 58.5H160" />
    {charging && <path className="car__cable" d="M14 35H5Q2 35 2 38V57" />}
    <path
      className="car__body"
      d="M25 48H12Q7 48 7 43V37Q7 31 13 30L33 27L50 14Q54 11 60 11H88Q94 11 99 14L118 27L143 31Q153 33 153 41V44Q153 48 149 48H137A13 13 0 0 0 111 48H51A13 13 0 0 0 25 48Z"
    />
    <path className="car__line" d="M41 27L54 16.5H70V27ZM75 27V16.5H88Q92 16.5 95.5 18.5L108 27Z" />
    <path className="car__line" d="M72.5 27V36M121 32H148M13 33H30" />
    {level != null && (
      <>
        <rect className="car__cell" x="54" y="38" width="54" height="7" rx="1" />
        <rect
          className={`car__charge${low ? ' is-low' : ''}`}
          x="55"
          y="39"
          width={(52 * Math.min(100, Math.max(0, level))) / 100}
          height="5"
        />
      </>
    )}
    {[38, 124].map((x) => (
      <g key={x} className="car__wheel" style={{ transformOrigin: `${x}px 48px` }}>
        <circle cx={x} cy="48" r="9.5" />
        <circle cx={x} cy="48" r="3" />
        <path d={`M${x} 45V41M${x + 2.6} 49.5L${x + 6} 51.5M${x - 2.6} 49.5L${x - 6} 51.5`} />
      </g>
    ))}
  </svg>
);
