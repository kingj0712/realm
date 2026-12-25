// A few readings that belong together, as a table: how high the rows are, how big the
// numbers, and when they stand beside each other instead. Pure; the tile draws it.
import type { PaneBox } from '../../layout/paneSize';
import { paneSizeFor } from '../../layout/paneSize';
import type { TileStatus } from './BaseTile';
import type { Reading, Thresholds } from '../pane';
import { FRAME, FRAME_SHORT, INSET_X, capsWidth, lineWidth } from '../pane/fit';
import { columnsThatFit } from '../pane/rows';

export interface Metric {
  id: string;
  entityId: string;
  label: string;
  // Null for a state in a word, and when there is nothing to read.
  reading: Reading | null;
  unit: string;
  // Charging, Offline. Shown when there is no reading.
  word: string;
  unknown: boolean;
  status: TileStatus;
  thresholds?: Thresholds;
}

export interface MetricPlan {
  // rows    a line each: label, trend, number
  // cells   beside each other in a short wide pane, with a big number
  // stats   the same, small, for a short pane too narrow for two columns of rows
  // blocks  one or two in a pane with room for a whole chart each
  look: 'rows' | 'cells' | 'stats' | 'blocks';
  rowPx: number;
  // Cells across, or columns of rows.
  across: number;
}

export const COLUMN_GAP = 32;
export const CELL_GAP = 16;
// Px of a label and its value on one line, of a cell with a 32px number, and of a
// small one.
const PAIR_PX = 132;
const CELL_PX = 116;
const STAT_PX = 66;
const STAT_GAP = 12;

const STEPS = [64, 56, 40, 32, 24, 20];
// With trends in it, a row is not lower than this. Two columns come first.
const TREND_ROW = 32;

// `max` is the owner's own limit on the columns.
export function planMetrics(box: PaneBox, count: number, max: number = Infinity): string {
  const { cls, h, w } = paneSizeFor(box.w, box.h);
  const width = box.w - 2 * INSET_X;
  const plan = (look: MetricPlan['look'], rowPx: number, across: number = 1) => `${look}|${rowPx}|${across}`;
  const body = box.h - (h === 'short' ? FRAME_SHORT : FRAME);
  const pairs = Math.max(1, Math.min(max, columnsThatFit(width, PAIR_PX, COLUMN_GAP)));

  if (cls === 'W') {
    const cells = Math.min(max, columnsThatFit(width, CELL_PX, CELL_GAP));
    if (count <= cells) return plan('cells', 64, count);
  }
  if (h === 'short') {
    if (count * 20 <= body && w !== 'wide') return plan('rows', count * 32 <= body ? 32 : 20);
    if (pairs > 1 && Math.ceil(count / pairs) * 32 <= body) return plan('rows', 32, pairs);
    const stats = Math.max(1, Math.min(max, columnsThatFit(width, STAT_PX, STAT_GAP)));
    if (Math.ceil(count / stats) * 32 <= body) return plan('stats', 32, stats);
    return plan('rows', 20, pairs);
  }
  if (count === 1 || (count === 2 && cls !== 'M')) {
    const across = w === 'wide' ? Math.min(2, max) : 1;
    const down = Math.ceil(count / across);
    return plan('blocks', Math.floor((body - (down - 1) * CELL_GAP) / down), across);
  }
  // On a phone a big number and its label have more room over each other.
  if (w === 'narrow' && count * 64 + (count - 1) * 8 <= body) return plan('cells', 64);
  const one = STEPS.find((px) => count * px <= body) ?? 24;
  if (w === 'wide' && one < TREND_ROW && max > 1) {
    return plan('rows', STEPS.find((px) => Math.ceil(count / 2) * px <= body) ?? 24, 2);
  }
  return plan('rows', one);
}

export function readMetricPlan(text: string): MetricPlan {
  const [look, rowPx, across] = text.split('|');
  return { look: look as MetricPlan['look'], rowPx: Number(rowPx), across: Number(across) };
}

export interface Widths {
  label: number;
  number: number;
  unit: number;
  // The widest state that is a word. It takes the place of a number and its unit.
  word: number;
  // A mark in front of a number that is past its limit. The lane is there for all
  // of them, or the numbers would not line up.
  mark: boolean;
}

// "H 178.0 L 149.0"
const RANGE_PX = 84;
const MARK_PX = 18;
const UNIT_GAP = 4;

// The columns of the table, from what stands in them now.
export function metricWidths(metrics: readonly Metric[], px: number, range: boolean): Widths {
  return {
    label: Math.max(range ? RANGE_PX : 0, ...metrics.map((m) => capsWidth(m.label))),
    number: Math.ceil(Math.max(0, ...metrics.map((m) => (m.reading ? m.reading.text.length * 0.6 * px : 0)))),
    word: Math.max(0, ...metrics.map((m) => (m.reading ? 0 : capsWidth(m.word)))),
    unit: Math.ceil(Math.max(0, ...metrics.map((m) => (m.reading ? lineWidth(m.unit) : 0)))),
    mark: metrics.some((m) => m.status === 'warn' || m.status === 'alarm'),
  };
}

export const figurePx = (w: Widths): number =>
  Math.max(w.word, (w.mark ? MARK_PX : 0) + w.number + (w.unit > 0 ? UNIT_GAP + w.unit : 0));

// How big the numbers are, and how each of them is written. All of them get one size.
// A number that is too long even for the smallest is written shorter (1.23M) before
// its label is cut: a number without a name is worth nothing.
export function fitNumbers(
  metrics: readonly Metric[],
  steps: readonly number[],
  // Px for a number, its unit and its mark.
  room: number,
): { px: number; texts: string[] } {
  const lane = metrics.some((m) => m.status === 'warn' || m.status === 'alarm') ? MARK_PX : 0;
  const fits = (m: Metric, text: string, px: number) =>
    text.length * 0.6 * px + (m.unit ? UNIT_GAP + (lineWidth(m.unit) * unitPx(px)) / 12 : 0) + lane <= room;
  const all = (px: number) => metrics.every((m) => !m.reading || fits(m, m.reading.text, px));
  const px = steps.find(all) ?? steps[steps.length - 1];
  return {
    px,
    texts: metrics.map((m) => {
      if (!m.reading) return '';
      const forms = [m.reading.text, ...m.reading.shorter];
      return forms.find((text) => fits(m, text, px)) ?? forms[forms.length - 1];
    }),
  };
}

const unitPx = (px: number) => (px >= 44 ? 16 : 12);

// Px between a label and its number, and a little for a face that runs wider than sums.
export const NAME_GAP = 8 + 2;

export const numberSteps = (look: MetricPlan['look'], rowPx: number): number[] => {
  if (look === 'blocks') return [44, 32, 20];
  if (look === 'cells') return [32, 20];
  if (look === 'stats') return [14];
  return rowPx >= 56 ? [32, 20, 14] : rowPx >= 32 ? [20, 14] : [14];
};
