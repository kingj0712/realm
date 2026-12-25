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
