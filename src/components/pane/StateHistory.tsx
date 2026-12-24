import type { FC } from 'react';
import { formatClock, formatElapsed, formatSince } from '../../format/time';
import { DAY_MS, MINUTE_MS, useHassEnv, useStateHistory, type StateSegment } from '../../hass';
import { usePaneSize, usePaneValue } from '../../layout/PaneContext';
import { useMinute } from './clock';
import { ROW_PX, daysThatFit, roomUnderLead } from './fit';
import { ListSlot } from './ListSlot';
import { useFoot } from './room';
import { splitDays } from './stateDays';
import { StateStrip, type StripTone } from './StateStrip';
import { Stats } from './Stats';
import type { Stat } from './statText';

const WEEK = 7;
const DAYS = { S: 1, M: 1, W: 3, L: WEEK, T: WEEK, XL: WEEK } as const;

// The on/off history a pane of this size can show: a day at S and M, three days
// in a strip, a week from there up. One hook for the picture, the figures and
// the time in state, so a pane makes one history request and not three.
// Notes to self: more than a day is only asked for where it is shown. `days`
// overrides it, for a pane whose block is something else (Network's traffic).
export function useStateWindow(entityId: string, days?: number): readonly StateSegment[] {
  const { cls } = usePaneSize();
  return useStateHistory(entityId, (days ?? DAYS[cls]) * DAY_MS);
}

// Enough of the last day is known to draw it. A strip that is hatched for all
// but the last twenty minutes says nothing; the tile then passes no flex.
export function hasStateHistory(segments: readonly StateSegment[]): boolean {
  if (segments.length === 0) return false;
  return segments[segments.length - 1].end - segments[0].start >= DAY_MS / 2;
}

// A list of one or two changes says what the hero and the line under it already
// said, beside an empty half pane.
const MIN_LOG = 3;
const MIN_DAYS = 3;
const STRIP_PX = 28; // the bar and its two labels
const STRIP_GAP = 8;

interface StateHistoryProps {
  // From useStateWindow, unchanged.
  segments: readonly StateSegment[];
  tone: (state: string) => StripTone;
  // The word for a state, the same one the hero uses.
  word: (state: string) => string;
  // Shown under the strip at M, where the pane has no attrs slot.
  stats: readonly Stat[];
}

// The flex block of a pane whose hero is a word. What it is depends on the
// room: one day as a strip and two figures (M), three days (W), a week with a
// row per day (T, L), the week beside the list of changes (XL).
// Pass it only when something happened (quietText in spells.ts is the other
// case): a blank bar looks like a field somebody forgot to fill in.
export const StateHistory: FC<StateHistoryProps> = ({ segments, tone, word, stats }) => {
  const { cls } = usePaneSize();
  const days = DAYS[cls];
  const foot = useFoot();
  const rows = usePaneValue((box) =>
    Math.max(0, Math.floor((roomUnderLead(box, foot) - STRIP_PX - STRIP_GAP) / ROW_PX)),
  );
  const dayRows = usePaneValue((box) => daysThatFit(box, days, foot));
  if (segments.length === 0) return null;
  // Over two rows of controls there is room for a day or two, which is no week.
  // The last 24 hours then, as at M.
  if (days === 1 || (foot > 0 && dayRows < MIN_DAYS)) {
    return (
      <div className="state-history">
        <StateStrip segments={segments} windowMs={DAY_MS} tone={tone} />
        {days === 1 && <Stats items={stats.slice(0, rows)} as="rows" />}
      </div>
    );
  }
  const grid = <StateDays segments={segments} tone={tone} days={dayRows} />;
  // The first segment is what was already going on when the window opened.
  // Nobody knows when that began, so it is not a change and not in the list.
  const changes = segments.slice(1);
  if (cls !== 'XL' || changes.length < MIN_LOG) return grid;
  return (
    <div className="pane-split">
      <div>{grid}</div>
      <div>
        <StateLog segments={changes} word={word} tone={tone} />
      </div>
    </div>
  );
};

const newestFirst = (segments: readonly StateSegment[]) => [...segments].reverse();

// Every change, newest first: when, what, for how long.
export const StateLog: FC<{
  segments: readonly StateSegment[];
  word: (state: string) => string;
  tone: (state: string) => StripTone;
}> = ({ segments, word, tone }) => {
  const { locale } = useHassEnv();
  return (
    <ListSlot
      rows={newestFirst(segments)}
      render={(s) => (
        <div key={s.start} className={`state-log__row${tone(s.state) === 'rest' ? '' : ' is-active'}`}>
          <span className="state-log__when">{formatSince(s.start, { locale })}</span>
          <span className="state-log__word">{word(s.state)}</span>
          <span className="state-log__for">{formatElapsed(s.end - s.start, { locale })}</span>
        </div>
      )}
    />
  );
};

const DAY_NAMES = new Map<string, Intl.DateTimeFormat>();
function dayName(ms: number, language: string | undefined): string {
  const key = language ?? '';
  let f = DAY_NAMES.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(language, { weekday: 'short' });
    DAY_NAMES.set(key, f);
  }
  return f.format(ms);
}

// The last few days, one row each, midnight to midnight. A habit (the garage
// opens at eight and at six) shows as a column.
export const StateDays: FC<{
  segments: readonly StateSegment[];
  tone: (state: string) => StripTone;
  days: number;
}> = ({ segments, tone, days: count }) => {
  const { locale } = useHassEnv();
  const now = useMinute();
  const known = segments[0].start;
  // `now` is the end of this minute. Taken as it is, the last minute before
  // midnight would already be tomorrow, and drop the oldest day.
  // A recorder that starts on Tuesday gets no row for Monday.
  const days = splitDays(segments, now - MINUTE_MS, count).filter((day) => day.to > known);
  return (
    <div className="state-days">
      {days.map((day) => {
        const at = (t: number) => ((Math.min(t, now) - day.from) / (day.to - day.from)) * 100;
        // Today's track stops at now: the rest of it has not happened.
        const width = at(day.to);
        const pos = (t: number) => `${(at(t) / width) * 100}%`;
        const runs = day.segments
          .map((s) => ({ ...s, kind: tone(s.state) }))
          .filter((s) => s.kind !== 'rest');
        if (known > day.from) runs.unshift({ state: '', start: day.from, end: known, kind: 'gap' });
        return (
          <div key={day.from} className={`state-days__row${now <= day.to ? ' is-today' : ''}`}>
            <span className="state-days__name">{dayName(day.from, locale?.language)}</span>
            <div className="state-strip__track" style={{ width: `${width}%` }}>
              {runs.map((s) => (
                <span
                  key={s.start}
                  className={`state-strip__run state-strip__run--${s.kind}`}
                  style={{ left: pos(s.start), width: `${((at(s.end) - at(s.start)) / width) * 100}%` }}
                />
              ))}
            </div>
          </div>
        );
      })}
      <div className="state-days__foot" aria-hidden>
        {[0, 6, 12, 18].map((hour) => (
          <span key={hour}>{formatClock(new Date(2026, 0, 1, hour), { locale }).replace(':00', '')}</span>
        ))}
      </div>
    </div>
  );
};
