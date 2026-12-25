import { describe, expect, it } from 'vitest';
import { readSunDay, sunArcFor, sunArcPath, sunArcPoint, sunDayFraction } from './sunArc';

// Timestamps in UTC so the expectations do not depend on the machine's zone
// or on a daylight-saving change between two of them.
const at = (day: number, h: number, m = 0, s = 0) => Date.UTC(2026, 4, day, h, m, s);

describe('sunDayFraction', () => {
  it('is halfway at the midpoint between sunrise and sunset', () => {
    // Daytime shape from HA: next rising is tomorrow, next setting is today.
    const f = sunDayFraction(at(14, 13), at(15, 6), at(14, 20));
    expect(f).toBeCloseTo(0.5);
  });

  it('moves from 0 at sunrise to 1 at sunset', () => {
    expect(sunDayFraction(at(14, 6), at(15, 6), at(14, 20))).toBeCloseTo(0);
    expect(sunDayFraction(at(14, 9, 30), at(15, 6), at(14, 20))).toBeCloseTo(0.25);
    expect(sunDayFraction(at(14, 16, 30), at(15, 6), at(14, 20))).toBeCloseTo(0.75);
    expect(sunDayFraction(at(14, 20), at(15, 6), at(14, 20))).toBeCloseTo(1);
  });

  it('stays at the left foot just after sunrise when tomorrow rises a minute later', () => {
    // Today's real sunrise was 6:00:00 and HA already says above_horizon, but
    // next_rising now points at tomorrow 6:01. The approximated sunrise is
    // still 30 seconds away. The dot must not jump to the sunset end.
    const f = sunDayFraction(at(14, 6, 0, 30), at(15, 6, 1), at(14, 20));
    expect(f).toBe(0);
  });

  it('is a small positive fraction just after sunrise when tomorrow rises earlier', () => {
    const f = sunDayFraction(at(14, 6, 0, 30), at(15, 5, 59), at(14, 20));
    expect(f).toBeGreaterThan(0);
    expect(f).toBeLessThan(0.01);
  });

  it('pins to the nearer end outside daylight', () => {
    // An hour after sunset, both next times are tomorrow's.
    expect(sunDayFraction(at(14, 21), at(15, 6), at(15, 20))).toBe(1);
    // An hour before sunrise, both next times are today's.
    expect(sunDayFraction(at(14, 5), at(14, 6), at(14, 20))).toBe(0);
  });

  it('reads stale timestamps as a daily schedule', () => {
    // The demo entity's times are set once at page load. On a tab left open
    // for months they are long past, and 13:00 is still the middle of a 6:00
    // to 20:00 day.
    const now = Date.UTC(2026, 11, 24, 13);
    expect(sunDayFraction(now, at(15, 6), at(14, 20))).toBeCloseTo(0.5);
  });

  it('returns null for unusable input', () => {
    expect(sunDayFraction(Number.NaN, at(15, 6), at(14, 20))).toBeNull();
    expect(sunDayFraction(at(14, 13), Number.NaN, at(14, 20))).toBeNull();
    expect(sunDayFraction(at(14, 13), at(15, 6), Number.NaN)).toBeNull();
    // Rise and set at the same time of day leaves no daylight to divide by.
    expect(sunDayFraction(at(14, 13), at(15, 6), at(14, 6))).toBeNull();
  });
});

const ARC = sunArcFor(312, 126, 8);

describe('sunArcPoint', () => {
  it('starts and ends on the horizon at the feet of the arc', () => {
    expect(sunArcPoint(ARC, 0)).toEqual({ x: ARC.left, y: ARC.horizonY });
    const end = sunArcPoint(ARC, 1);
    expect(end.x).toBeCloseTo(ARC.right);
    expect(end.y).toBeCloseTo(ARC.horizonY);
  });

  it('peaks at the center, with the whole sun inside the box', () => {
    const p = sunArcPoint(ARC, 0.5);
    expect(p.x).toBeCloseTo(156);
    expect(p.y).toBeCloseTo(8);
  });

  it('lies on the same ellipse the path draws', () => {
    const cx = (ARC.left + ARC.right) / 2;
    const rx = (ARC.right - ARC.left) / 2;
    for (const t of [0.1, 0.25, 0.4, 0.6, 0.85]) {
      const p = sunArcPoint(ARC, t);
      expect(((p.x - cx) / rx) ** 2 + ((p.y - ARC.horizonY) / ARC.rise) ** 2).toBeCloseTo(1);
    }
  });

  it('is symmetric around noon', () => {
    expect(sunArcPoint(ARC, 0.2).y).toBeCloseTo(sunArcPoint(ARC, 0.8).y);
    expect(sunArcPoint(ARC, 0.2).x + sunArcPoint(ARC, 0.8).x).toBeCloseTo(ARC.left + ARC.right);
  });

  it('clamps fractions outside 0..1 to the feet', () => {
    expect(sunArcPoint(ARC, -0.5)).toEqual(sunArcPoint(ARC, 0));
    expect(sunArcPoint(ARC, 1.5)).toEqual(sunArcPoint(ARC, 1));
  });
});

describe('sunArcFor', () => {
  it('is never taller than a half circle', () => {
    expect(sunArcFor(151, 400, 6).rise).toBe(69.5);
  });
});

describe('sunArcPath', () => {
  it('draws the curve from the same numbers as the point', () => {
    expect(sunArcPath(ARC)).toBe('M 8,126 A 148 118 0 0 1 304,126');
    const p = sunArcPoint(ARC, 0.5);
    expect(sunArcPath(ARC, 0.5)).toBe(`M 8,126 A 148 118 0 0 1 ${Math.round(p.x)},${Math.round(p.y)}`);
  });
});

describe('readSunDay', () => {
  const iso = (t: number) => new Date(t).toISOString();
  const times = { next_rising: iso(at(15, 6)), next_setting: iso(at(14, 20)) };

  it('counts down to sunset by day and to sunrise by night', () => {
    const day = readSunDay('above_horizon', times, at(14, 17));
    expect(day.leftMs).toBe(3 * 3_600_000);
    expect(day.dayMs).toBe(14 * 3_600_000);
    expect(day.fraction).toBeCloseTo(11 / 14);
    const night = readSunDay('below_horizon', { ...times, next_setting: iso(at(15, 20)) }, at(14, 22));
    expect(night.leftMs).toBe(8 * 3_600_000);
    expect(night.fraction).toBeNull();
  });

  it('knows nothing from an entity without times', () => {
    expect(readSunDay('above_horizon', {}, at(14, 17))).toEqual({
      up: true,
      fraction: null,
      leftMs: null,
      dayMs: null,
      rise: null,
      set: null,
      dawn: null,
      dusk: null,
      noon: null,
    });
  });
});
