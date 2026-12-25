import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { observeSize } from '../../layout/observeSize';
import { columnsThatFit, pickRows, rowsThatFit, withoutLastHeading } from './rows';

interface ListSlotProps<T> {
  rows: readonly T[];
  // One row of `render`, with its own key. It gets exactly `rowPx` of height.
  render: (row: T, index: number) => ReactNode;
  // 20 compact, 24 one line, 32 with an avatar or a control, 40 two lines
  // (spec 4.8).
  rowPx?: number;
  // The rows that must not be the ones left out: open doors, late trains. The
  // order on screen stays the one you gave.
  first?: (row: T) => boolean;
  // Lay the rows out in columns at least this wide, for a list in a wide pane: a
  // name and its state 600px apart are not read as one line. About 200.
  columnPx?: number;
  // Rows that only introduce the ones after them ("Yesterday"). They do not count
  // as left out, and never stand last. Not together with `first`.
  heading?: (row: T) => boolean;
  // The last line, when some are left out. "+3 more" unless you can say it
  // better ("+3 closed").
  more?: (left: number) => string;
  // A 16px line right under the last row: the axis of the strips in the rows.
  foot?: ReactNode;
}

// Mirrors --col-gap-split in tokens.css.
const COLUMN_GAP = 32;
const FOOT_PX = 16;

// Whole rows, then "+N more" (spec 4.8). Never half a row, never a scrollbar.
//
// Notes to self:
// - It measures its own slot, because only the slot knows what is left under
//   the hero. The answer kept in state is a COUNT, so a resize re-renders it
//   once per row gained or lost.
// - The slot has min-height: 0 and no height of its own in pane.css. If the
//   rows could push it taller, the measurement would feed itself.
// - Outside a pane of fixed height there is nothing to fit into and every row
//   shows.
export function ListSlot<T>({
  rows,
  render,
  rowPx = 24,
  first,
  columnPx,
  heading,
  more: moreText = (left) => `+${left} more`,
  foot,
}: ListSlotProps<T>): ReactNode {
  const ref = useRef<HTMLDivElement | null>(null);
  // Rows down and columns across, as one string: a new object would be a new
  // state on every report.
  const [room, setRoom] = useState<string | null>(null);
  const footPx = foot == null ? 0 : FOOT_PX;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = (w: number, h: number) =>
      setRoom(
        `${Math.floor((h - footPx + 0.5) / rowPx)}|${columnPx ? columnsThatFit(w, columnPx, COLUMN_GAP) : 1}`,
      );
    // Read once by hand, here in the layout effect, so React renders the cut
    // list before the first paint. The observer's own first report comes too
    // late for that: state set from its callback is rendered after the paint, and
    // for a frame every row was drawn, the last one cut in half.
    if (el.clientHeight > 0) fit(el.clientWidth, el.clientHeight);
    return observeSize(el, fit);
  }, [rowPx, columnPx, footPx]);

  const [down, across] = room ? room.split('|').map(Number) : [null, 1];
  const fitted = rowsThatFit(rows.length, down == null ? null : down * across);
  const { shown, more } =
    heading && fitted.more > 0 ? withoutLastHeading(rows, fitted.shown, heading) : fitted;
  const lines = shown + (more > 0 ? 1 : 0);
  // Three rows in a strip that has room for five columns are three wide ones.
  const columns = Math.min(across, Math.max(1, lines));
  return (
    <div
      ref={ref}
      className={`list-slot${columns > 1 ? ' list-slot--columns' : ''}`}
      style={
        {
          '--list-row': `${rowPx}px`,
          '--list-cols': columns,
          // Filled down and then across, like a page.
          '--list-lines': Math.ceil(lines / columns),
        } as CSSProperties
      }
    >
      {pickRows(rows, shown, first).map(render)}
      {more > 0 && <div className="list-slot__more">{moreText(more)}</div>}
      {foot != null && <div className="list-slot__foot">{foot}</div>}
    </div>
  );
}
