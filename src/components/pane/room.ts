import { usePaneValue } from '../../layout/PaneContext';
import { listsFigures, roomUnderLead } from './fit';
import { paneSizeFor } from '../../layout/paneSize';

// The questions a tile asks about height before it passes a slot. The px behind
// them are in fit.ts.

// Is there `px` of height for the block under the hero? Only a regular pane can
// say no: it is the one that gets dragged between 150 and 216px.
export function useRoomFor(px: number): boolean {
  return usePaneValue((box) => paneSizeFor(box.w, box.h).cls !== 'M' || roomUnderLead(box) >= px);
}

// Does this pane list its figures (the `attrs` slot) next to a chart? Then the
// line under the hero should not say them as well: pass it to NumberContext.
export function useListsFigures(): boolean {
  return usePaneValue(listsFigures);
}
