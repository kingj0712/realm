import type { CSSProperties, FC } from 'react';
import { useHassEnv } from '../../hass';
import { formatDate } from '../../format/time';
import { floating } from '../../format/zone';
import { evaluateThresholds, minSpanFor, usePaneSize, usePaneValue, type Thresholds } from '../pane';
import { lineWidth, roomUnderLead } from '../pane/fit';
import { paneSizeFor, type PaneBox } from '../../layout/paneSize';
import { dayTitle, weekdayText, type DayFormats, type DayValue } from './dailyValues';

// Px the bars have between them. The lead column beside an L or W chart takes at
// least 200, and the chart of a 12 column strip stops at 448.
function chartWidth(box: PaneBox): number {
  const { cls } = paneSizeFor(box.w, box.h);
  const body = box.w - 24;
  if (cls === 'W') return Math.min(448, body - 216) - 24;
  if (cls === 'L') return body - 216 - 40;
  return body - 40;
}

interface DayBarsProps {
  days: readonly DayValue[];
  formats: DayFormats;
  unit: string;
  // An amount stands on zero. A reading is a stretch from its lowest to its highest: zero
  // degrees is the beginning of nothing, and fourteen days of a hive were a wall.
  adds: boolean;
  thresholds?: Thresholds;
  average?: number;
  // Bars only: beside or under a short pane's number.
  plain?: boolean;
  // Px of the chart, where it stands alone in a window and not beside a number.
  width?: number;
}

const NAME_PX = 28; // Wed
const LETTER_PX = 13; // W
const DATE_PX = 46; // Dec 24 and some air
// Over the average's number and behind it. --space-5 is the least there is (charts.css).
const LABEL_AIR = 12;

interface Bar {
  lo: number;
  hi: number;
  // Where the lit edge is: the end of an amount, the average of a reading.
  mark: number;
}

const barOf = ({ value, lo, hi }: DayValue, adds: boolean): Bar | null => {
  if (value == null) return null;
  if (adds) return { lo: Math.min(0, value), hi: Math.max(0, value), mark: value };
  return { lo: lo ?? value, hi: hi ?? value, mark: value };
};

// The scale. A reading has some air on both sides, and never so little of it that noise is
// a mountain range.
function scaleOf(bars: readonly (Bar | null)[], adds: boolean, unit: string): { min: number; max: number } {
  const known = bars.filter((b) => b != null);
  const lo = Math.min(...known.map((b) => b.lo));
  const hi = Math.max(...known.map((b) => b.hi));
  // A week without rain has no height, and still a scale.
  if (adds) return { min: Math.min(0, lo), max: Math.max(0, hi) || (lo < 0 ? 0 : 1) };
  const span = Math.max(hi - lo, minSpanFor(unit, hi)) * 1.2;
  return { min: (lo + hi - span) / 2, max: (lo + hi + span) / 2 };
}

const RANK = { idle: 0, ok: 0, info: 0, stale: 0, warn: 1, alarm: 2 } as const;

