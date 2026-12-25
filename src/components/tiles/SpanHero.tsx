import { useContext, type FC } from 'react';
import { usePaneSize, usePaneValue } from '../../layout/PaneContext';
import { NUMERAL_PX, heroRoom, type Rung } from '../pane/fit';
import { LeadContext } from '../pane/leadContext';

const RUNGS: readonly Rung[] = ['tall', 'regular', 'short', 'min'];
const UNIT_PX = { short: 12, regular: 16, tall: 20 } as const;

// "18 h 22 min" from formatDuration, cut into numbers and the words after them.
const pieces = (text: string) => text.split(/(\d+)/).filter((p) => p.trim() !== '');

// Px of it at one step. Digits as in fit.ts; a unit word is about half an em a
// letter, with 4px before it and 8 after.
export function spanWidth(text: string, rung: Rung, unitPx: number): number {
  return pieces(text).reduce(
    (px, p) =>
      px + (/\d/.test(p) ? p.length * 0.58 * NUMERAL_PX[rung] : p.trim().length * 0.52 * unitPx + 12),
    0,
  );
}

interface SpanHeroProps {
  // Digits and unit words, as formatDuration writes them.
  text: string;
  // The step to draw it at, for a place that works out its own room (the middle
  // of the sun's arc). Left out, it fits the primary slot like any hero.
  rung?: Rung;
}

// A length of time as the pane's big number. Two numbers and two units, so
// <Hero> cannot do it: the digits get the readout face and the words do not.
export const SpanHero: FC<SpanHeroProps> = ({ text, rung }) => {
  const place = useContext(LeadContext);
  const { h } = usePaneSize();
  const fitted = usePaneValue<Rung>((box) => {
    const room = heroRoom(box, place);
    return RUNGS.slice(RUNGS.indexOf(h)).find((r) => spanWidth(text, r, UNIT_PX[h]) <= room) ?? 'min';
  });
  return (
    <span className={`hero hero--${rung ?? fitted} span-hero`}>
      {pieces(text).map((p, i) => (
        <span key={i} className={/\d/.test(p) ? 'hero__num' : 'unit'}>
          {p.trim()}
          {/* For a screen reader and for copying. The gap itself is a margin. */}{' '}
        </span>
      ))}
    </span>
  );
};

// The same as a figure in <Stats>: digits in the readout face, units in the label
// face. As plain text "14 h 30 min" came out as one long line of mono.
export const SpanText: FC<{ children: string }> = ({ children }) => (
  <span className="span-text">
    {pieces(children).map((p, i) =>
      /\d/.test(p) ? (
        p
      ) : (
        <span key={i} className="unit">
          {p.trim()}{' '}
        </span>
      ),
    )}
  </span>
);
