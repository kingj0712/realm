import {
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from 'react';
import { observeSize } from '../../layout/observeSize';

// Drawn above and below what is seen, in px. A wheel does not catch up with it.
const SPARE_PX = 360;
// Drawn again only when the list has moved by this much.
const STEP_PX = 120;

export interface RowListHandle {
  // The keyboard goes to the first row.
  enter: () => void;
}

interface RowListProps<R extends { key: string }> {
  label: string;
  rows: readonly R[];
  heightOf: (row: R) => number;
  // A row somebody can be on. A title is not.
  canStop: (row: R) => boolean;
  // Keys that mean something for the row the keyboard is on. True: that was one.
  onRowKey?: (row: R, e: KeyboardEvent) => boolean;
  // Up from the first row: back to the search field.
  onLeave?: () => void;
  ref?: Ref<RowListHandle>;
  className?: string;
  children: (row: R, isStop: boolean) => ReactNode;
}

// A long list of which only the rows on screen are in the page: a house has 2,500 things,
// and every row listens to one of them.
//
// Notes to self:
// - The heights are known beforehand, so where a row stands is a sum and nothing is ever
//   measured. A row that wants another height has to say so in heightOf.
// - One row takes the Tab key, and the arrows go from row to row. That row stays in the
//   page also when it is scrolled away, or the focus would fall on the floor.
// - It is a grid to a screen reader: rows with a level, and in each one the row itself and
//   a plus. A tree may not have a second button in a row.
export function RowList<R extends { key: string }>({
  label,
  rows,
  heightOf,
  canStop,
  onRowKey,
  onLeave,
  ref,
  className,
  children,
}: RowListProps<R>) {
  const box = useRef<HTMLDivElement | null>(null);
  const [view, setView] = useState({ top: 0, height: 900 });
  const [stopKey, setStopKey] = useState<string | null>(null);
  // Set by a key, read after the row is there.
  const wants = useRef<string | null>(null);

  const tops = useMemo(() => {
    const out = [0];
    for (const row of rows) out.push(out[out.length - 1] + heightOf(row));
    return out;
  }, [rows, heightOf]);
  const total = tops[rows.length];

  const indexAt = (px: number): number => {
    let low = 0;
    let high = rows.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (tops[middle + 1] <= px) low = middle + 1;
      else high = middle;
    }
    return low;
  };

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    return observeSize(el, (_, height) =>
      setView((now) => (now.height === height ? now : { ...now, height })),
    );
  }, []);

  const found = rows.findIndex((row) => row.key === stopKey && canStop(row));
  const stop = found >= 0 ? found : rows.findIndex(canStop);
  const from = indexAt(view.top - SPARE_PX);
  const to = Math.min(rows.length, indexAt(view.top + view.height + SPARE_PX + STEP_PX) + 1);
  const shown = rows.slice(from, to).map((row, i) => [row, from + i] as const);
  if (found >= 0 && (found < from || found >= to)) shown.push([rows[found], found]);

  const focusRow = (key: string) =>
    box.current
      ?.querySelector<HTMLElement>(`[data-row-key="${CSS.escape(key)}"] [data-row-main]`)
      ?.focus({ preventScroll: true });

  useLayoutEffect(() => {
    if (wants.current === null) return;
    focusRow(wants.current);
    wants.current = null;
  });

  const goTo = (i: number) => {
    const el = box.current;
    if (!el || !rows[i]) return;
    const { scrollTop, clientHeight } = el;
    // With the title over it, when there is one.
    const above = i > 0 && !canStop(rows[i - 1]) ? tops[i - 1] : tops[i];
    if (above < scrollTop) el.scrollTop = above;
    else if (tops[i + 1] > scrollTop + clientHeight) el.scrollTop = tops[i + 1] - clientHeight;
    wants.current = rows[i].key;
    setStopKey(rows[i].key);
    setView((now) => ({ ...now, top: el.scrollTop }));
  };
  const step = (at: number, by: 1 | -1): number => {
    let i = at + by;
    while (rows[i] && !canStop(rows[i])) i += by;
    return rows[i] ? i : -1;
  };

  useImperativeHandle(ref, () => ({ enter: () => goTo(rows.findIndex(canStop)) }));

  const onKeyDown = (e: KeyboardEvent) => {
    const key = (e.target as HTMLElement).closest<HTMLElement>('[data-row-key]')?.dataset.rowKey;
    const at = rows.findIndex((row) => row.key === key);
    if (at < 0) return;
    if (onRowKey?.(rows[at], e)) {
      e.preventDefault();
      return;
    }
    const keys: Record<string, () => number> = {
      ArrowDown: () => step(at, 1),
      ArrowUp: () => step(at, -1),
      Home: () => step(-1, 1),
      End: () => step(rows.length, -1),
    };
    const to = keys[e.key]?.();
    if (to === undefined) return;
    e.preventDefault();
    if (to >= 0) goTo(to);
    else if (e.key === 'ArrowUp') onLeave?.();
  };

  return (
    <div
      ref={box}
      className={`row-list${className ? ` ${className}` : ''}`}
      role="treegrid"
      aria-label={label}
      aria-rowcount={rows.length}
      onKeyDown={onKeyDown}
      onScroll={(e) => {
        const top = Math.floor(e.currentTarget.scrollTop / STEP_PX) * STEP_PX;
        setView((now) => (now.top === top ? now : { ...now, top }));
      }}
      onFocus={(e) => {
        const key = (e.target as HTMLElement).closest<HTMLElement>('[data-row-key]')?.dataset.rowKey;
        if (key) setStopKey(key);
      }}
    >
      <div className="row-list__all" role="presentation" style={{ height: total }}>
        {shown.map(([row, i]) => (
          <div
            key={row.key}
            className="row-list__row"
            role="presentation"
            data-row-key={row.key}
            style={{ top: tops[i], height: tops[i + 1] - tops[i] }}
          >
            {children(row, i === stop)}
          </div>
        ))}
      </div>
    </div>
  );
}
