import type { HassEntity } from '../types';
import type { DemoHistoryProvider } from './HistoryCache';
import { DAY_MS, HOUR_MS, MINUTE_MS, meterKind, parseNumericState, type RawPoint } from './historySeries';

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

// Stores that go down steadily until somebody fills them, in percent a day.
// Notes to self: a random walk drew a fuel tank that gained oil overnight, and
// no days-left figure can come out of that. These four burn down in a saw
// tooth, so the demo tanks show a real projection from their own history.
const DEMO_BURN_PER_DAY: Record<string, number> = {
  'sensor.fuel_oil_level': 0.9,
  'sensor.fuel_oil_tank': 0.9,
  'sensor.propane_level': 0.55,
  'sensor.softener_salt': 1.1,
  // Below zero it fills up: a disk only ever does.
  'sensor.ha_disk': -0.3,
  'sensor.nas_storage': -0.2,
  // Nectar coming in: the +2.8 lb a week the demo digest tells of.
  'sensor.beehive_weight': -0.4,
};
// How far a reading breathes in a day, on top of that. A hive is lightest in
// the middle of the afternoon, with its foragers out.
const DEMO_DAY_WAVE: Record<string, number> = { 'sensor.beehive_weight': 0.35 };
// Something holds these where they are: ten thousand bees keep a brood nest within
// a degree, and a room with a thermostat drifts a degree or two, not ten.
const DEMO_STEADY: Record<string, number> = {
  'sensor.beehive_temp': 0.2,
  'sensor.main_floor_temperature': 0.2,
};
// A speed test runs every three hours and its result stands until the next one.
const DEMO_SLOW_STEP: Array<[RegExp, number]> = [[/^sensor\.speedtest_/, 3 * HOUR_MS]];
// Idle most of the day and busy for minutes at a time.
const DEMO_BUSY = /_cpu$/;
// Going back in time the level climbs to this, and before that the tank was
// nearly empty: that step is the delivery.
const DEMO_FULL = 92;
const DEMO_REFILL_AT = 21;

// Meters: what they count on an ordinary day, and what the sun takes off that. One that is
// not in here counts as much as its state says, or a random walk would have it run back.
const DEMO_PER_DAY: Record<string, { use: number; sun: number }> = {
  'sensor.house_meter': { use: 14, sun: 0 },
  'sensor.grid_meter': { use: 13, sun: 16 },
};
// How a house uses its power around the clock, from midnight on. The average is one.
const USE_BY_HOUR = [
  0.4, 0.4, 0.4, 0.4, 0.4, 0.5, 1.1, 1.6, 1.3, 0.9, 0.8, 0.9, 1.1, 0.9, 0.8, 0.9, 1.2, 1.8, 2.1, 1.9, 1.5,
  1.2, 0.9, 0.6,
];

// Boxes that fill up around lunch and are emptied before dinner.
const DEMO_MAILBOXES = new Set(['sensor.mailbox', 'sensor.mailbox_barn']);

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
  docked: 'cleaning',
  cleaning: 'docked',
};

