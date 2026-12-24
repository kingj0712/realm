import type { HassEntity } from '../types';
import type { DemoHistoryProvider } from './HistoryCache';
import { HOUR_MS, MINUTE_MS, parseNumericState, type RawPoint } from './historySeries';

// Generated history for demo entities.
//
// It has to be the same picture every time it is read (a chart that reshuffles
// on every render is worse than no chart), so nothing here calls
// Math.random(): each entity gets its own random stream seeded from its
// entity_id. The series is built BACKWARD from the entity's current state at
// its last_changed, which gives three things for free: it ends exactly on the
// value the tile shows, asking for a longer window later only adds older
// points, and reloading the page draws the same shape.
//
// Notes to self: this is the only demo history generator. MockHass.ts used to
// have its own (fakeHistory, a point-count walk). Its good part, the limits by
// device class and unit, lives here now as historyLimits. Do not grow a
// second generator next to this one.

// One generated numeric sample every 5 minutes.
export const DEMO_STEP_MS = 5 * MINUTE_MS;
// How hard each step is pulled back toward the current value. Without it a
// random walk drifts without limit, which looks fine over 24h and absurd
// over a week. With it the series wanders roughly 6% around the value.
const DEMO_PULL = 0.03;
// A track never grows past this many points (about 69 days of 5 minute steps).
const MAX_TRACK_POINTS = 20_000;

// States that flip back and forth in a demo timeline.
const DEMO_OPPOSITE: Record<string, string> = {
  on: 'off',
  off: 'on',
  open: 'closed',
  closed: 'open',
  locked: 'unlocked',
  unlocked: 'locked',
  home: 'not_home',
  not_home: 'home',
};

// FNV-1a. Only needs to spread entity ids across the 32-bit seed space.
function hashString(text: string): number {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

// mulberry32: tiny seeded generator, returns numbers in [0, 1).
function seededRandom(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The range a made-up history must stay inside, from what the entity says it
// measures. Either end can be infinite.
// Notes to self: without this a power sensor reading 0.3 kW dipped below zero
// and a battery at 98% drew a line past 100.
export function historyLimits(current: number, attrs: Record<string, unknown>): { lo: number; hi: number } {
  const unit = attrs.unit_of_measurement;
  const cls = attrs.device_class;
  let lo = -Infinity;
  let hi = Infinity;
  if (unit === '%' || cls === 'humidity' || cls === 'battery' || cls === 'moisture') {
    lo = 0;
    hi = 100;
  } else if (unit === '°') {
    // A bearing, like wind direction.
    lo = 0;
    hi = 360;
  } else if (cls !== 'temperature' && unit !== '°F' && unit !== '°C' && current >= 0) {
    // Power, energy, speed, pressure, weight, counts: none of them go below
    // zero. Temperatures can, and so can anything already reading negative
    // (battery power while charging), so those are left open.
    lo = 0;
  }
  // Never fence out the reading itself.
  return { lo: Math.min(lo, current), hi: Math.max(hi, current) };
}

function oppositeState(entity: HassEntity): string | null {
  const flip = DEMO_OPPOSITE[entity.state];
  if (flip) return flip;
  // People and trackers sitting in a named zone ("away", "Work") came from home.
  const domain = entity.entity_id.split('.')[0];
  if (domain === 'person' || domain === 'device_tracker') return 'home';
  return null;
}

// One entity's generated past. `points` is newest first; `older` makes the
// next point further back, or is null when the state never changes.
interface Track {
  points: RawPoint[];
  older: (() => RawPoint) | null;
}

function startTrack(entity: HassEntity, now: number): Track {
  const random = seededRandom(hashString(entity.entity_id));
  const changed = Date.parse(entity.last_changed);
  // The newest point is the current state, taking effect when the entity
  // says it last changed (never later than the window being asked for).
  let t = Number.isFinite(changed) ? Math.min(changed, now) : now;
  const points: RawPoint[] = [{ t, s: entity.state }];

  const current = parseNumericState(entity.state);
  if (current != null) {
    // Mean-reverting walk: each older sample steps randomly and is pulled
    // back toward the current value. The newest generated sample is one
    // ordinary step away from the reading, so the line never ends in a cliff.
    const swing = Math.max(Math.abs(current) * 0.05, 0.5);
    const { lo, hi } = historyLimits(current, entity.attributes);
    let value = current;
    return {
      points,
      older: () => {
        t -= DEMO_STEP_MS;
        value += (current - value) * DEMO_PULL + (random() - 0.5) * swing;
        // Clamp the walk itself, not just the output, so it leaves a limit
        // as soon as the next step points away from it.
        value = Math.min(hi, Math.max(lo, value));
        return { t, s: value.toFixed(2) };
      },
    };
  }

  const other = oppositeState(entity);
  if (other == null) return { points, older: null };
  // On/off style timeline: alternate between the current state and its
  // opposite, each spell lasting 20 minutes to 6 hours.
  let state = entity.state;
  return {
    points,
    older: () => {
      t -= Math.round((1 / 3 + random() * (6 - 1 / 3)) * HOUR_MS);
      state = state === entity.state ? other : entity.state;
      return { t, s: state };
    },
  };
}

// Build the demo provider for a store. `getEntity` is how it reads the
// current state the series has to end on.
export function createDemoHistory(getEntity: (entityId: string) => HassEntity | null): DemoHistoryProvider {
  const tracks = new Map<string, Track>();
  return (entityId, startMs, endMs) => {
    let track = tracks.get(entityId);
    if (!track) {
      const entity = getEntity(entityId);
      if (!entity) return [];
      track = startTrack(entity, endMs);
      tracks.set(entityId, track);
    }
    // Grow backward until one point sits at or before the window start, so
    // the window opens with a known state (the carry-in).
    while (
      track.older &&
      track.points.length < MAX_TRACK_POINTS &&
      track.points[track.points.length - 1].t > startMs
    ) {
      track.points.push(track.older());
    }
    const out: RawPoint[] = [];
    for (let i = track.points.length - 1; i >= 0; i -= 1) {
      const point = track.points[i];
      if (point.t > endMs) break;
      // Keep the window plus the single newest point before it.
      if (point.t >= startMs || i === 0 || track.points[i - 1].t > startMs) out.push(point);
    }
    return out;
  };
}
