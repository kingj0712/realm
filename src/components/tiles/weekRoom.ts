import type { PaneBox } from '../../layout/paneSize';
import { paneSizeFor } from '../../layout/paneSize';
import { roomUnderLead } from '../pane/fit';

const NAMES = 20;
const ROW_MIN = 17;
const ROW_AIRY = 24;

// How many weeks of calendar a pane has room for under or beside its hero. Tight
// rows at M, where a fourth week is worth more than air. 0 = leave it out.
export function weeksThatFit(box: PaneBox): number {
  const { cls } = paneSizeFor(box.w, box.h);
  if (cls === 'S') return 0;
  if (cls === 'W') return 2;
  if (cls === 'M') {
    const weeks = Math.floor((roomUnderLead(box) - NAMES) / ROW_MIN);
    return weeks < 2 ? 0 : weeks;
  }
  const px = cls === 'T' ? roomUnderLead(box) : box.h - 48;
  return Math.min(6, Math.floor((px - NAMES) / ROW_AIRY));
}
