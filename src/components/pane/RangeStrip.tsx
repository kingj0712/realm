import type { FC } from 'react';
import { usePaneSize, usePaneValue } from '../../layout/PaneContext';
import { stripIsLabeled } from './fit';
import { useFoot } from './room';
import { stripGeometry, stripLabels } from './strip';
import type { Thresholds } from './thresholds';

interface RangeStripProps {
  value: number;
  thresholds: Thresholds;
  // The instrument's own range, if it has one (0 to 100 for a percentage).
  min?: number;
  max?: number;
  // Writes a limit (Reading.formatLimit).
  format: (value: number) => string;
  // A requested value, drawn in the operator color.
  setpoint?: number;
  // The value is old: hollow pointer.
  untrusted?: boolean;
}

// A value against its normal range (spec 7.2). 16px tall in a short pane,
// which is exactly the context slot; 32px with its numbers from regular up, as
// long as that leaves the trend under it enough room.
// Renders nothing without limits: a track with no band says nothing.
export const RangeStrip: FC<RangeStripProps> = ({
  value,
  thresholds,
  min,
  max,
  format,
  setpoint,
  untrusted = false,
}) => {
  const { w } = usePaneSize();
  const foot = useFoot();
  const labeled = usePaneValue((box) => stripIsLabeled(box, foot));
  const g = stripGeometry({ value, thresholds, min, max });
  if (!g) return null;
  const labels = labeled ? stripLabels(g, w === 'narrow' ? 22 : 12) : [];
  const span = g.scale.max - g.scale.min;
  const setpointAt =
    setpoint == null ? null : Math.min(100, Math.max(0, ((setpoint - g.scale.min) / span) * 100));
  const low = g.band.from > 0 ? g.limits.find((l) => l.at === g.band.from) : undefined;
  const high = g.band.to < 100 ? g.limits.find((l) => l.at === g.band.to) : undefined;
  const normal =
    low && high
      ? `normal ${format(low.value)} to ${format(high.value)}`
      : high
        ? `normal up to ${format(high.value)}`
        : low
          ? `normal from ${format(low.value)}`
          : '';

  return (
    <div
      className={`range-strip${untrusted ? ' range-strip--untrusted' : ''}`}
      role="img"
      aria-label={`${format(value)}, ${normal}`}
    >
      <div className="range-strip__lane">
        <div className="range-strip__track">
          <span
            className="range-strip__band"
            style={{ left: `${g.band.from}%`, width: `${g.band.to - g.band.from}%` }}
          />
          {g.zone && (
            <span
              className={`range-strip__zone range-strip__zone--${g.zone.status}`}
              style={{ left: `${g.zone.from}%`, width: `${g.zone.to - g.zone.from}%` }}
            />
          )}
        </div>
        {g.limits.map((l, i) => (
          <span key={i} className="range-strip__limit" style={{ left: `${l.at}%` }} />
        ))}
        {setpointAt != null && <span className="range-strip__setpoint" style={{ left: `${setpointAt}%` }} />}
        <span className="range-strip__pointer" style={{ left: `${g.pointer}%` }}>
          <svg viewBox="0 0 10 16" width="10" height="16" aria-hidden>
            <path className="range-strip__stem" d="M4 6h2v10h-2z" />
            <path className="range-strip__head" d="M0.5 0.5h9l-4.5 6.5z" />
          </svg>
        </span>
      </div>
      {labels.length > 0 && (
        <div className="range-strip__labels" aria-hidden>
          {labels.map((l) => (
            <span
              key={l.value}
              className={l.at < 4 ? 'is-start' : l.at > 96 ? 'is-end' : undefined}
              style={{ left: `${l.at}%` }}
            >
              {format(l.value)}
            </span>
          ))}
        </div>
      )}
    </div>
  );
};
