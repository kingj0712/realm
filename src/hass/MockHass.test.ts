import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CHANGED_MINS_AGO,
  createMockStore,
  demoSunAt,
  fakeHistory,
  hashId,
  historyLimits,
  rel,
  relAt,
  relDate,
  seededRandom,
} from './MockHass';

// Notes to self: the demo clock starts when MockHass is imported, a moment
// before these tests run. Comparisons against "now" allow a few seconds.
const MIN = 60_000;
const DAY = 1440 * MIN;
const SLACK = 5_000;

const localDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

describe('demo clock helpers', () => {
  it('rel() is that many minutes from page load', () => {
    const now = Date.now();
    expect(Math.abs(new Date(rel(0)).getTime() - now)).toBeLessThan(SLACK);
    expect(Math.abs(new Date(rel(-120)).getTime() - (now - 120 * MIN))).toBeLessThan(SLACK);
    expect(Math.abs(new Date(rel(24)).getTime() - (now + 24 * MIN))).toBeLessThan(SLACK);
  });

  it('relDate() is a local calendar date, stepped by whole days', () => {
    const today = new Date();
    expect(relDate(0)).toBe(localDate(today));
    const later = new Date(today);
    later.setDate(later.getDate() + 23);
    expect(relDate(23)).toBe(localDate(later));
    expect(relDate(2)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('relAt() is a fixed local clock time on a relative day', () => {
    const d = new Date(relAt(1, '09:00'));
    expect(localDate(d)).toBe(relDate(1));
    expect(d.getHours()).toBe(9);
    expect(d.getMinutes()).toBe(0);
  });
});

describe('demoSunAt', () => {
  const at = (h: number, m = 0) => demoSunAt(new Date(2026, 5, 1, h, m));

  it('is up between 6:00 and 20:30 on the local clock', () => {
    expect(at(5, 59).up).toBe(false);
    expect(at(6, 0).up).toBe(true);
    expect(at(13).up).toBe(true);
    expect(at(20, 29).up).toBe(true);
    expect(at(20, 30).up).toBe(false);
    expect(at(0).up).toBe(false);
  });

  it('keeps elevation on the same side of the horizon as the state', () => {
    expect(at(13, 15).elevation).toBeCloseTo(62, 0);
    expect(at(9).elevation).toBeGreaterThan(0);
    expect(at(23).elevation).toBeLessThan(0);
    expect(at(3).elevation).toBeLessThan(0);
  });

  it('sweeps the azimuth east to west through the day', () => {
    expect(at(7).azimuth).toBeLessThan(at(12).azimuth);
    expect(at(12).azimuth).toBeLessThan(at(19).azimuth);
    for (const h of [0, 4, 8, 12, 16, 20, 23]) {
      expect(at(h).azimuth).toBeGreaterThanOrEqual(0);
      expect(at(h).azimuth).toBeLessThan(360);
    }
  });

  it('reports minutes since the last horizon crossing', () => {
    expect(at(6, 30).changedMinsAgo).toBe(30);
    expect(at(22, 0).changedMinsAgo).toBe(90);
    // 20:30 to 02:00 is five and a half hours, across midnight.
    expect(at(2, 0).changedMinsAgo).toBe(330);
  });
});

describe('fakeHistory', () => {
  const series = (current: number, seed: number, limits: { lo?: number; hi?: number } = {}) =>
    fakeHistory(current, 120, { ...limits, rand: seededRandom(seed) });

  it('returns the requested number of points and ends on the current value', () => {
    const h = series(54.3, 1);
    expect(h).toHaveLength(120);
    expect(h[h.length - 1]).toBe(54.3);
    expect(fakeHistory(5, 1)).toEqual([5]);
    expect(fakeHistory(5, 0)).toEqual([]);
  });

  it('is the same series for the same seed', () => {
    expect(series(2.4, 42)).toEqual(series(2.4, 42));
    expect(series(2.4, 42)).not.toEqual(series(2.4, 43));
  });

  it('does not end in a cliff', () => {
    // The old generator overwrote the last point, which could jump several
    // spreads in one step. Now the last step is an ordinary one.
    for (let seed = 1; seed <= 300; seed++) {
      for (const current of [2.4, 54.3, 87, 0, -0.5]) {
        const h = series(current, seed);
        const spread = Math.max(Math.abs(current) * 0.05, 0.5);
        expect(Math.abs(h[119] - h[118])).toBeLessThanOrEqual(spread);
      }
    }
  });

  it('stays near the current value instead of drifting away', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const h = series(100, seed);
      // spread is 5, so this allows a little over five of them either way.
      expect(Math.min(...h)).toBeGreaterThan(72);
      expect(Math.max(...h)).toBeLessThan(128);
    }
  });

  it('respects the limits it is given', () => {
    for (let seed = 1; seed <= 300; seed++) {
      // A power reading close to zero must not go negative.
      expect(Math.min(...series(0.3, seed, { lo: 0 }))).toBeGreaterThanOrEqual(0);
      // A percentage near the top must not pass 100.
      expect(Math.max(...series(98, seed, { lo: 0, hi: 100 }))).toBeLessThanOrEqual(100);
    }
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
});

describe('hashId', () => {
  it('is stable and spreads ids apart', () => {
    expect(hashId('sensor.power_consumption')).toBe(hashId('sensor.power_consumption'));
    expect(hashId('sensor.power_consumption')).not.toBe(hashId('sensor.grid_power'));
  });
});

describe('demo pool', () => {
  const store = createMockStore();
  const get = (id: string) => {
    const e = store.getEntity(id);
    if (!e) throw new Error(`${id} is missing from the demo pool`);
    return e;
  };
  const ms = (iso: unknown) => new Date(iso as string).getTime();

  it('has no hardcoded dates left', () => {
    // Anything dated must come from rel() or relDate(), so every date in the
    // pool is within a few weeks of today. A fixed date would age out of this.
    const now = Date.now();
    const iso = /^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:\d{2})?)?$/;
    const walk = (v: unknown, path: string): void => {
      if (typeof v === 'string' && iso.test(v)) {
        const t = new Date(v).getTime();
        expect(Math.abs(t - now), `${path} = ${v}`).toBeLessThan(40 * DAY);
      } else if (Array.isArray(v)) {
        v.forEach((x, i) => walk(x, `${path}[${i}]`));
      } else if (v && typeof v === 'object') {
        for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`);
      }
    };
    for (const [id, e] of Object.entries(store.getAllEntities())) walk(e.attributes, id);
  });

  it('staggers last_changed instead of stamping everything with page load', () => {
    const now = Date.now();
    const ages = Object.values(store.getAllEntities()).map((e) => now - ms(e.last_changed));
    // Nothing changed in the future. At most one entity is brand new (the sun,
    // when the tests happen to run in the minute of sunrise or sunset).
    expect(Math.min(...ages)).toBeGreaterThanOrEqual(0);
    expect(ages.filter((a) => a < 30_000).length).toBeLessThanOrEqual(1);
    // Well spread out: plenty of different ages, the oldest at least a day.
    expect(new Set(ages.map((a) => Math.round(a / MIN))).size).toBeGreaterThan(40);
    expect(Math.max(...ages)).toBeGreaterThan(DAY);
  });

  it('only gives explicit ages to entities that exist', () => {
    // A renamed or removed entity would fall back to the default age without
    // anyone noticing. This makes the rename show up here.
    for (const id of Object.keys(CHANGED_MINS_AGO)) expect(store.getEntity(id), id).toBeDefined();
    expect(Date.now() - ms(get('vacuum.living_room').last_changed)).toBeGreaterThan(
      CHANGED_MINS_AGO['vacuum.living_room'] * MIN - SLACK,
    );
  });

  it('keeps the notification feed and the entities it names on one timeline', () => {
    const items = get('sensor.notifications').attributes.items as Array<{ time: string; text: string }>;
    const leak = items.find((n) => n.text === 'Basement water leak');
    const sump = items.find((n) => n.text === 'Sump high water alarm');
    expect(ms(leak?.time)).toBe(ms(get('binary_sensor.water_leak_basement').last_changed));
    expect(ms(sump?.time)).toBe(ms(get('binary_sensor.sump_high_water').last_changed));
    // Newest first, all in the past.
    const times = items.map((n) => ms(n.time));
    expect([...times].sort((a, b) => b - a)).toEqual(times);
    expect(Math.max(...times)).toBeLessThan(Date.now());
  });

  it('puts the countdown, timer and calendar in the future', () => {
    const now = Date.now();
    expect(get('sensor.vacation_countdown').attributes.target_iso).toBe(relDate(23));
    expect(ms(get('timer.oven').attributes.finishes_at)).toBeGreaterThan(now + 20 * MIN);
    const events = get('calendar.home').attributes.all_events as Array<{ start: string; end: string }>;
    const starts = events.map((e) => ms(e.start));
    expect(Math.min(...starts)).toBeGreaterThan(now);
    expect([...starts].sort((a, b) => a - b)).toEqual(starts);
    for (const e of events) expect(ms(e.end)).toBeGreaterThan(ms(e.start));
  });

  it('dates the forecast on the next three days', () => {
    const forecast = get('weather.home').attributes.forecast as Array<{ datetime: string }>;
    expect(forecast.map((f) => localDate(new Date(f.datetime)))).toEqual([
      relDate(1),
      relDate(2),
      relDate(3),
    ]);
  });

  it('keeps recent results recent', () => {
    const now = Date.now();
    expect(now - ms(get('sensor.speedtest').attributes.last_run)).toBeLessThan(3 * 60 * MIN);
    // The mail comes at 13:30, so the last delivery is within the past day.
    expect(now - ms(get('sensor.mailbox').attributes.last_delivery)).toBeLessThan(DAY + SLACK);
    expect(new Date(get('sensor.mailbox').attributes.last_delivery as string).getHours()).toBe(13);
    expect(now - ms(get('sensor.generator').attributes.last_run)).toBeLessThan(7 * DAY);
  });

  it('derives the trash pickup fields from one number', () => {
    const trash = get('sensor.trash_pickup');
    const days = trash.attributes.days_until as number;
    expect(trash.state).toBe(String(days));
    expect(trash.attributes.next_date).toBe(relDate(days));
  });

  it('sets the sun from the local clock', () => {
    const sun = get('sun.sun');
    const expected = demoSunAt(new Date());
    // Skip the state check in the minute around sunrise or sunset, where the
    // module's clock and this one can sit on different sides.
    const clock = new Date().getHours() * 60 + new Date().getMinutes();
    const nearEdge = [6 * 60, 20 * 60 + 30].some((edge) => Math.abs(clock - edge) <= 1);
    if (!nearEdge) expect(sun.state).toBe(expected.up ? 'above_horizon' : 'below_horizon');
    expect(ms(sun.attributes.next_rising)).toBeGreaterThan(Date.now() - SLACK);
    expect(ms(sun.attributes.next_setting)).toBeGreaterThan(Date.now() - SLACK);
    expect(new Date(sun.attributes.next_rising as string).getHours()).toBe(6);
  });

  it('leaves the HVAC schedule hour to the local clock', () => {
    expect(get('sensor.hvac_schedule_living_room').attributes).not.toHaveProperty('current_hour');
  });

  it('has a todo state equal to the number of open items', () => {
    const todo = get('todo.house_chores');
    const items = todo.attributes.items as Array<{ status: string }>;
    expect(todo.state).toBe(String(items.filter((i) => i.status !== 'completed').length));
  });

  it('carries the attributes real HA reports for vacuum, fans and media', () => {
    const vac = get('vacuum.living_room').attributes;
    expect(vac.fan_speed_list).toContain(vac.fan_speed);
    for (const id of ['fan.ceiling_fan', 'fan.living_room_purifier']) {
      const fan = get(id).attributes;
      expect(fan.percentage_step).toBeGreaterThan(0);
      // The current speed is a whole number of steps.
      expect((fan.percentage as number) % (fan.percentage_step as number)).toBe(0);
    }
    const media = get('media_player.living_room').attributes;
    expect(media.volume_level).toBeGreaterThanOrEqual(0);
    expect(media.volume_level).toBeLessThanOrEqual(1);
    expect(typeof media.source).toBe('string');
    expect(Math.abs(ms(media.media_position_updated_at) - Date.now())).toBeLessThan(SLACK);
  });

  it('serves demo history that is stable, bounded and ends on the reading', () => {
    const power = store.getHistory('sensor.power_consumption', 60);
    expect(power).toHaveLength(60);
    expect(power[59]).toBe(2.4);
    expect(Math.min(...power)).toBeGreaterThanOrEqual(0);
    // A second store draws the same line.
    expect(createMockStore().getHistory('sensor.power_consumption', 60)).toEqual(power);
    const humidity = store.getHistory('sensor.basement_humidity', 60);
    expect(Math.max(...humidity)).toBeLessThanOrEqual(100);
  });
});

// The demo clock is read once, when MockHass is imported. To see the pool as
// it would be at another time of day, pin Date and import a fresh copy.
describe('demo pool at a pinned time of day', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.resetModules();
  });

  async function poolAt(hour: number, minute: number) {
    const now = new Date(2026, 5, 10, hour, minute, 0);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);
    vi.resetModules();
    const fresh = await import('./MockHass');
    const store = fresh.createMockStore();
    const attrs = (id: string) => store.getEntity(id)!.attributes;
    const feed = attrs('sensor.notifications').items as Array<{ time: string; text: string }>;
    const events = attrs('calendar.home').all_events as Array<{
      start: string;
      end: string;
      summary: string;
    }>;
    return {
      now,
      feed,
      events,
      goodMorning: new Date(feed.find((n) => n.text.startsWith('Good Morning'))!.time),
      dentist: events.find((e) => e.summary === 'Dentist')!,
      mail: new Date(attrs('sensor.mailbox').last_delivery as string),
      mailChanged: new Date(store.getEntity('sensor.mailbox')!.last_changed),
    };
  }

  // Day of the month, counted from the pinned June 10.
  const TODAY = 10;
  const clock = (d: Date) => [d.getDate(), d.getHours(), d.getMinutes()];
  const newestFirst = (feed: Array<{ time: string }>) => {
    const times = feed.map((n) => new Date(n.time).getTime());
    expect([...times].sort((a, b) => b - a)).toEqual(times);
  };
  const soonestFirst = (events: Array<{ start: string }>) => {
    const starts = events.map((e) => new Date(e.start).getTime());
    expect([...starts].sort((a, b) => a - b)).toEqual(starts);
  };

  it('late evening: nothing happens at an hour it would not', async () => {
    // The reported case. At 23:58 the dentist was at 3:00 AM, the Good
    // Morning scene had run at 18:58 and the mail had come at 22:28.
    const p = await poolAt(23, 58);
    expect(clock(new Date(p.dentist.start))).toEqual([TODAY + 1, 15, 0]);
    expect(clock(new Date(p.dentist.end))).toEqual([TODAY + 1, 16, 0]);
    expect(clock(p.goodMorning)).toEqual([TODAY, 7, 0]);
    expect(clock(p.mail)).toEqual([TODAY, 13, 30]);
    // Tomorrow's 15:00 dentist now comes after tomorrow's 9:00 stand-up.
    expect(p.events.map((e) => e.summary)).toEqual([
      'Stand-up',
      'Dentist',
      'Yard work',
      'Dinner with User 2',
    ]);
    soonestFirst(p.events);
    newestFirst(p.feed);
    expect(p.feed[p.feed.length - 1].text).toBe('Good Morning scene activated');
  });

  it('morning: Good Morning takes its place among the newer items', async () => {
    const p = await poolAt(8, 0);
    expect(clock(p.goodMorning)).toEqual([TODAY, 7, 0]);
    // 7:00 is after the 5:38 leak and before the 7:03 front door.
    expect(p.feed.map((n) => n.text)).toEqual([
      'Garage door opened',
      'Sump high water alarm',
      'Front door unlocked',
      'Good Morning scene activated',
      'Basement water leak',
    ]);
    newestFirst(p.feed);
    // Today's mail has not come yet, the dentist is this afternoon.
    expect(clock(p.mail)).toEqual([TODAY - 1, 13, 30]);
    expect(clock(new Date(p.dentist.start))).toEqual([TODAY, 15, 0]);
    expect(p.events[0].summary).toBe('Dentist');
    soonestFirst(p.events);
  });

  it('before 7:00: Good Morning is yesterday morning, not later today', async () => {
    const p = await poolAt(6, 30);
    expect(clock(p.goodMorning)).toEqual([TODAY - 1, 7, 0]);
    expect(p.goodMorning.getTime()).toBeLessThan(p.now.getTime());
    newestFirst(p.feed);
  });

  it('does not book the dentist for a few minutes from now', async () => {
    expect(clock(new Date((await poolAt(14, 29)).dentist.start))).toEqual([TODAY, 15, 0]);
    expect(clock(new Date((await poolAt(14, 45)).dentist.start))).toEqual([TODAY + 1, 15, 0]);
  });

  it('ages the mailbox entity by the same delivery time', async () => {
    const p = await poolAt(16, 0);
    expect(clock(p.mail)).toEqual([TODAY, 13, 30]);
    expect(p.mailChanged.getTime()).toBe(p.mail.getTime());
  });
});
