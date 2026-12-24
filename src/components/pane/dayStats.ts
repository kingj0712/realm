// The figures of the last 24 hours, for the stat cells, the foot of a dial and
// the foot of a trend. One place, so no pane prints a high and a low from an
// hour of history, or a "change" against an hour ago (see knowsRange).
import type { FormatLocale } from '../../format/locale';
import { formatDelta } from '../../format/value';
import type { HistorySummary } from '../../hass/historySeries';
import { knowsRange, knowsYesterday } from './context';
import type { Reading } from './reading';
import type { Stat } from './statText';

type Printed = Pick<Reading, 'value' | 'format' | 'decimals'>;

// High, low and average, and with `change` the difference with 24 hours ago.
// Leave `change` off when the line under the hero already says it.
export function dayStats(
  day: HistorySummary | null,
  reading: Printed,
  locale: FormatLocale | undefined,
  change: boolean,
): Stat[] {
  if (!knowsRange(day)) return [];
  const stats: Stat[] = [
    { label: 'High', value: reading.format(day.hi) },
    { label: 'Low', value: reading.format(day.lo) },
    { label: 'Average', value: reading.format(day.mean) },
  ];
  if (change && knowsYesterday(day)) {
    stats.push({ label: 'Change', value: formatDelta(reading.value - day.first, reading.decimals, locale) });
  }
  return stats;
}

// The same as the line under a hero: "H 61 L 49 in 24 h".
export function dayRangeLine(day: HistorySummary | null, format: Reading['format']): string {
  const range = dayRangeText(day, format);
  return range ? `${range} in 24 h` : '';
}

// "H 61 L 49". Say which stretch it is next to it.
export function dayRangeText(day: HistorySummary | null, format: Reading['format']): string | null {
  return knowsRange(day) ? `H ${format(day.hi)} L ${format(day.lo)}` : null;
}
