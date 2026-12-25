import type { FC } from 'react';
import type { HistoryPoint } from '../../hass';
import { usePaneSize, usePaneValue } from '../../layout/PaneContext';
import { useMinute } from './clock';
import { TREND_FOOT_MIN, WELL_MIN, plotHeight, roomUnderLead } from './fit';
import { useFoot } from './room';
import { bandOf, limitsOf, type Limit, type Thresholds } from './thresholds';
import {
  coveredSpan,
  labelsThatFit,
  trendPaths,
  trendScale,
  trendWindow,
  windowLabel,
  type TrendScale,
} from './trend';

interface TrendSlotProps {
  // From useHistoryPoints(entityId, buckets, windowMs). Pass the same two
  // numbers here: they are what place the points in time.
  points: readonly HistoryPoint[];
  buckets: number;
  windowMs: number;
  // Write a reading and a limit (Reading.format, Reading.formatLimit).
  format: (value: number) => string;
  formatLimit?: (value: number) => string;
  thresholds?: Thresholds;
  // Least span of the y axis, see minSpanFor() in trend.ts.
  minSpan?: number;
  // Axis from zero, for an amount (throughput) and not a level.
  zero?: boolean;
  // The axis itself, for something that has one of its own: a tank is 0 to 100. Two
  // tanks side by side each on a scale of their own data showed the one that lost
  // twice as much as the one that hardly moved.
  scale?: TrendScale;
  // The small one beside a short pane's hero: line and band, no numbers.
  micro?: boolean;
  // What the line is steered to (a thermostat's target), in the operator's color.
  // Always inside the picture.
  setpoint?: number | null;
  // The real low and high of the window (useHistorySummary), printed under the
  // plot. Leave it out only where the pane already says them: without either, a
  // battery between 80 and 99% looks like one that is failing. Do not take them from
  // `points`: those are averages.
  range?: { lo: number; hi: number } | null;
  // Px this pane has for it on top of the usual: it printed no line under its hero.
  extra?: number;
}

// A tile asks this before passing `flex`: an empty trend slot still takes the
// room and leaves a hole where the chart should be.
export const hasTrend = (points: readonly HistoryPoint[]) => points.length >= 2;

const pct = (n: number) => `${n}%`;

