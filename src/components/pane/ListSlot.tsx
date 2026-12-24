import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { observeSize } from '../../layout/observeSize';
import { rowsThatFit } from './rows';

interface ListSlotProps<T> {
  rows: readonly T[];
  // One row of `render`, with its own key. It gets exactly `rowPx` of height.
  render: (row: T, index: number) => ReactNode;
  // 20 compact, 24 one line, 32 with an avatar, 40 two lines (spec 4.8).
  rowPx?: number;
}

// Whole rows, then "+N more" (spec 4.8). Never half a row, never a scrollbar.
//
// Notes to self:
// - It measures its own slot, because only the slot knows what is left under
//   the hero. The answer kept in state is the ROW COUNT, so a resize re-renders
//   it once per row gained or lost.
// - The slot has min-height: 0 and no height of its own in pane.css. If the
//   rows could push it taller, the measurement would feed itself.
// - Outside a pane of fixed height there is nothing to fit into and every row
//   shows.
export function ListSlot<T>({ rows, render, rowPx = 24 }: ListSlotProps<T>): ReactNode {
  const ref = useRef<HTMLDivElement | null>(null);
  const [room, setRoom] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = (h: number) => setRoom(Math.floor((h + 0.5) / rowPx));
    // Read once by hand, here in the layout effect, so React renders the cut
    // list before the first paint. The observer's own first report comes too
    // late for that: state set from its callback is rendered after the paint, and
    // for a frame every row was drawn, the last one cut in half.
    if (el.clientHeight > 0) fit(el.clientHeight);
    return observeSize(el, (_w, h) => fit(h));
  }, [rowPx]);

  const { shown, more } = rowsThatFit(rows.length, room);
  return (
    <div ref={ref} className="list-slot" style={{ '--list-row': `${rowPx}px` } as React.CSSProperties}>
      {rows.slice(0, shown).map(render)}
      {more > 0 && <div className="list-slot__more">+{more} more</div>}
    </div>
  );
}