// Machines that run now and then: the state at work, and the least and most it
// lasts at rest and at work.
interface DemoCycle {
  rest: string;
  work: string;
  restMs: [number, number];
  workMs: [number, number];
}
const DEMO_CYCLES: Record<string, DemoCycle> = {
  // The weekly self test.
  'sensor.generator': {
    rest: 'standby',
    work: 'exercising',
    restMs: [6.95 * DAY_MS, 7.05 * DAY_MS],
    workMs: [18 * MINUTE_MS, 22 * MINUTE_MS],
  },
  'sensor.washing_machine': {
    rest: 'idle',
    work: 'running',
    restMs: [9 * HOUR_MS, 50 * HOUR_MS],
    workMs: [55 * MINUTE_MS, 75 * MINUTE_MS],
  },
  'sensor.dryer': {
    rest: 'idle',
    work: 'running',
    restMs: [9 * HOUR_MS, 50 * HOUR_MS],
    workMs: [50 * MINUTE_MS, 80 * MINUTE_MS],
  },
  'sensor.dishwasher': {
    rest: 'idle',
    work: 'running',
    restMs: [18 * HOUR_MS, 29 * HOUR_MS],
    workMs: [85 * MINUTE_MS, 95 * MINUTE_MS],
  },
  'sensor.oven': {
    rest: 'off',
    work: 'preheating',
    restMs: [18 * HOUR_MS, 30 * HOUR_MS],
    workMs: [35 * MINUTE_MS, 70 * MINUTE_MS],
  },
  'sensor.stovetop': {
    rest: 'off',
    work: 'on',
    restMs: [5 * HOUR_MS, 19 * HOUR_MS],
    workMs: [10 * MINUTE_MS, 40 * MINUTE_MS],
  },
  'sensor.microwave': {
    rest: 'idle',
    work: 'running',
    restMs: [2 * HOUR_MS, 9 * HOUR_MS],
    workMs: [2 * MINUTE_MS, 6 * MINUTE_MS],
  },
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
  const cycle = DEMO_CYCLES[entity.entity_id];
  if (cycle) return entity.state === cycle.rest ? cycle.work : cycle.rest;
  const flip = DEMO_OPPOSITE[entity.state];
  if (flip) return flip;
  // People and trackers sitting in a named zone ("away", "Work") came from home.
  const domain = entity.entity_id.split('.')[0];
  if (domain === 'person' || domain === 'device_tracker') return 'home';
  return null;
}

// Sensors that should almost never fire, and things that are open for minutes
// and shut for hours. Everything else flips on the even spells below.
const HAZARDS = new Set(['smoke', 'gas', 'carbon_monoxide', 'moisture', 'safety', 'problem', 'tamper']);
const OPENINGS = new Set(['door', 'window', 'garage_door', 'opening', 'garage', 'gate', 'lock']);
const RESTING = new Set(['off', 'closed', 'locked']);