// The strip-chart recorder of the pane system (spec 7.3): the line, the normal
// band behind it, the limits with their numbers, a dot at now, and the span.
//
// Notes to self:
// - It draws in a stretched 100 x 100 box, so it needs no measuring. Whatever
//   must not stretch (the dot and every word) is HTML placed in percent.
// - Only the piece of the line past a limit takes a status color: the same
//   line drawn again inside a nested svg that covers just that range. ALL limits
//   color it, on the scale or off it. Only the ones on it used to, and the further a
//   value ran past its limit, the calmer its trend looked: blue in a red pane.
//   A limit off the scale has no line, so its number stands at that edge.
// - A regular pane dragged down to six rows has 32px left under its hero. The
//   well and the numbers would take 26 of them, so there the line stands alone,
//   like the small one of a short pane. Under 28px BaseTile leaves the slot out.
export const TrendSlot: FC<TrendSlotProps> = ({
  points,
  buckets,
  windowMs,
  format,
  formatLimit = format,
  thresholds,
  minSpan = 0,
  zero = false,
  scale,
  micro = false,
  setpoint,
  range,
  extra = 0,
}) => {
  const { cls, h } = usePaneSize();
  const now = useMinute();
  const foot = useFoot();
  const lineOnly = usePaneValue(
    (box) => micro || (cls === 'M' && roomUnderLead(box, foot) + extra < WELL_MIN),
  );
  // With 40px over a row of buttons there is no well, but there is a line for the span
  // and the range.
  const footed = usePaneValue(
    (box) => !micro && range != null && roomUnderLead(box, foot) + extra >= TREND_FOOT_MIN,
  );
  // The plot's height decides which limit numbers fit. All of that is worked out
  // in here, so a resize re-renders the trend only when a number comes or goes.
  const drawn = hasTrend(points)
    ? drawing(points, windowMs, buckets, now, thresholds, { minSpan, zero, scale }, setpoint)
    : null;
  const labeled = usePaneValue((box) =>
    lineOnly || !drawn ? '' : labelsThatFit(drawn.limits, plotHeight(box, foot) + extra).join(),
  );
  if (!drawn) return null;
  const { band, covered, cuts, limits, off, paths, y } = drawn;
  const labels = labeled === '' ? [] : labeled.split(',').map((i) => limits[Number(i)]);
  if (off && !lineOnly) labels.push({ ...off, at: off.side === 'hi' ? 100 : 0 });
  const bandTop = band?.hi != null ? y(band.hi) : 0;
  const bandBottom = band?.lo != null ? y(band.lo) : 100;
  const past = cuts.map((l) => ({
    ...l,
    from: l.side === 'hi' ? 0 : y(l.value),
    to: l.side === 'hi' ? y(l.value) : 100,
  }));
  // Alarm after warn, so red ends up on top of amber where both apply.
  past.sort((a, b) => (a.status === b.status ? 0 : a.status === 'warn' ? -1 : 1));

  // The arrow points at where the limit is: under the scale, or over it.
  const textOf = (l: Limit): string =>
    l === labels[labels.length - 1] && off && l.value === off.value
      ? `${off.side === 'hi' ? '\u2193' : '\u2191'}${formatLimit(l.value)}`
      : formatLimit(l.value);

  const classes = [
    'trend',
    micro ? 'trend--micro' : 'chart-first',
    !lineOnly && h !== 'short' && 'trend--well',
  ];
  return (
    <div className={classes.filter(Boolean).join(' ')}>
      <div className="trend__plot">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          {band && bandBottom > bandTop && (
            <rect className="trend__band" x="0" y={bandTop} width="100" height={bandBottom - bandTop} />
          )}
          {!lineOnly &&
            limits.map((l) => (
              <line
                key={`${l.side}${l.status}`}
                className="trend__limit"
                x1="0"
                x2="100"
                y1={l.at}
                y2={l.at}
              />
            ))}
          {setpoint != null && (
            <line className="trend__setpoint" x1="0" x2="100" y1={y(setpoint)} y2={y(setpoint)} />
          )}
          <path className="trend__area" d={paths.area} />
          <path className="trend__line" d={paths.line} />
          {past
            .filter((l) => l.to > l.from)
            .map((l) => (
              <svg
                key={`${l.side}${l.status}`}
                x="0"
                y={l.from}
                width="100"
                height={l.to - l.from}
                viewBox={`0 ${l.from} 100 ${l.to - l.from}`}
                preserveAspectRatio="none"
              >
                <path className={`trend__line trend__line--${l.status}`} d={paths.line} />
              </svg>
            ))}
        </svg>
        {paths.end && (
          <span className="trend__dot" style={{ left: pct(paths.end.x), top: pct(paths.end.y) }} />
        )}
      </div>
      {labels.length > 0 && (
        <div className="trend__scale" aria-hidden>
          {/* Holds the lane open at the width of the widest number. */}
          <span className="trend__scale-width">
            {labels.map(textOf).reduce((a, b) => (b.length > a.length ? b : a))}
          </span>
          {labels.map((l) => (
            <span
              key={`${l.side}${l.status}`}
              style={
                l.at > 0 && l.at < 100
                  ? { top: pct(l.at) }
                  : { top: pct(l.at), transform: l.at === 0 ? 'none' : 'translateY(-100%)' }
              }
            >
              {textOf(l)}
            </span>
          ))}
        </div>
      )}
      {(!lineOnly || footed) && (
        <div className="trend__foot">
          <span>{windowLabel(windowMs, covered)}</span>
          {/* From 18 to 18 is a flat line, and that is there to be seen. */}
          {range && format(range.lo) !== format(range.hi) && (
            <span>
              {format(range.lo)} to {format(range.hi)}
            </span>
          )}
        </div>
      )}
    </div>
  );
};

// Everything the picture is made of, in percent of the plot.
function drawing(
  points: readonly HistoryPoint[],
  windowMs: number,
  buckets: number,
  now: number,
  thresholds: Thresholds | undefined,
  axis: { minSpan: number; zero: boolean; scale?: TrendScale },
  setpoint: number | null | undefined,
) {
  const full = trendWindow(now, windowMs, buckets);
  // A recorder that holds ten days of a thirty day window gets a ten day axis,
  // and the label under it says ten.
  const covered = coveredSpan(points, full);
  const window = { ...full, start: full.end - covered };

  const values = points.map((p) => p.v);
  if (setpoint != null) values.push(setpoint);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const band = bandOf(thresholds);
  const scale = axis.scale ?? trendScale({ lo, hi, band, minSpan: axis.minSpan, zero: axis.zero });
  const y = yOf(scale);
  const cuts = limitsOf(thresholds);
  const limits = cuts
    .filter((l) => l.value > scale.min && l.value < scale.max)
    .map((l) => ({ ...l, at: y(l.value) }));
  // The limit the whole trace is past, the worst one, when none of them is on the scale.
  const off = (limits.length > 0 ? [] : cuts)
    .filter((l) => (l.side === 'hi' ? l.value <= scale.min : l.value >= scale.max))
    .sort((a, b) => Number(b.status === 'alarm') - Number(a.status === 'alarm'))[0];
  return { band, covered, cuts, limits, off, paths: trendPaths(points, window, scale), y };
}

function yOf(scale: TrendScale): (v: number) => number {
  return (v) => {
    const at = 100 - ((v - scale.min) / (scale.max - scale.min)) * 100;
    return Math.round(Math.min(100, Math.max(0, at)) * 100) / 100;
  };
}
