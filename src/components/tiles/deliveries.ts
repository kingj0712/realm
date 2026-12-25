import type { StateSegment } from '../../hass';
import { parseNumber } from '../../format/value';

export interface Delivery {
  at: number;
  count: number;
}

// When something came, newest first, from the history of the count in the box: every
// time it went up. Emptying the box takes it down and is not a delivery.
// Notes to self: a rise from "unknown" is Home Assistant starting, so a stretch
// without a number is skipped over and not counted from zero.
export function deliveries(segments: readonly StateSegment[]): Delivery[] {
  const out: Delivery[] = [];
  let before: number | null = null;
  for (const s of segments) {
    const count = parseNumber(s.state);
    if (count == null) continue;
    const more = before == null ? 0 : Math.round(count - before);
    if (more > 0) out.unshift({ at: s.start, count: more });
    before = count;
  }
  return out;
}
