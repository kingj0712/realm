// What a PM2.5 reading means. Pure.
import type { Thresholds } from '../pane/thresholds';

// The breakpoints of the US air quality index for fine dust, in ug/m3 (EPA, revised
// in May 2024). Not a setting: they are the same for every house.
const GRADES: ReadonlyArray<[upTo: number, word: string]> = [
  [9, 'Good'],
  [35.4, 'Moderate'],
  [55.4, 'Poor'],
  [125.4, 'Unhealthy'],
  [225.4, 'Very unhealthy'],
];

export const gradeOf = (pm25: number): string => GRADES.find(([upTo]) => pm25 <= upTo)?.[1] ?? 'Hazardous';

// The longest words it can be, so the word keeps one size.
export const GRADE_WORDS = ['Moderate', 'Unhealthy'];

// Moderate is the air of a normal day, so it is no warning. From Poor up it is worth
// looking at. It is never an alarm: nothing has to be done this minute, and the
// machine is already doing it.
export const PM25_LIMITS: Thresholds = { warn: { gt: 35.4 } };

// A filter with a tenth of its life left. It still filters: a notice, not a warning.
export const FILTER_DUE = 10;
