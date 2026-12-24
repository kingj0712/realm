// Pure scale math for HeatmapTile.
//
// Notes to self: the color floor used to be forced to 0 (Math.min(...series,
// 0)), so data running 22 to 45 only used the top half of the ramp and every
// cell looked the same cyan. The ramp now spans the data's own min to max, and
// the legend prints those same two numbers, so the ends of the bar mean what
// they say.

export interface HeatmapRange {
  min: number;
  max: number;
}

// The history attribute as a list, whatever the entity actually holds.
// Notes to self: attributes come from integrations and templates, so this can
// be a number, a string or an object. Anything that is not an array is "no
// data". Iterating it used to throw and take the pane down (and the whole
// Components page, which has no error boundary).
export function heatmapSeries(raw: unknown): unknown[] {
  return Array.isArray(raw) ? raw : [];
}

// Min and max of the usable values. Gaps (null, NaN, text) are skipped, not
// read as zero. Returns null when nothing is usable.
export function heatmapRange(series: readonly unknown[]): HeatmapRange | null {
  let min = Infinity;
  let max = -Infinity;
  for (const v of series) {
    if (typeof v !== 'number' || !Number.isFinite(v)) continue;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return min <= max ? { min, max } : null;
}

// Where a value sits on the ramp: 0 at the range min, 1 at the range max.
// A flat series has no low or high, so every cell gets the middle of the ramp.
export function heatmapLevel(value: number, range: HeatmapRange): number {
  const span = range.max - range.min;
  if (span <= 0) return 0.5;
  return Math.max(0, Math.min(1, (value - range.min) / span));
}