// A bar per day, today last and solid.
export const DayBars: FC<DayBarsProps> = (props) => {
  const { days, formats, unit, adds, thresholds, average, plain = false, width } = props;
  const { locale } = useHassEnv();
  const { h } = usePaneSize();
  const slot = usePaneValue((box) => Math.floor(((width ?? chartWidth(box)) / days.length) * 2) / 2);
  // A pane dragged low has 28px of bars. A number on each would be most of it.
  const tall = usePaneValue(
    (box) => width != null || paneSizeFor(box.w, box.h).h !== 'regular' || roomUnderLead(box) >= 80,
  );
  const bars = days.map((d) => barOf(d, adds));
  const { min, max } = scaleOf(bars, adds, unit);
  const at = (v: number) => ((v - min) / (max - min)) * 100;
  const signed = adds && min < 0;
  // The highest has its number, and the lowest where that is not simply the least of them.
  const nth = (pick: (b: Bar) => number, better: (a: number, b: number) => boolean) =>
    bars.reduce((best, b, i) => (b && (best < 0 || better(pick(b), pick(bars[best]!))) ? i : best), -1);
  const top = nth(
    (b) => b.hi,
    (a, b) => a > b,
  );
  const bottom =
    signed || !adds
      ? nth(
          (b) => b.lo,
          (a, b) => a < b,
        )
      : -1;
  // One of few has the digits of a figure, and one of many those of a cell.
  const { mark, edge, exact } = formats;
  const texts = bars.flatMap((b) => (b ? [edge(b.hi), edge(b.lo)] : []));
  const every = tall && Math.max(...texts.map(lineWidth)) + 6 <= slot;
  const flat = !adds && bars.every((b) => b == null || edge(b.hi) === edge(b.lo));

  // A name under every bar, or its first letter, or the date of every week that
  // has room for one.
  const weeks = Math.max(1, Math.ceil(DATE_PX / (7 * Math.max(1, slot))));
  const nameOf = (d: DayValue, i: number): string => {
    if (slot >= NAME_PX) return weekdayText(d.from, 'short', locale);
    if (slot >= LETTER_PX) return weekdayText(d.from, 'narrow', locale);
    const roomBefore = (i + 1) * slot >= DATE_PX - 6;
    return (days.length - 1 - i) % (7 * weeks) === 0 && roomBefore
      ? formatDate(d.from, { locale: floating(locale), year: false })
      : '';
  };

  const classes = ['day-bars', plain ? 'day-bars--plain' : 'chart-first'];
  if (!plain && (h !== 'short' || width != null)) classes.push('day-bars--well');
  if (!plain && (signed || !adds)) classes.push('day-bars--footed');
  const averaged = !plain && adds && !signed && average != null;
  // The number of the average stands behind the last bar, and is as wide as it is: that of a
  // meter in Wh hung over the edge.
  const style = averaged
    ? { '--day-bars-side': `${Math.ceil(lineWidth(mark(average)) * 0.95) + LABEL_AIR}px` }
    : undefined;
  return (
    <div className={classes.join(' ')} style={style as CSSProperties}>
      <div className="day-bars__plot">
        <div className="day-bars__cols">
          {signed && !plain && <span className="day-bars__zero" style={{ bottom: `${at(0)}%` }} />}
          {days.map((d, i) => {
            const bar = bars[i];
            const verdicts =
              bar && (adds ? [bar.mark] : [bar.lo, bar.hi]).map((v) => evaluateThresholds(v, thresholds));
            const verdict = verdicts?.reduce((a, b) => (RANK[b] > RANK[a] ? b : a));
            const tone = verdict === 'warn' || verdict === 'alarm' ? ` day-bars__bar--${verdict}` : '';
            const under = adds && bar != null && bar.mark < 0;
            const kind = `${adds ? '' : ' is-span'}${under ? ' is-under' : ''}${d.today ? ' is-today' : ''}`;
            // What today came to so far is the big number of the pane.
            const isNumbered = !plain && !(adds && d.today);
            const isTop = isNumbered && (every || i === top);
            const isBottom = isNumbered && !flat && (every || i === bottom);
            return (
              <div key={d.from} className="day-bars__col" title={dayTitle(d, exact, unit, locale)}>
                {bar && (
                  <span
                    className={`day-bars__bar${tone}${kind}`}
                    style={{ bottom: `${at(bar.lo)}%`, height: `${at(bar.hi) - at(bar.lo)}%` }}
                  >
                    {!adds && bar.hi > bar.lo && (
                      <i
                        className="day-bars__mean"
                        style={{ bottom: `${((bar.mark - bar.lo) / (bar.hi - bar.lo)) * 100}%` }}
                      />
                    )}
                    {isTop && !under && <b className="day-bars__num">{edge(bar.hi)}</b>}
                    {isBottom && (under || !adds) && <b className="day-bars__num is-low">{edge(bar.lo)}</b>}
                  </span>
                )}
              </div>
            );
          })}
          {averaged && (
            // Across the bars it runs into the numbers that stand on them: a bar a little
            // under the average has its number just there. Then it is a mark at the edge.
            <span
              className={`day-bars__average${every ? ' is-mark' : ''}`}
              style={{ bottom: `${at(average)}%` }}
            >
              <b>{mark(average)}</b>
            </span>
          )}
        </div>
      </div>
      {!plain && (
        <div className="day-bars__axis" aria-hidden>
          {days.map((d, i) => (
            <span key={d.from} className={d.today ? 'is-today' : undefined}>
              <i className={slot < LETTER_PX ? 'is-date' : undefined}>{nameOf(d, i)}</i>
            </span>
          ))}
        </div>
      )}
    </div>
  );
};