// How long one spell of `state` lasted. Without the device classes a demo
// smoke detector had been going off for half of yesterday.
function spellMs(entity: HassEntity, state: string, random: () => number): number {
  const between = (lo: number, hi: number) => Math.round(lo + random() * (hi - lo));
  const cycle = DEMO_CYCLES[entity.entity_id];
  if (cycle) return between(...(state === cycle.rest ? cycle.restMs : cycle.workMs));
  const cls = String(entity.attributes.device_class ?? '');
  const resting = RESTING.has(state);
  // A robot goes out once a day, for half an hour or so.
  if (state === 'cleaning') return between(25 * MINUTE_MS, 65 * MINUTE_MS);
  if (state === 'docked') return between(18 * HOUR_MS, 27 * HOUR_MS);
  // People sleep at home and work somewhere else.
  if (entity.entity_id.startsWith('person.'))
    return state === 'home' ? between(4 * HOUR_MS, 15 * HOUR_MS) : between(HOUR_MS, 9 * HOUR_MS);
  // Sprinklers water for twenty minutes or so at the same hour every day.
  if (entity.entity_id.startsWith('switch.irrigation_'))
    return resting
      ? between(DAY_MS - 29 * MINUTE_MS, DAY_MS - 21 * MINUTE_MS)
      : between(20 * MINUTE_MS, 30 * MINUTE_MS);
  if (HAZARDS.has(cls)) return resting ? between(3 * DAY_MS, 9 * DAY_MS) : between(10 * MINUTE_MS, HOUR_MS);
  if (OPENINGS.has(cls))
    return resting ? between(HOUR_MS, 7 * HOUR_MS) : between(2 * MINUTE_MS, 25 * MINUTE_MS);
  return between(20 * MINUTE_MS, 6 * HOUR_MS);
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
  if (current != null && DEMO_MAILBOXES.has(entity.entity_id)) {
    // A count, not a level: something came around lunch, somebody took it in
    // before dinner, and on some days nothing came. Built from the clock and not
    // from the state's age, so it reads as a mailman's week.
    let full = current > 0;
    return {
      points,
      older: () => {
        const d = new Date(t);
        if (full) {
          // What came before this delivery: an empty box since last evening.
          d.setDate(d.getDate() - (random() < 0.25 ? 2 : 1));
          d.setHours(17, 10 + Math.floor(random() * 45), 0, 0);
        } else {
          d.setHours(13, 5 + Math.floor(random() * 50), 0, 0);
          if (d.getTime() >= t) d.setDate(d.getDate() - 1);
        }
        t = d.getTime();
        full = !full;
        return { t, s: full ? String(1 + Math.floor(random() * 3)) : '0' };
      },
    };
  }
  if (current != null && meterKind(entity.attributes)) {
    const { use, sun } = DEMO_PER_DAY[entity.entity_id] ?? { use: Math.abs(current) || 1, sun: 0 };
    let value = current;
    let day = -1;
    let [busy, clear] = [1, 1];
    return {
      points,
      older: () => {
        t -= DEMO_STEP_MS;
        const at = new Date(t);
        if (at.getDate() !== day) {
          day = at.getDate();
          // A day out, and one with the oven on. A gray one, and one without a cloud.
          busy = 0.6 + random() * 0.9;
          clear = random() < 0.35 ? 0.2 : 0.7 + random() * 0.6;
        }
        const hour = at.getHours() + at.getMinutes() / 60;
        const light = Math.max(0, Math.sin(((hour - 7) / 10) * Math.PI)) * (hour > 7 && hour < 17 ? 3.6 : 0);
        const perDay = use * busy * USE_BY_HOUR[at.getHours()] * (0.7 + random() * 0.6) - sun * clear * light;
        value -= (perDay * DEMO_STEP_MS) / DAY_MS;
        return { t, s: value.toFixed(2) };
      },
    };
  }
  if (current != null) {
    // Mean-reverting walk: each older sample steps randomly and is pulled
    // back toward the current value. The newest generated sample is one
    // ordinary step away from the reading, so the line never ends in a cliff.
    // Network traffic moves a lot more than a temperature does.
    const jumpy = entity.attributes.device_class === 'data_rate' ? 5 : 1;
    const busy = DEMO_BUSY.test(entity.entity_id) ? 8 : 1;
    const swing =
      Math.max(Math.abs(current) * 0.05, 0.5) * jumpy * busy * (DEMO_STEADY[entity.entity_id] ?? 1);
    const limits = historyLimits(current, entity.attributes);
    const { lo } = limits;
    // A line reads about its best when nothing else is using it, so the past
    // dips under the present and hardly ever tops it.
    const hi = jumpy > 1 ? current * 1.02 : limits.hi;
    let value = current;
    const stepMs = DEMO_SLOW_STEP.find(([id]) => id.test(entity.entity_id))?.[1] ?? DEMO_STEP_MS;
    const burn = DEMO_BURN_PER_DAY[entity.entity_id];
    if (burn) {
      const swell = DEMO_DAY_WAVE[entity.entity_id] ?? 0;
      // Highest at dawn. Relative to now, so the series still ends on the reading.
      const wave = (at: number) => swell * Math.cos(((at - 5 * HOUR_MS) / DAY_MS) * 2 * Math.PI);
      const ends = wave(t - new Date(t).getTimezoneOffset() * MINUTE_MS);
      const perStep = (burn * DEMO_STEP_MS) / DAY_MS;
      // Some days use half the average and some one and a half times: a mild
      // day, a cold one.
      let day = -1;
      let weather = 1;
      return {
        points,
        older: () => {
          t -= DEMO_STEP_MS;
          const today = Math.floor(t / DAY_MS);
          if (today !== day) {
            day = today;
            weather = 0.4 + random() * 1.2;
          }
          value += perStep * weather;
          if (value > DEMO_FULL) value = DEMO_REFILL_AT;
          const local = t - new Date(t).getTimezoneOffset() * MINUTE_MS;
          return { t, s: (value + wave(local) - ends).toFixed(2) };
        },
      };
    }
    return {
      points,
      older: () => {
        t -= stepMs;
        // Each test stands on its own: most near the best, now and then a bad one.
        if (stepMs > DEMO_STEP_MS) return { t, s: (current * (1.02 - 0.18 * random() ** 6)).toFixed(2) };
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
  // opposite, each spell as long as spellMs() says.
  let state = entity.state;
  return {
    points,
    older: () => {
      // Going back one point lands on the start of the spell before, which
      // held the other state.
      state = state === entity.state ? other : entity.state;
      t -= spellMs(entity, state, random);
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
