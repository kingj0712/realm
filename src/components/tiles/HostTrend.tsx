import type { FC } from 'react';
import type { HistoryPoint } from '../../hass';
import { hasTrend, useMinute, usePaneSize, usePaneValue } from '../pane';
import { plotHeight } from '../pane/fit';
import { coveredSpan, spanLabel, trendPaths, trendScale, trendWindow } from '../pane/trend';

interface Trace {
  // Printed at the end of its line.
  name: string;
  points: readonly HistoryPoint[];
}

interface HostTrendProps {
  // The first one is the one to look at. Two at most.
  traces: readonly Trace[];
  buckets: number;
  windowMs: number;
  // The height it gets, when that is not what a pane of this size gives a trend
  // (one of several in a pane).
  heightPx?: number;
}

// Px between two names at the right edge.
const NAME_PITCH = 13;
// The well's padding and the line under the plot.
const AROUND_PLOT = 26;

// Processor and memory of a day on one axis (spec 6.5): the first bright with
// its area, the second a thin neutral line, each with its name at its end. No
// legend and no scale: the figures and the bars above say how much, this says
// when.
export const HostTrend: FC<HostTrendProps> = ({ traces, buckets, windowMs, heightPx }) => {
  const { h } = usePaneSize();
  const now = useMinute();
  const usual = usePaneValue(plotHeight);
  const px = heightPx == null ? usual : heightPx - AROUND_PLOT;
  const shown = traces.filter((t) => hasTrend(t.points));
  if (shown.length === 0) return null;
  const full = trendWindow(now, windowMs, buckets);
  const covered = Math.max(...shown.map((t) => coveredSpan(t.points, full)));
  const window = { ...full, start: full.end - covered };
  const values = shown.flatMap((t) => t.points.map((p) => p.v));
  const scale = trendScale({ lo: Math.min(...values), hi: Math.max(...values), minSpan: 20 });
  const drawn = shown.map((t) => ({ name: t.name, ...trendPaths(t.points, window, scale) }));

  // Two lines that end close together: push the names apart, not the lines.
  const pitch = (NAME_PITCH / Math.max(px, NAME_PITCH)) * 100;
  const ends = drawn.map((d) => d.end?.y ?? 50);
  const names = [...ends];
  if (ends.length === 2 && Math.abs(ends[0] - ends[1]) < pitch) {
    const mid = Math.min(100 - pitch / 2, Math.max(pitch / 2, (ends[0] + ends[1]) / 2));
    const up = ends[0] <= ends[1] ? 0 : 1;
    names[up] = mid - pitch / 2;
    names[1 - up] = mid + pitch / 2;
  }
  return (
    <div className={`trend host-trend${h === 'short' ? '' : ' trend--well'}`}>
      <div className="trend__plot">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <path className="trend__area" d={drawn[0].area} />
          {/* The first one last, on top. */}
          {drawn
            .map((d, i) => (
              <path key={d.name} className={`trend__line${i > 0 ? ' host-trend__second' : ''}`} d={d.line} />
            ))
            .reverse()}
        </svg>
        {drawn.map(
          (d) =>
            d.end && (
              <span key={d.name} className="trend__dot" style={{ left: `${d.end.x}%`, top: `${d.end.y}%` }} />
            ),
        )}
      </div>
      <div className="trend__scale" aria-hidden>
        <span className="trend__scale-width">
          {shown.map((t) => t.name).reduce((a, b) => (b.length > a.length ? b : a))}
        </span>
        {drawn.map((d, i) => (
          <span key={d.name} style={{ top: `${names[i]}%` }}>
            {d.name}
          </span>
        ))}
      </div>
      <div className="trend__foot">
        <span>{spanLabel(covered)}</span>
      </div>
    </div>
  );
};
