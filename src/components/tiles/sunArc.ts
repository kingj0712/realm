// Pure math for SunMoonTile: how far through the day the sun is, and where
// that puts it on the drawn arc. No React, no DOM.
//
// Notes to self: the sun used to be placed from azimuth (x) and a clamped
// elevation (y), which are two unrelated scales, so the dot floated off the
// curve. Now there is one input, a time fraction, and the dot is evaluated on
// the same curve the path draws.

const DAY_MS = 86_400_000;

// Modulo that is never negative, so "time since the last sunrise" works even
// when the timestamp we hold is tomorrow's.
function mod(a: number, n: number): number {
  return ((a % n) + n) % n;
}

// Fraction of today's daylight that has passed: 0 at sunrise, 1 at sunset.
//
// sun.sun only publishes the NEXT rising and the NEXT setting. During the day
// the next rising is tomorrow's, so today's sunrise is approximated as that
// minus whole days. Sunrise drifts a minute or two per day, so the result is
// off by about that much, which is far below one pixel on the arc.
//
// Because everything is taken modulo one day, old timestamps also work: the
// demo entity's times are set once at page load, and on a tab left open for
// days they keep behaving like "rises at 6:00, sets at 20:30". (The steps are
// exact 24 hour days, so across a daylight-saving change that reads an hour
// off. Live data is never more than a day old, so only the demo can show it.)
//
// Outside daylight (per the timestamps) this returns the nearer end, 0 before
// sunrise and 1 after sunset. That matters in the minute after sunrise, when
// HA already says above_horizon but our approximated sunrise is still a few
// seconds away: the dot must sit at the left foot, not jump to the right one.
// Whether to draw the sun at all is the caller's call, from the entity state.
//
// Returns null when the inputs are not usable.
export function sunDayFraction(nowMs: number, nextRisingMs: number, nextSettingMs: number): number | null {
  if (!Number.isFinite(nowMs) || !Number.isFinite(nextRisingMs) || !Number.isFinite(nextSettingMs)) {
    return null;
  }
  const dayLength = mod(nextSettingMs - nextRisingMs, DAY_MS);
  if (dayLength === 0) return null;

  const sinceRise = mod(nowMs - nextRisingMs, DAY_MS);
  if (sinceRise <= dayLength) return sinceRise / dayLength;

  const sinceSet = sinceRise - dayLength;
  const untilRise = DAY_MS - sinceRise;
  return untilRise < sinceSet ? 0 : 1;
}

// The arc in SunMoonTile's 100 x 70 viewBox: a quadratic curve from the left
// foot to the right foot of the horizon line. The path string and the point
// math both read these numbers, so they cannot drift apart.
export const SUN_ARC = {
  left: 5,
  right: 95,
  horizonY: 60,
  // Y of the curve's control point. The curve itself peaks halfway between
  // this and the horizon.
  controlY: 5,
} as const;

export function sunArcPath(): string {
  const { left, right, horizonY, controlY } = SUN_ARC;
  return `M ${left},${horizonY} Q ${(left + right) / 2},${controlY} ${right},${horizonY}`;
}

// Point on the arc for a day fraction (clamped to 0..1). Because the control
// point is centered, x moves linearly with time and y follows the curve.
export function sunArcPoint(fraction: number): { x: number; y: number } {
  const { left, right, horizonY, controlY } = SUN_ARC;
  const t = Math.max(0, Math.min(1, fraction));
  return {
    x: left + (right - left) * t,
    y: horizonY - 2 * t * (1 - t) * (horizonY - controlY),
  };
}
