import type { FC } from 'react';
import type { StateSegment } from '../../hass';
import { spanLabel } from './trend';

// What a stretch of time looked like. 'rest' is the quiet state and shows as
// the bare track, 'gap' is a stretch with no known state.
export type StripTone = 'rest' | 'active' | 'warn' | 'alarm' | 'gap';

interface StateStripProps {
  // From useStateHistory(entityId, windowMs), same window here.
  segments: readonly StateSegment[];
  windowMs: number;
  tone: (state: string) => StripTone;
  // Only the bar: in a list, where one axis under the last row serves them all.
  bare?: boolean;
}

// The on/off history of a word: a bar for every stretch it was open, on or
// tripped. The digital channel to TrendSlot's analog one. Only for a stretch in
// which something happened, see StateHistory.
export const StateStrip: FC<StateStripProps> = ({ segments, windowMs, tone, bare = false }) => {
  if (segments.length === 0) return null;
  const end = segments[segments.length - 1].end;
  const start = end - windowMs;
  const at = (t: number) => Math.round(Math.max(0, ((t - start) / windowMs) * 100) * 100) / 100;
  // Before the first known state: hatched, so it does not read as "closed".
  const unknownUntil = at(segments[0].start);
  return (
    <div className="state-strip">
      <div className="state-strip__track">
        {unknownUntil > 1 && (
          <span
            className="state-strip__run state-strip__run--gap"
            style={{ left: 0, width: `${unknownUntil}%` }}
          />
        )}
        {segments.map((s) => {
          const kind = tone(s.state);
          if (kind === 'rest') return null;
          return (
            <span
              key={s.start}
              className={`state-strip__run state-strip__run--${kind}`}
              style={{ left: `${at(s.start)}%`, width: `${at(s.end) - at(s.start)}%` }}
            />
          );
        })}
      </div>
      {!bare && (
        <div className="state-strip__foot" aria-hidden>
          <span>{spanLabel(windowMs)}</span>
          <span>Now</span>
        </div>
      )}
    </div>
  );
};
