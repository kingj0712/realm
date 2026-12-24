import { describe, expect, it } from 'vitest';
import { SUN_ARC, sunArcPath, sunArcPoint, sunDayFraction } from './sunArc';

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

describe('sunArcPoint', () => {
  it('starts and ends on the horizon at the feet of the arc', () => {
    expect(sunArcPoint(0)).toEqual({ x: SUN_ARC.left, y: SUN_ARC.horizonY });
    expect(sunArcPoint(1)).toEqual({ x: SUN_ARC.right, y: SUN_ARC.horizonY });
  });

  it('peaks at the center, halfway between the horizon and the control point', () => {
    const p = sunArcPoint(0.5);
    expect(p.x).toBeCloseTo(50);
    expect(p.y).toBeCloseTo((SUN_ARC.horizonY + SUN_ARC.controlY) / 2);
  });

  it('lies on the same quadratic curve the path draws', () => {
    const { left, right, horizonY, controlY } = SUN_ARC;
    const p0 = { x: left, y: horizonY };
    const p1 = { x: (left + right) / 2, y: controlY };
    const p2 = { x: right, y: horizonY };
    for (const t of [0.1, 0.25, 0.4, 0.6, 0.85]) {
      const u = 1 - t;
      const expected = {
        x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
        y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y,
      };
      const p = sunArcPoint(t);
      expect(p.x).toBeCloseTo(expected.x);
      expect(p.y).toBeCloseTo(expected.y);
    }
  });

  it('is symmetric around noon', () => {
    expect(sunArcPoint(0.2).y).toBeCloseTo(sunArcPoint(0.8).y);
    expect(sunArcPoint(0.2).x + sunArcPoint(0.8).x).toBeCloseTo(SUN_ARC.left + SUN_ARC.right);
  });

  it('clamps fractions outside 0..1 to the feet', () => {
    expect(sunArcPoint(-0.5)).toEqual(sunArcPoint(0));
    expect(sunArcPoint(1.5)).toEqual(sunArcPoint(1));
  });
});

describe('sunArcPath', () => {
  it('draws the curve from the same constants', () => {
    expect(sunArcPath()).toBe('M 5,60 Q 50,5 95,60');
  });
});
