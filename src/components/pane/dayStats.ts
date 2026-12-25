// The figures of the last 24 hours, for the stat cells, the foot of a dial and
// the foot of a trend. One place, so no pane prints a high and a low from an
// hour of history, or a "change" against an hour ago (see knowsRange).
import type { FormatLocale } from '../../format/locale';
import { formatDelta } from '../../format/value';
import type { HistorySummary } from '../../hass/historySeries';
import { knowsRange, knowsYesterday } from './context';
import type { Reading } from './reading';
import type { Stat } from './statText';

type Printed = Pick<Reading, 'value' | 'format' | 'decimals'> & Partial<Pick<Reading, 'meter'>>;
type Ranged = Pick<Reading, 'format'> & Partial<Pick<Reading, 'meter'>>;

// What changed in 24 hours. For a meter it is what it counted: one that started over
// an hour ago has not gone down by 12,141.
export const changeOf = (day: HistorySummary, { value, meter }: Pick<Printed, 'value' | 'meter'>): number =>
  meter === 'up' ? day.used : value - day.first;

// High, low and average, and with `change` the difference with 24 hours ago.
// Leave `change` off when the line under the hero already says it.
export function dayStats(
  day: HistorySummary | null,
  reading: Printed,
  locale: FormatLocale | undefined,
  change: boolean,
): Stat[] {
  if (!knowsRange(day)) return [];
  const stats: Stat[] = reading.meter
    ? []
    : [
        { label: 'High', value: reading.format(day.hi) },
        { label: 'Low', value: reading.format(day.lo) },
        { label: 'Average', value: reading.format(day.mean) },
      ];
  if (change && knowsYesterday(day)) {
    stats.push({ label: 'Change', value: formatDelta(changeOf(day, reading), reading.decimals, locale) });
  }
  return stats;
}

// The low and the high for the foot of a trend (TrendSlot's `range`). Null when there is
// too little of the day to print them, and for a meter, which has neither.
export const rangeOf = (
  day: HistorySummary | null,
  { meter }: Partial<Pick<Reading, 'meter'>>,
): { lo: number; hi: number } | null => (knowsRange(day) && !meter ? { lo: day.lo, hi: day.hi } : null);

// The same as the line under a hero: "H 61 L 49 in 24 h".
export function dayRangeLine(day: HistorySummary | null, reading: Ranged): string {
  const range = dayRangeText(day, reading);
  return range ? `${range} in 24 h` : '';
}

// "H 61 L 49". Say which stretch it is next to it. Null for a meter.
export function dayRangeText(day: HistorySummary | null, { format, meter }: Ranged): string | null {
  return knowsRange(day) && !meter ? `H ${format(day.hi)} L ${format(day.lo)}` : null;
}
