import { useSyncExternalStore } from 'react';
import { MINUTE_MS, type StateSegment } from '../../hass';
import type { FormatLocale } from '../../format/locale';
import { formatSince } from '../../format/time';
import type { HassEntity } from '../../types';
import { usePaneSize } from '../../layout/PaneContext';
import { heldSince, heldText, type Held } from './spells';

// One timer for everything on a pane that ages by itself ("12 min", the right
// edge of a trend). It runs only while something is subscribed.
//
// Notes to self: these hooks return a value that stays the same between
// changes, so a tick re-renders only the panes whose text really moved. Do not
// add a useNow() that hands out raw milliseconds: every pane using it would
// render on every tick.
const TICK_MS = 15_000;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  timer ??= setInterval(() => {
    for (const l of [...listeners]) l();
  }, TICK_MS);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer != null) {
      clearInterval(timer);
      timer = null;
    }
  };
}

// The end of the current minute, epoch ms. The same clock the history cache
// cuts its windows with (HistoryCache.read), so a trend and its data agree on
// where "now" is.
export function useMinute(): number {
  return useSyncExternalStore(subscribe, () => (Math.floor(Date.now() / MINUTE_MS) + 1) * MINUTE_MS);
}

// How long an entity has been in its state, for the header and for the line
// under a state word. `segments` is its on/off history (useStateWindow): that is
// what tells a real change from Home Assistant starting up again.
//   held   "35 min", "41 d", "over 7 d". Empty when there is no entity. Pass an
//          empty list for an entity whose history you do not read.
//   line   "Since 4:32 PM", or "For 35 min" in a phone half pane.
export function useHeld(
  entity: HassEntity | null | undefined,
  segments: readonly StateSegment[],
  locale: FormatLocale | undefined,
): { held: string; line: string } {
  const { w } = usePaneSize();
  const changed = entity ? Date.parse(entity.last_changed) : NaN;
  const at = Number.isFinite(changed) ? heldSince(entity!.state, changed, segments) : null;
  const read = () => (at ? heldText(at, Date.now(), locale) : '');
  const held = useSyncExternalStore(subscribe, read);
  if (!at) return { held: '', line: '' };
  const since = w !== 'narrow' && !at.atLeast;
  return { held, line: since ? `Since ${formatSince(at.since, { locale })}` : `For ${held}` };
}

// The same for the rows of a list: "35 min" for each, '' where it is not known.
// `held` comes from heldSince(), one per row.
export function useAges(held: readonly (Held | null)[], locale: FormatLocale | undefined): string[] {
  // One string, so the list renders when an age changed and not on every tick.
  const text = useSyncExternalStore(subscribe, () =>
    held.map((h) => (h ? heldText(h, Date.now(), locale) : '')).join('\n'),
  );
  return text.split('\n');
}
