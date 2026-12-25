import type { FC } from 'react';
import { marksOf, type Climate } from './climate';

// Where the room is and where it has to go, on the thermostat's own range: a
// scale with a mark every five degrees, the room as the pointer, the setpoint as
// the operator's tick, and the distance between the two filled in while it is
// being worked on. Without a room temperature, the setpoints alone.
export const ClimateScale: FC<{ climate: Climate; format: (v: number) => string }> = ({
  climate,
  format,
}) => {
  const { current, target, range, min, max, action } = climate;
  if (max <= min) return null;
  const at = (v: number) => Math.min(100, Math.max(0, ((v - min) / (max - min)) * 100));
  const goals = target != null ? [target] : range ? [range.low, range.high] : [];
  const goal = action === 'heating' ? goals[0] : action === 'cooling' ? goals[goals.length - 1] : null;
  const marks = marksOf(min, max);
  return (
    <div
      className="climate-scale"
      role="img"
      aria-label={[current == null ? '' : `${format(current)} of`, goals.map(format).join(' to ')]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="climate-scale__lane">
        {marks.map((m) => (
          <span key={m} className="climate-scale__mark" style={{ left: `${at(m)}%` }} />
        ))}
        <span className="climate-scale__track" />
        {goals.length === 2 && (
          <span
            className="climate-scale__band"
            style={{ left: `${at(goals[0])}%`, width: `${at(goals[1]) - at(goals[0])}%` }}
          />
        )}
        {goal != null && current != null && (
          <span
            className="climate-scale__gap"
            style={{
              left: `${Math.min(at(goal), at(current))}%`,
              width: `${Math.abs(at(goal) - at(current))}%`,
            }}
          />
        )}
        {goals.map((g) => (
          <span key={g} className="climate-scale__goal" style={{ left: `${at(g)}%` }} />
        ))}
        {current != null && (
          <span className="climate-scale__room" style={{ left: `${at(current)}%` }}>
            <svg viewBox="0 0 10 7" width="10" height="7" aria-hidden>
              <path d="M0 0h10L5 7z" />
            </svg>
          </span>
        )}
      </div>
      <div className="climate-scale__ends" aria-hidden>
        <span>{format(min)}</span>
        <span>{format(max)}</span>
      </div>
    </div>
  );
};
