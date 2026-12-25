import type { PaneBox } from '../../layout/paneSize';
import { paneSizeFor } from '../../layout/paneSize';
import { roomUnderLead } from '../pane/fit';

// Mirror .week-grid in environment.css: the letters of the days, and the two heights a
// week can have.
const NAMES = 20;
const ROW_LOW = 20;
const ROW = 24;

// How many weeks of calendar a pane has room for under or beside its hero. 0 = leave it
// out.
export function weeksThatFit(box: PaneBox): number {
  const { cls } = paneSizeFor(box.w, box.h);
  if (cls === 'S') return 0;
  if (cls === 'W') return 2;
  if (cls === 'M') {
    const weeks = Math.floor((roomUnderLead(box) - NAMES) / ROW_LOW);
    return weeks < 2 ? 0 : weeks;
  }
  const px = cls === 'T' ? roomUnderLead(box) : box.h - 48;
  return Math.min(cls === 'XL' ? 10 : 6, Math.floor((px - NAMES) / ROW));
}

// The weeks that go under the figures of an XL pane, where those take `taken` px. 0 when
// there would be fewer than two.
export function weeksUnder(box: PaneBox, taken: number, most: number, low = false): number {
  const px = roomUnderLead(box) - taken - NAMES;
  const weeks = Math.min(most, Math.floor(px / (low ? ROW_LOW : ROW)));
  return weeks < 2 ? 0 : weeks;
}

export interface SheetFit {
  low: boolean;
  // The first week shown and how many. All of them where they fit.
  from: number;
  count: number;
}

// A sheet of `weeks` weeks in `px` of height: the usual rows, the low ones, or as many of
// those as there are, with the one before this week (`at`) if that still leaves this one.
export function fitSheet(px: number, weeks: number, at: number): SheetFit {
  const room = px - NAMES;
  if (weeks * ROW <= room) return { low: false, from: 0, count: weeks };
  const count = Math.min(weeks, Math.max(0, Math.floor(room / ROW_LOW)));
  const from = Math.min(Math.max(0, count > 1 ? at - 1 : at), weeks - count);
  return { low: true, from, count };
}
