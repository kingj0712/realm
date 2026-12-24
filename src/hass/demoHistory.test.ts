import { describe, expect, it } from 'vitest';
import type { HassEntity } from '../types';
import { DEMO_STEP_MS, createDemoHistory, historyLimits } from './demoHistory';
import { DAY_MS, HOUR_MS, MINUTE_MS } from './historySeries';

const NOW = Date.UTC(2026, 11, 24, 12, 0, 0);

function entity(
  entityId: string,
  state: string,
  changedMs: number = NOW - 7 * MINUTE_MS,
  attributes: Record<string, unknown> = {},
): HassEntity {
  const stamp = new Date(changedMs).toISOString();
  return {
    entity_id: entityId,
    state,
    attributes,
    last_changed: stamp,
    last_updated: stamp,
    context: { id: 'ctx', user_id: null, parent_id: null },
  };
}

function provider(...entities: HassEntity[]) {
  const pool = new Map(entities.map((e) => [e.entity_id, e]));
  return createDemoHistory((id) => pool.get(id) ?? null);
}

describe('createDemoHistory', () => {
  it('is the same series every time it is asked', () => {
    const demo = provider(entity('sensor.a', '72'));
    const first = demo('sensor.a', NOW - DAY_MS, NOW);
    expect(demo('sensor.a', NOW - DAY_MS, NOW)).toEqual(first);
  });

  it('is the same series in a fresh provider (seeded by entity id)', () => {
    const one = provider(entity('sensor.a', '72'))('sensor.a', NOW - DAY_MS, NOW);
    const two = provider(entity('sensor.a', '72'))('sensor.a', NOW - DAY_MS, NOW);
    expect(two).toEqual(one);
  });

  it('gives different entities different series', () => {
    const demo = provider(entity('sensor.a', '72'), entity('sensor.b', '72'));
    const a = demo('sensor.a', NOW - DAY_MS, NOW).map((point) => point.s);
    const b = demo('sensor.b', NOW - DAY_MS, NOW).map((point) => point.s);
    expect(a).not.toEqual(b);
  });

  it('ends on the current state at last_changed', () => {
    const rows = provider(entity('sensor.a', '72.5'))('sensor.a', NOW - DAY_MS, NOW);
    expect(rows[rows.length - 1]).toEqual({ t: NOW - 7 * MINUTE_MS, s: '72.5' });
  });

  it('is sorted, evenly stepped and opens with a carry-in point', () => {
    const start = NOW - DAY_MS;
    const rows = provider(entity('sensor.a', '72'))('sensor.a', start, NOW);
    for (let i = 1; i < rows.length; i += 1) expect(rows[i].t - rows[i - 1].t).toBe(DEMO_STEP_MS);
    // Exactly one point at or before the window start.
    expect(rows[0].t).toBeLessThanOrEqual(start);
    expect(rows[1].t).toBeGreaterThan(start);
    expect(rows.length).toBeGreaterThan(280);
  });

  it('wanders near the current value instead of drifting away', () => {
    const rows = provider(entity('sensor.a', '100'))('sensor.a', NOW - 30 * DAY_MS, NOW);
    const values = rows.map((point) => Number(point.s));
    expect(rows.length).toBeGreaterThan(8000);
    expect(Math.min(...values)).toBeGreaterThan(60);
    expect(Math.max(...values)).toBeLessThan(140);
    // And it does move.
    expect(Math.max(...values) - Math.min(...values)).toBeGreaterThan(5);
  });

  it('only adds older points when a longer window is asked for', () => {
    const demo = provider(entity('sensor.a', '72'));
    const day = demo('sensor.a', NOW - DAY_MS, NOW);
    const week = demo('sensor.a', NOW - 7 * DAY_MS, NOW);
    expect(week.slice(-day.length)).toEqual(day);
    expect(demo('sensor.a', NOW - DAY_MS, NOW)).toEqual(day);
  });

  it('leaves out points after the requested end', () => {
    const demo = provider(entity('sensor.a', '72'));
    const rows = demo('sensor.a', NOW - DAY_MS, NOW - HOUR_MS);
    expect(rows[rows.length - 1].t).toBeLessThanOrEqual(NOW - HOUR_MS);
  });

  it('flips binary states back through time', () => {
    const changed = NOW - 20 * MINUTE_MS;
    const rows = provider(entity('binary_sensor.door', 'on', changed))(
      'binary_sensor.door',
      NOW - DAY_MS,
      NOW,
    );
    expect(rows[rows.length - 1]).toEqual({ t: changed, s: 'on' });
    expect(rows.length).toBeGreaterThan(3);
    for (let i = 1; i < rows.length; i += 1) {
      expect(rows[i].s).not.toBe(rows[i - 1].s);
      const spell = rows[i].t - rows[i - 1].t;
      expect(spell).toBeGreaterThanOrEqual(20 * MINUTE_MS);
      expect(spell).toBeLessThanOrEqual(6 * HOUR_MS);
    }
    expect(new Set(rows.map((point) => point.s))).toEqual(new Set(['on', 'off']));
  });

  it('pairs the usual opposites', () => {
    const cases: Array<[string, string, string]> = [
      ['cover.garage', 'closed', 'open'],
      ['lock.front', 'locked', 'unlocked'],
      ['person.alex', 'home', 'not_home'],
      ['person.sam', 'Work', 'home'],
      ['device_tracker.phone', 'not_home', 'home'],
    ];
    for (const [id, state, other] of cases) {
      const rows = provider(entity(id, state))(id, NOW - DAY_MS, NOW);
      expect(new Set(rows.map((point) => point.s))).toEqual(new Set([state, other]));
    }
  });

  it('keeps a hazard sensor quiet and a door mostly shut', () => {
    const share = (id: string, cls: string) => {
      const rows = provider(entity(id, 'off', NOW - HOUR_MS, { device_class: cls }))(
        id,
        NOW - 30 * DAY_MS,
        NOW,
      );
      let on = 0;
      for (let i = 0; i + 1 < rows.length; i += 1) if (rows[i].s === 'on') on += rows[i + 1].t - rows[i].t;
      return on / (30 * DAY_MS);
    };
    expect(share('binary_sensor.smoke', 'smoke')).toBeLessThan(0.02);
    const door = share('binary_sensor.door', 'door');
    expect(door).toBeGreaterThan(0.005);
    expect(door).toBeLessThan(0.15);
  });

  it('burns a fuel tank down and fills it again', () => {
    const id = 'sensor.fuel_oil_level';
    const rows = provider(entity(id, '47'))(id, NOW - 120 * DAY_MS, NOW);
    const values = rows.map((point) => Number(point.s));
    const rises = values.filter((v, i) => i > 0 && v > values[i - 1]);
    // Oldest to newest it only falls, apart from the deliveries.
    expect(rises.length).toBeGreaterThanOrEqual(1);
    expect(rises.length).toBeLessThanOrEqual(3);
    expect(Math.min(...rises)).toBeGreaterThan(85);
    expect(values[values.length - 1]).toBe(47);
  });

  it('gives a state with no opposite a single point', () => {
    const rows = provider(entity('climate.house', 'heat'))('climate.house', NOW - DAY_MS, NOW);
    expect(rows).toEqual([{ t: NOW - 7 * MINUTE_MS, s: 'heat' }]);
  });

  it('returns nothing for an unknown entity and picks it up once it exists', () => {
    const pool = new Map<string, HassEntity>();
    const demo = createDemoHistory((id) => pool.get(id) ?? null);
    expect(demo('sensor.late', NOW - DAY_MS, NOW)).toEqual([]);
    pool.set('sensor.late', entity('sensor.late', '5'));
    expect(demo('sensor.late', NOW - DAY_MS, NOW).length).toBeGreaterThan(1);
  });

  it('never dates the current state after the requested end', () => {
    const rows = provider(entity('sensor.a', '72', NOW + HOUR_MS))('sensor.a', NOW - DAY_MS, NOW);
    expect(rows[rows.length - 1]).toEqual({ t: NOW, s: '72' });
  });
});

