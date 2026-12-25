import type { FC } from 'react';
import type { HistoryPoint } from '../../hass';
import { usePaneSize } from '../../layout/PaneContext';
import { useMinute } from './clock';
import { hasTrend } from './TrendSlot';
import { coveredSpan, spanLabel, trendPaths, trendWindow } from './trend';

interface MirrorTrendProps {
  // Above the line (download) and below it (upload).
  up: readonly HistoryPoint[];
  down: readonly HistoryPoint[];
  // The real high of each side (useHistorySummary), for the number at its edge.
  // Not taken from the points: those are 15 minute averages, and a five minute
  // download at 900 is a 300 in there.
  peaks: { up: number | null; down: number | null };
  buckets: number;
  windowMs: number;
  format: (value: number) => string;
  unit: string;
}

// Two flows on one time axis, mirrored about zero (spec 6.5). Both are the
// same color on purpose: which one is which is said by the side it is on.
//
// Notes to self:
// - Each half has its own scale, from zero to the top of its own trace, with the
//   day's peak printed beside it. On one shared scale a 38 Mbps upload under a
//   940 Mbps download is a flat line. The number at each edge is what keeps that
//   honest, so never drop it.
// - Which is why it has no small form. A tile passes it only where
//   useRoomFor(WELL_MIN) says there is room for both halves and their numbers.
export const MirrorTrend: FC<MirrorTrendProps> = ({ up, down, peaks, buckets, windowMs, format, unit }) => {
  const { h } = usePaneSize();
  const now = useMinute();
  const full = trendWindow(now, windowMs, buckets);
  const covered = Math.max(coveredSpan(up, full), coveredSpan(down, full));
  const window = { ...full, start: full.end - covered };
  const halves = [
    { key: 'up', points: up, peak: peaks.up },
    { key: 'down', points: down, peak: peaks.down },
  ].map(({ key, points, peak }) => {
    const top = hasTrend(points) ? Math.max(...points.map((p) => p.v)) : 0;
    // A little headroom, so the top is not drawn on the edge itself.
    const paths = trendPaths(points, window, { min: 0, max: top * 1.05 || 1 });
    return { key, peak, paths };
  });
  return (
    <div className={`trend trend--mirror${h === 'short' ? '' : ' trend--well'}`}>
      {halves.map(({ key, paths, peak }) => (
        <div key={key} className={`trend__half trend__half--${key}`}>
          <div className="trend__plot">
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
              <path className="trend__area" d={paths.area} />
              <path className="trend__line" d={paths.line} />
            </svg>
            {paths.end && (
              <span className="trend__dot" style={{ left: `${paths.end.x}%`, top: `${paths.end.y}%` }} />
            )}
          </div>
          <span className="trend__peak">{peak == null ? '' : format(peak)}</span>
        </div>
      ))}
      <div className="trend__foot">
        <span>{spanLabel(covered)}</span>
        <span>{unit}</span>
      </div>
    </div>
  );
};
