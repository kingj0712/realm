import type { FormatLocale } from '../../format/locale';
import { dayStart } from '../../format/zone';
import type { StateSegment } from '../../hass';

// One calendar day of a state's history, for StateDays. `from` and `to` are
// the local midnights around it (a daylight saving day is 23 or 25 hours).
export interface StateDay {
  from: number;
  to: number;
  segments: StateSegment[];
}

// The last `count` local days, oldest first, today last. A segment that crosses
// midnight is cut there, so each row stands alone.
export function splitDays(
  segments: readonly StateSegment[],
  now: number,
  count: number,
  locale?: FormatLocale,
): StateDay[] {
  const midnight = (offset: number) => dayStart(now, offset, locale);
  return Array.from({ length: count }, (_, i) => {
    const from = midnight(i - count + 1);
    const to = midnight(i - count + 2);
    return {
      from,
      to,
      segments: segments
        .filter((s) => s.end > from && s.start < to)
        .map((s) => ({ state: s.state, start: Math.max(s.start, from), end: Math.min(s.end, to) })),
    };
  });
}
