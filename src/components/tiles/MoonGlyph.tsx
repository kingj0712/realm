import type { FC } from 'react';

// How much of the disc is lit in each of the eight phases, and on which side
// (seen from the northern half of the world). The names are Home Assistant's
// moon sensor's.
// Notes to self: the sensor gives a name and no number, so this is the middle of
// each phase. Do not print a percentage from it.
const PHASES: Record<string, { lit: number; side: 1 | -1 }> = {
  new_moon: { lit: 0, side: 1 },
  waxing_crescent: { lit: 0.25, side: 1 },
  first_quarter: { lit: 0.5, side: 1 },
  waxing_gibbous: { lit: 0.78, side: 1 },
  full_moon: { lit: 1, side: 1 },
  waning_gibbous: { lit: 0.78, side: -1 },
  last_quarter: { lit: 0.5, side: -1 },
  waning_crescent: { lit: 0.25, side: -1 },
};

export const isMoonPhase = (state: string | undefined): state is string =>
  state != null && Object.hasOwn(PHASES, state);

const R = 15;

// The moon as it looks tonight, on a 32px square.
export const MoonGlyph: FC<{ phase: string; size: number }> = ({ phase, size }) => {
  const { lit, side } = PHASES[phase] ?? PHASES.new_moon;
  // The edge of the shadow is half an ellipse: flat at a quarter, and as wide as
  // the disc when it is new or full.
  const edge = Math.abs(1 - 2 * lit) * R;
  return (
    <svg className="moon-glyph" width={size} height={size} viewBox="-16 -16 32 32" aria-hidden>
      <circle r={R} className="moon-glyph__disc" />
      {lit > 0 && (
        <path
          className="moon-glyph__lit"
          transform={`scale(${side} 1)`}
          d={`M0 ${-R}A${R} ${R} 0 0 1 0 ${R}A${edge} ${R} 0 0 ${lit > 0.5 ? 1 : 0} 0 ${-R}Z`}
        />
      )}
      {size >= 40 && (
        <g className="moon-glyph__seas">
          <circle cx={4} cy={-6} r={3.6} />
          <circle cx={7} cy={2} r={2.6} />
          <circle cx={-1} cy={5.5} r={2} />
        </g>
      )}
    </svg>
  );
};
