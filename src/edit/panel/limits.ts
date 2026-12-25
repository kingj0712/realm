// The limits of a pane as four numbers: warn and alarm, below and above. However the pane
// keeps them (one prop, or two for a tank), the panel reads and writes them here. Pure.
import { evaluateThresholds, limitsOf, LOW_MARKS, type Thresholds } from '../../components/pane/thresholds';
import type { Props } from '../looks';

export type Mark = 'warnBelow' | 'warnAbove' | 'alarmBelow' | 'alarmAbove';
export type Marks = Partial<Record<Mark, number>>;

const TANK_MARKS: Marks = { warnBelow: LOW_MARKS.warn, alarmBelow: LOW_MARKS.alarm };

const num = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;

const known = (marks: Record<Mark, number | undefined>): Marks =>
  Object.fromEntries(Object.entries(marks).filter(([, value]) => value !== undefined));

export function marksOf(props: Props, kind: 'both' | 'low'): Marks {
  if (kind === 'low') {
    const read = (prop: 'warnBelow' | 'alarmBelow') =>
      props[prop] === undefined ? TANK_MARKS[prop] : num(props[prop]);
    return known({
      warnBelow: read('warnBelow'),
      alarmBelow: read('alarmBelow'),
      warnAbove: undefined,
      alarmAbove: undefined,
    });
  }
  const { warn, alarm } = (props.thresholds ?? {}) as Thresholds;
  return known({
    warnBelow: num(warn?.lt),
    warnAbove: num(warn?.gt),
    alarmBelow: num(alarm?.lt),
    alarmAbove: num(alarm?.gt),
  });
}

const sideOf = (lt: number | undefined, gt: number | undefined) =>
  lt === undefined && gt === undefined
    ? undefined
    : { ...(lt !== undefined && { lt }), ...(gt !== undefined && { gt }) };

export function thresholdsOf(marks: Marks, inclusive?: boolean): Thresholds | undefined {
  const warn = sideOf(marks.warnBelow, marks.warnAbove);
  const alarm = sideOf(marks.alarmBelow, marks.alarmAbove);
  if (!warn && !alarm) return undefined;
  return { ...(warn && { warn }), ...(alarm && { alarm }), ...(inclusive && { inclusive }) };
}

// The props with one mark changed. Undefined takes it away.
export function withMark(props: Props, kind: 'both' | 'low', mark: Mark, value: number | undefined): Props {
  // A tank without a mark says so: left out, it would draw the usual ones.
  if (kind === 'low') return { ...props, [mark]: value ?? null };
  const next = thresholdsOf(
    { ...marksOf(props, kind), [mark]: value },
    (props.thresholds as Thresholds | undefined)?.inclusive,
  );
  const { thresholds: _before, ...rest } = props;
  return next ? { ...rest, thresholds: next } : rest;
}

// What is odd about them, in a few words. Two that are the wrong way round are the usual
// slip, and the pane would only be in alarm without ever having warned.
export function oddity({ warnBelow, warnAbove, alarmBelow, alarmAbove }: Marks): string | null {
  if (warnBelow !== undefined && alarmBelow !== undefined && alarmBelow > warnBelow) {
    return 'The alarm comes before the warning';
  }
  if (warnAbove !== undefined && alarmAbove !== undefined && alarmAbove < warnAbove) {
    return 'The alarm comes before the warning';
  }
  const low = Math.max(warnBelow ?? -Infinity, alarmBelow ?? -Infinity);
  const high = Math.min(warnAbove ?? Infinity, alarmAbove ?? Infinity);
  if (low >= high) return 'Between these two nothing is normal';
  return null;
}

// What these limits say about the number it shows now.
export function verdict(value: number, marks: Marks, inclusive: boolean): string {
  switch (evaluateThresholds(value, thresholdsOf(marks, inclusive))) {
    case 'alarm':
      return 'an alarm now';
    case 'warn':
      return 'a warning now';
    case 'ok':
      return 'normal now';
    default:
      return 'no limits';
  }
}

export interface Ruler {
  min: number;
  max: number;
}

// The numbers the ruler goes from and to. Its own ends when the pane has some, else what
// is usual for such a thing, and always as far as it takes to have the limits and the
// number of now on it.
export function rulerFor(usual: Ruler, marks: Marks, value: number | null, isFixed: boolean): Ruler {
  if (isFixed) return usual;
  const all = [...Object.values(marks), ...(value === null ? [] : [value])];
  const min = Math.min(usual.min, ...all);
  const max = Math.max(usual.max, ...all);
  const air = (max - min) * 0.06;
  // A mark at the very end cannot be seen.
  return { min: min < usual.min ? min - air : min, max: max > usual.max ? max + air : max };
}

// The next round end past a limit, close enough that the dial is not half empty: 20 for 17.
const STEPS = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
function roundEnd(value: number): number {
  const target = Math.abs(value) * 1.1;
  if (target === 0) return 0;
  const ten = 10 ** Math.floor(Math.log10(target));
  const end = Number(((STEPS.find((step) => step * ten >= target) ?? 10) * ten).toPrecision(3));
  return value < 0 ? -end : end;
}

// A dial with an end of its own and a limit past it is full long before it warns: the pit
// stood at 8 in, so its dial went to 10, and the limits were 14 and 17. The scale makes
// room for them, in the same step.
// Notes to self: an end moves outwards and stays there, or 13 for 14 would draw another dial.
// The one exception is a slip. 1400 typed for 14 left a dial to 2,000, so an end that was
// moved for a limit and is many times too far goes back with it. Percent ends at 100.
const SLIP = 4;
export function withRoom(before: Props, after: Props, usual: Ruler, unit?: string): Props {
  const [was, now] = [before, after].map((props) => Object.values(marksOf(props, 'both')));
  const own = {
    min: typeof before.min === 'number' ? before.min : usual.min,
    max: typeof before.max === 'number' ? before.max : usual.max,
  };
  const [low, high] = [Math.min(...now), Math.max(...now)];
  const past = (max: number) => (high >= max && unit !== '%' ? roundEnd(high) : max);
  const isMoved = was.length > 0 && own.max === roundEnd(Math.max(...was));
  const isSlip = isMoved && own.max >= SLIP * past(usual.max);
  const max = past(isSlip ? usual.max : own.max);
  const min = low < own.min ? Math.min(0, roundEnd(low)) : own.min;
  if (min === own.min && max === own.max) return after;
  return { ...after, min, max };
}

// In percent of the ruler. Off its end it stands at the end.
export const placeOn = ({ min, max }: Ruler, value: number): number =>
  max > min ? Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100)) : 0;

// The stretch where nothing is wrong, for the band on the ruler.
export function normalBand(ruler: Ruler, marks: Marks): { from: number; to: number } | null {
  const limits = limitsOf(thresholdsOf(marks));
  if (limits.length === 0) return null;
  const lows = limits.filter((l) => l.side === 'lo').map((l) => placeOn(ruler, l.value));
  const highs = limits.filter((l) => l.side === 'hi').map((l) => placeOn(ruler, l.value));
  const from = Math.max(0, ...lows);
  const to = Math.min(100, ...highs);
  return from < to ? { from, to } : null;
}
