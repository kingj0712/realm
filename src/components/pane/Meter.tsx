import type { FC } from 'react';
import { shareOf } from './sliderMath';
import { evaluateThresholds, limitsOf, type Thresholds } from './thresholds';

interface MeterProps {
  // What is measured: Fuel, Filter, CPU.
  label: string;
  value: number;
  // The value as it is printed, and its unit.
  text: string;
  unit?: string;
  min?: number;
  max?: number;
  thresholds?: Thresholds;
  // 'row' is one 20px line: the label, the bar, the value. 'bar' is the bar
  // alone, for under a number that is already there.
  as?: 'row' | 'bar';
  // Px kept for the label, so the bars of a column start on one line (rowWords).
  labelPx?: number;
}

// How much of a whole: fuel in a generator, what is left of a filter, a disk
// (spec 7.4). Utilization and amounts, from zero. A process value with a normal
// range takes the RangeStrip, a tank the Vessel.
//
// Notes to self: green only when a limit was checked and met, sky when there is
// none, amber and red past one. The number beside it never takes the color.
export const Meter: FC<MeterProps> = ({
  label,
  value,
  text,
  unit = '',
  min = 0,
  max = 100,
  thresholds,
  as = 'row',
  labelPx,
}) => {
  const status = evaluateThresholds(value, thresholds);
  const at = (v: number) => `${Math.round(shareOf(v, min, max) * 1000) / 10}%`;
  const bar = (
    <span
      className="meter__bar"
      role="meter"
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={`${text}${unit === '%' ? '' : ' '}${unit}`}
    >
      <span className={`meter__fill meter__fill--${status}`} style={{ width: at(value) }} />
      {limitsOf(thresholds)
        .filter((l) => l.value > min && l.value < max)
        .map((l) => (
          <span key={`${l.side}${l.status}`} className="meter__limit" style={{ left: at(l.value) }} />
        ))}
    </span>
  );
  if (as === 'bar') return bar;
  return (
    <div className="meter">
      <span className="meter__label" style={labelPx ? { minWidth: labelPx } : undefined}>
        {label}
      </span>
      {bar}
      <span className="meter__value">
        {text}
        {unit && <span className={unit === '%' ? 'unit unit--tight' : 'unit'}>{unit}</span>}
      </span>
    </div>
  );
};
