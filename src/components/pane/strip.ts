// Geometry of the range strip (spec 7.2): a value against its normal range.
// Pure, in percent of the strip's width. RangeStrip.tsx only draws it.
import { bandOf, evaluateThresholds, limitsOf, type Limit, type Thresholds } from './thresholds';

export interface StripScale {
  min: number;
  max: number;
  // The ends mean something (0 to 100%, a gauge's own range). Only then are
  // they worth a label: on a scale made up around the band they are not.
  natural: boolean;
}

export interface StripGeometry {
  scale: StripScale;
  // Start and end of the normal band.
  band: { from: number; to: number };
  limits: Array<{ at: number; value: number; status: Limit['status'] }>;
  pointer: number;
  // The value is off the end of the scale; the pointer rests on that end.
  clamped: boolean;
  // The stretch the pointer is in when it is out of band. It takes the color,
  // the pointer never does.
  zone: { from: number; to: number; status: 'warn' | 'alarm' } | null;
}

export interface StripInput {
  value: number;
  thresholds: Thresholds;
  // The range the instrument really has, when it has one.
  min?: number;
  max?: number;
}

const BAND_SHARE_MAX = 0.5;
const BAND_SHARE_MIN = 0.25;

// Notes to self: with no natural range the scale is built around the band, so
// the band is centered and 25 to 50% of the strip. In a column of strips every
// pointer then sits near the middle on a calm day and the odd one out shows.
// It never depends on the value, or the band would slide about as it changed.
function scaleFor(input: StripInput): StripScale | null {
  const band = bandOf(input.thresholds);
  if (!band) return null;
  const { min, max, value } = input;
  if (min != null && max != null && max > min) return { min, max, natural: true };
  const edges = limitsOf(input.thresholds).map((l) => l.value);
  const outerLo = Math.min(...edges);
  const outerHi = Math.max(...edges);
  const { lo, hi } = band;

  if (lo != null && hi != null) {
    const mid = (lo + hi) / 2;
    const width = hi - lo;
    const reach = Math.max(mid - outerLo, outerHi - mid) * 2 * 1.15;
    const span = Math.min(width / BAND_SHARE_MIN, Math.max(width / BAND_SHARE_MAX, reach));
    return { min: mid - span / 2, max: mid + span / 2, natural: false };
  }
  // One limit. A quantity that starts at zero is drawn from zero.
  if (hi != null) {
    if (hi > 0 && value >= 0) return { min: 0, max: Math.max(hi * 1.4, outerHi * 1.15), natural: false };
    const span = Math.max((outerHi - hi) * 5, Math.abs(hi), 1);
    return { min: hi - span * 0.65, max: hi + span * 0.35, natural: false };
  }
  const low = lo as number;
  if (low > 0 && value >= 0) return { min: 0, max: low / 0.3, natural: false };
  const span = Math.max((low - outerLo) * 5, Math.abs(low), 1);
  return { min: low - span * 0.35, max: low + span * 0.65, natural: false };
}

const round = (n: number) => Math.round(n * 100) / 100;

export function stripGeometry(input: StripInput): StripGeometry | null {
  const scale = scaleFor(input);
  const band = bandOf(input.thresholds);
  if (!scale || !band || !Number.isFinite(input.value)) return null;
  const at = (v: number) =>
    round(Math.min(100, Math.max(0, ((v - scale.min) / (scale.max - scale.min)) * 100)));
  const limits = limitsOf(input.thresholds)
    .filter((l) => l.value > scale.min && l.value < scale.max)
    .map((l) => ({ at: at(l.value), value: l.value, status: l.status }))
    .sort((a, b) => a.at - b.at);

  const verdict = evaluateThresholds(input.value, input.thresholds);
  let zone: StripGeometry['zone'] = null;
  if (verdict === 'warn' || verdict === 'alarm') {
    const pointer = at(input.value);
    // A pointer exactly on a limit touches two zones, and it is in the outer one
    // only when the limits are inclusive. Asking "at or under" on both sides
    // gave a zone of no width: a warning pane with nothing lit on its strip.
    const low = band.lo != null && input.value <= band.lo;
    const limitIsBelow = low !== (input.thresholds.inclusive === true);
    const below = limits.filter((l) => l.at < pointer || (l.at === pointer && limitIsBelow));
    const above = limits.filter((l) => l.at > pointer || (l.at === pointer && !limitIsBelow));
    // Off the scale: the pointer is on the end, and the zone is the last one.
    const from = Math.max(0, ...below.map((l) => l.at));
    const to = Math.min(100, ...above.map((l) => l.at));
    zone = { from, to, status: verdict };
  }
  return {
    scale,
    band: { from: band.lo == null ? 0 : at(band.lo), to: band.hi == null ? 100 : at(band.hi) },
    limits,
    pointer: at(input.value),
    clamped: input.value < scale.min || input.value > scale.max,
    zone,
  };
}

// Which numbers to print under the strip, left to right. The band's own edges
// come first because they answer "what is normal", then the ends of the scale,
// then the alarm limits. One that would touch a number already placed is left
// out: the tick is still there.
export function stripLabels(geometry: StripGeometry, minGap: number): Array<{ at: number; value: number }> {
  const { scale, band, limits } = geometry;
  const isEdge = (l: { at: number }) => l.at === band.from || l.at === band.to;
  const wanted = [
    ...limits.filter(isEdge),
    ...(scale.natural
      ? [
          { at: 0, value: scale.min },
          { at: 100, value: scale.max },
        ]
      : []),
    ...limits.filter((l) => !isEdge(l)),
  ];
  const placed: Array<{ at: number; value: number }> = [];
  for (const { at, value } of wanted) {
    if (placed.every((p) => Math.abs(p.at - at) >= minGap)) placed.push({ at, value });
  }
  return placed.sort((a, b) => a.at - b.at);
}