// Notes to self: these came over from MockHass.test.ts when its own generator
// (fakeHistory, a walk by point count) was folded into this one. Same
// promises, asked of the generator that is left. The random stream is seeded
// from the entity id, so a loop over ids is a loop over seeds.
describe('createDemoHistory, across many seeds', () => {
  const SEEDS = 300;
  const dayOf = (state: string, seed: number, attributes: Record<string, unknown> = {}) => {
    const id = `sensor.seed_${seed}`;
    const rows = provider(entity(id, state, NOW - 7 * MINUTE_MS, attributes))(id, NOW - DAY_MS, NOW);
    return rows.map((point) => Number(point.s));
  };

  it('does not end in a cliff', () => {
    // The first generator overwrote its last point with the reading, which
    // could jump several spreads in one step and read as a sensor fault. The
    // step into the reading has to be an ordinary one.
    for (let seed = 1; seed <= SEEDS; seed += 1) {
      for (const current of [2.4, 54.3, 87, 0, -0.5]) {
        const values = dayOf(String(current), seed);
        const spread = Math.max(Math.abs(current) * 0.05, 0.5);
        expect(values[values.length - 1]).toBe(current);
        expect(Math.abs(values[values.length - 1] - values[values.length - 2])).toBeLessThanOrEqual(spread);
      }
    }
  });

  it('stays near the current value for every seed', () => {
    for (let seed = 1; seed <= SEEDS; seed += 1) {
      const values = dayOf('100', seed);
      expect(Math.min(...values)).toBeGreaterThan(72);
      expect(Math.max(...values)).toBeLessThan(128);
    }
  });

  it('keeps inside the limits of what the entity measures', () => {
    for (let seed = 1; seed <= SEEDS; seed += 1) {
      // A power reading close to zero must not go negative.
      const power = dayOf('0.3', seed, { device_class: 'power', unit_of_measurement: 'kW' });
      expect(Math.min(...power)).toBeGreaterThanOrEqual(0);
      // A percentage near the top must not pass 100.
      const battery = dayOf('98', seed, { unit_of_measurement: '%' });
      expect(Math.max(...battery)).toBeLessThanOrEqual(100);
      expect(Math.min(...battery)).toBeGreaterThanOrEqual(0);
    }
  });

  it('still moves when it is pinned against a limit', () => {
    // Clamping the walk (not the output) lets it leave the limit again. A
    // clamp on the output alone would draw long flat runs along zero.
    const power = dayOf('0.3', 1, { device_class: 'power', unit_of_measurement: 'kW' });
    expect(Math.max(...power)).toBeGreaterThan(0.3);
    expect(new Set(power).size).toBeGreaterThan(20);
  });

  it('leaves a temperature free to go below zero', () => {
    // The limits must not fence in a reading that can really be negative.
    let lowest = Infinity;
    for (let seed = 1; seed <= SEEDS; seed += 1) {
      lowest = Math.min(lowest, ...dayOf('0.3', seed, { device_class: 'temperature' }));
    }
    expect(lowest).toBeLessThan(0);
  });
});

