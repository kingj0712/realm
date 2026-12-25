import { useContext, type FC } from 'react';
import { usePaneSize, usePaneValue } from '../../layout/PaneContext';
import { Digits } from './Digits';
import { NUMERAL_PX, heroRoom, numeralWidth, type Rung } from './fit';
import { Icon } from '../Icon';
import { LeadContext } from './leadContext';

export interface HeroPart {
  // What this number is, as a small neutral icon in front of it (an arrow).
  icon: string;
  name: string; // the same for a screen reader
  value: string;
  // Only when the parts do not share one (see HeroPartsProps.unit).
  unit?: string;
}

interface HeroPartsProps {
  parts: readonly HeroPart[];
  // Printed once, after the last number: the parts share a unit and decimals.
  // In a phone half pane leave it out and put it in the context line. There it
  // costs the numbers a step.
  unit?: string;
  muted?: boolean;
}

const MARK = 20; // icon and its gap
const BETWEEN = 16;

// Two or three numbers that are only read together: down and up, supply and
// return. 32px, on the same baseline as a full hero (spec 3.4), and 44 in a
// tall pane: at 32 they sat at the bottom of its 56px row with a hole above.
// When they have to be smaller than that, the row shrinks with them (pane.css).
export const HeroParts: FC<HeroPartsProps> = ({ parts, unit = '', muted = false }) => {
  const place = useContext(LeadContext);
  const { h } = usePaneSize();
  const chars = parts.reduce((sum, p) => sum + p.value.length, 0);
  const own = parts.reduce((sum, p) => sum + (p.unit ? numeralWidth(0, p.unit, 'min', 'regular') : 0), 0);
  const marks = parts.length * MARK + (parts.length - 1) * BETWEEN;
  const steps: Rung[] = h === 'tall' ? ['regular', 'short'] : ['short'];
  // The nouns go before the numbers get smaller: the icon says packages as well, and two
  // panes above each other had a count of 20px over one of 32.
  const answer = usePaneValue((box) => {
    const fits = (r: Rung, extra: number) =>
      numeralWidth(chars, unit, r, h === 'short' ? 'short' : 'regular') + extra <= heroRoom(box, place);
    const whole = steps.find((r) => fits(r, own + marks));
    if (whole) return `${whole}|`;
    return own > 0 && fits('short', marks) ? 'short|bare' : 'min|';
  });
  const [rung, bare] = answer.split('|') as [Rung, string];
  return (
    <span className={`hero-parts hero--${rung}${muted ? ' hero--muted' : ''}`}>
      {parts.map((p, i) => (
        <span key={p.name} className="hero-parts__part">
          {/* Not an aria-label: that would replace the number, not name it. */}
          <span className="sr-only">{p.name} </span>
          <span className="hero-parts__mark" style={{ height: NUMERAL_PX[rung] * 0.7 }}>
            <Icon path={p.icon} size={16} />
          </span>
          <span className="hero__num">
            <Digits>{p.value}</Digits>
          </span>
          {p.unit && <span className={bare ? 'sr-only' : 'unit'}>{p.unit}</span>}
          {unit && i === parts.length - 1 && <span className="unit">{unit}</span>}
        </span>
      ))}
    </span>
  );
};
