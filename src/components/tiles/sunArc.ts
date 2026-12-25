// Pure math for SunMoonTile and the clock's day bar: how far through the day the
// sun is, and where that puts it on the drawn arc. No React, no DOM.
//
// Notes to self: the sun used to be placed from azimuth (x) and a clamped
// elevation (y), which are two unrelated scales, so the dot floated off the
// curve. Now there is one input, a time fraction, and the dot is evaluated on
// the same curve the path draws.
import type { FormatLocale } from '../../format/locale';
import { partsAt, viewZone } from '../../format/zone';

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

// The arc for a box of a given size: half an ellipse from the left foot to the
// right foot of the horizon line. The path and the point math both read this
// object, so the dot cannot leave the curve.
export interface SunArc {
  left: number;
  right: number;
  horizonY: number;
  // Height of the arc over the horizon at its middle.
  rise: number;
}

// `radius` is the sun's own: the box holds all of it, also at noon and at the two
// feet. The arc is never taller than a half circle: a tower is not a sky.
export function sunArcFor(width: number, height: number, radius: number): SunArc {
  const half = width / 2 - radius;
  return {
    left: radius,
    right: width - radius,
    horizonY: height,
    rise: Math.max(0, Math.min(height - radius, half)),
  };
}

// Point on the arc for a day fraction (clamped to 0..1). Time runs evenly along
// the half turn, like the hand of a dial.
export function sunArcPoint(arc: SunArc, fraction: number): { x: number; y: number } {
  const t = Math.max(0, Math.min(1, fraction));
  const half = (arc.right - arc.left) / 2;
  return {
    x: arc.left + half * (1 - Math.cos(Math.PI * t)),
    y: arc.horizonY - arc.rise * Math.sin(Math.PI * t),
  };
}

// The curve from sunrise to a day fraction: 1 is all of it, less is the part of
// the day that has passed.
export function sunArcPath(arc: SunArc, fraction: number = 1): string {
  const round = (n: number) => Math.round(n * 100) / 100;
  const half = round((arc.right - arc.left) / 2);
  const to = sunArcPoint(arc, fraction);
  return `M ${round(arc.left)},${round(arc.horizonY)} A ${half} ${round(arc.rise)} 0 0 1 ${round(to.x)},${round(to.y)}`;
}

// ---- the day, read from sun.sun ---------------------------------------------

export interface SunDay {
  up: boolean;
  // How far through the daylight, null when the sun is down or nobody knows.
  fraction: number | null;
  // Until sunset by day and until sunrise by night. Null when not known.
  leftMs: number | null;
  dayMs: number | null;
  // Epoch ms. The NEXT time each of them happens. Only the clock time is ever
  // printed, and that is today's to a minute or two.
  rise: number | null;
  set: number | null;
  dawn: number | null;
  dusk: number | null;
  noon: number | null;
}

export function readSunDay(state: string, attributes: Record<string, unknown>, now: number): SunDay {
  const time = (name: string): number | null => {
    const raw = attributes[name];
    const t = typeof raw === 'string' ? new Date(raw).getTime() : NaN;
    return Number.isFinite(t) ? t : null;
  };
  const up = state === 'above_horizon';
  const rise = time('next_rising');
  const set = time('next_setting');
  const next = up ? set : rise;
  return {
    up,
    fraction: up && rise != null && set != null ? sunDayFraction(now, rise, set) : null,
    // Modulo a day for the same reason as above: the demo sun's times are set once.
    leftMs: next == null ? null : mod(next - now, DAY_MS),
    dayMs: rise != null && set != null ? mod(set - rise, DAY_MS) : null,
    rise,
    set,
    dawn: time('next_dawn'),
    dusk: time('next_dusk'),
    noon: time('next_noon'),
  };
}

// Where a moment stands in its own day, 0 at midnight and 1 at the next one.
// Local time, on the clock and not in elapsed hours.
export function dayShare(at: number, locale?: FormatLocale): number {
  const { hour, minute } = partsAt(at, viewZone(locale));
  return (hour * 60 + minute) / 1440;
}