describe('historyLimits', () => {
  it('keeps percentages inside 0 to 100', () => {
    expect(historyLimits(47, { unit_of_measurement: '%' })).toEqual({ lo: 0, hi: 100 });
    expect(historyLimits(78, { device_class: 'humidity' })).toEqual({ lo: 0, hi: 100 });
  });

  it('keeps a bearing inside 0 to 360', () => {
    expect(historyLimits(247, { unit_of_measurement: '°' })).toEqual({ lo: 0, hi: 360 });
  });

  it('stops power and other one-sided readings at zero', () => {
    expect(historyLimits(2.4, { device_class: 'power', unit_of_measurement: 'kW' })).toEqual({
      lo: 0,
      hi: Infinity,
    });
    expect(historyLimits(8.4, { unit_of_measurement: 'mph' }).lo).toBe(0);
  });

  it('leaves temperatures and negative readings open below', () => {
    expect(historyLimits(54.3, { device_class: 'temperature' }).lo).toBe(-Infinity);
    expect(historyLimits(13.7, { unit_of_measurement: '°F' }).lo).toBe(-Infinity);
    // Battery power while charging.
    expect(historyLimits(-0.5, { device_class: 'power' }).lo).toBe(-Infinity);
  });

  it('never fences out the reading itself', () => {
    // A sensor that reports 104% (it happens) keeps its own value in range.
    expect(historyLimits(104, { unit_of_measurement: '%' })).toEqual({ lo: 0, hi: 104 });
  });
});
