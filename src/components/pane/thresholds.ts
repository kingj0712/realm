// The warn and alarm limits stored in pane props, read one way by every pane.
//
// Notes to self:
// - No thresholds means the reading was not checked against anything. That is
//   'idle', never 'ok': ok says "looked at and fine", and the instruments draw
//   it green (--fill-in-band).
// - Before there were fields for them they were typed as JSON, so anything can be in
//   here. Everything that is not a finite number is treated as not set. "4" is one: it was
//   an alarm for years, because JavaScript compares it as a number, and an alarm must not go
//   quiet with an update.
import type { TileStatus } from '../tiles/BaseTile';

export interface ThresholdSide {
  lt?: number;
  gt?: number;
}
export interface Thresholds {
  warn?: ThresholdSide;
  alarm?: ThresholdSide;
  // A reading exactly AT a limit is past it. A tank at 25% with its mark at 25
  // is low; a boiler at 18.0 with a limit of 18 is not high yet.
  inclusive?: boolean;
}

// Where a tank and a ring are low when nobody says anything. The panel shows these numbers
// and a switch of the look writes them down, so there is one place for them.
export const LOW_MARKS = { warn: 25, alarm: 10 } as const;

// The range where nothing is wrong. An open side is null.
export interface Band {
  lo: number | null;
  hi: number | null;
}

export interface Limit {
  value: number;
  status: 'warn' | 'alarm';
  // Which way is past it: a 'lo' limit is crossed downward.
  side: 'lo' | 'hi';
}

export function limitIn(value: unknown): number | null {
  const v = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

export function limitsOf(t: Thresholds | null | undefined): Limit[] {
  const out: Limit[] = [];
  for (const status of ['warn', 'alarm'] as const) {
    const lt = limitIn(t?.[status]?.lt);
    const gt = limitIn(t?.[status]?.gt);
    if (lt != null) out.push({ value: lt, status, side: 'lo' });
    if (gt != null) out.push({ value: gt, status, side: 'hi' });
  }
  return out;
}

// The innermost limit on each side. Null when there is no limit at all, which
// is also the test for "does this pane have anything to compare against".
export function bandOf(t: Thresholds | null | undefined): Band | null {
  const limits = limitsOf(t);
  if (limits.length === 0) return null;
  const side = (which: Limit['side']) => limits.filter((l) => l.side === which).map((l) => l.value);
  const lows = side('lo');
  const highs = side('hi');
  const lo = lows.length ? Math.max(...lows) : null;
  const hi = highs.length ? Math.min(...highs) : null;
  // Crossed limits (warn above 10, warn below 20) leave no normal range.
  if (lo != null && hi != null && lo >= hi) return null;
  return { lo, hi };
}

export function evaluateThresholds(value: number, t: Thresholds | null | undefined): TileStatus {
  const limits = limitsOf(t);
  if (limits.length === 0) return 'idle';
  const past = (l: Limit) =>
    value === l.value ? t?.inclusive === true : l.side === 'lo' ? value < l.value : value > l.value;
  if (limits.some((l) => l.status === 'alarm' && past(l))) return 'alarm';
  if (limits.some((l) => l.status === 'warn' && past(l))) return 'warn';
  return 'ok';
}
