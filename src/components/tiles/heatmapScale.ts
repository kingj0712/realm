// Pure scale math for the calendar map (HeatGrid).
//
// Notes to self: the color floor used to be forced to 0, so data running 22 to 45 only
// used the top half of the ramp and every cell looked the same cyan. The ramp now spans
// the data's own min to max, and the header prints those same two numbers.
import type { DayValue } from './dailyValues';

export interface HeatmapRange {
  min: number;
  max: number;
}

// From the lowest to the highest of the finished days. The first hours of today are no low:
// at two in the morning the scale began at 16 litres, and every other day had one blue.
// Today counts as soon as it is the highest. Null when no day is known.
//
// `print` is how a value is written. Days that all read 10.0 are one color: a few hundredths
// of a degree were a pattern of four weeks, with a highest day in it.
export function heatmapRange(
  days: readonly DayValue[],
  print: (value: number) => string = String,
): HeatmapRange | null {
  const known = days.filter((d): d is DayValue & { value: number } => d.value != null);
  if (known.length === 0) return null;
  const finished = known.filter((d) => !d.today);
  const low = finished.length > 0 ? finished : known;
  const min = Math.min(...low.map((d) => d.value));
  const max = Math.max(...known.map((d) => d.value));
  return { min: print(min) === print(max) ? max : min, max };
}

// Where a value sits on the ramp: 0 at the range min, 1 at the range max. Today can be
// under it, and has the lowest tone then.
// A flat series has no low or high, so every cell gets the middle of the ramp.
export function heatmapLevel(value: number, range: HeatmapRange): number {
  const span = range.max - range.min;
  if (span <= 0) return 0.5;
  return Math.max(0, Math.min(1, (value - range.min) / span));
}
