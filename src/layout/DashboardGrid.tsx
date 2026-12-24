import { memo, useEffect, useMemo, useRef, type FC, type ReactNode } from 'react';
import { GridLayout, useContainerWidth, noCompactor, type Layout } from 'react-grid-layout';
import {
  CANONICAL_COLS,
  GRID_MARGIN,
  ROW_HEIGHT,
  breakpointForWidth,
  reflow,
  type Breakpoint,
  type GridItem,
  type LayoutChange,
} from './grid';
import { Pane } from './PaneContext';
import { gridPaneBox, type PaneBox } from './paneSize';

// Fixed-slot behavior: tiles stay where they are dropped (no gravity), and a
// drop onto an occupied cell snaps back instead of shoving neighbors around.
const fixedSlotCompactor = { ...noCompactor, preventCollision: true };

export interface GridTile extends GridItem {
  type: string;
  layouts?: Partial<Record<Breakpoint, { x: number; y: number; w: number; h: number }>>;
}

// Lives in grid.ts so the store can use it without importing a component.
export type { LayoutChange } from './grid';

interface DashboardGridProps {
  items: readonly GridTile[];
  isEditing: boolean;
  selectedId: string | null;
  // Tile to scroll into view and briefly highlight (e.g. just added).
  focusId?: string | null;
  onSelect: (id: string) => void;
  // Only called when the user finishes a drag or resize. Never called for
  // automatic re-layouts, so viewing on a narrow screen can't rewrite the
  // saved desktop layout (the old onLayoutChange bug).
  onCommit: (changes: LayoutChange[]) => void;
  onDuplicate: (id: string) => void;
  onRemove: (id: string) => void;
  renderTile: (item: GridTile) => ReactNode;
  tileName: (type: string) => string | undefined;
}

// Picks the layout to display:
//  - Editing: always the canonical 12-col layout, whatever the width, so you
//    are always editing the thing that gets saved.
//  - Viewing at desktop width: canonical.
//  - Viewing narrower: hand-made per-breakpoint layout if every tile has one,
//    otherwise an automatic reflow (reading order, no overlaps).
function displayLayout(items: readonly GridTile[], width: number, isEditing: boolean) {
  const { bp, cols } = breakpointForWidth(width);
  if (isEditing || cols >= CANONICAL_COLS) {
    return { cols: CANONICAL_COLS, layout: items.map(({ id, x, y, w, h }) => ({ i: id, x, y, w, h })) };
  }
  const manual = items.every((it) => it.layouts?.[bp]);
  const placed = manual
    ? items.map((it) => ({ id: it.id, ...it.layouts![bp]! }))
    : reflow(
        items.map(({ id, x, y, w, h }) => ({ id, x, y, w, h })),
        cols,
      );
  return { cols, layout: placed.map(({ id, x, y, w, h }) => ({ i: id, x, y, w, h })) };
}

function diff(items: readonly GridTile[], next: Layout): LayoutChange[] {
  const byId = new Map(next.map((n) => [n.i, n] as const));
  const out: LayoutChange[] = [];
  for (const it of items) {
    const n = byId.get(it.id);
    if (n && (n.x !== it.x || n.y !== it.y || n.w !== it.w || n.h !== it.h)) {
      out.push({ id: it.id, x: n.x, y: n.y, w: n.w, h: n.h });
    }
  }
  return out;
}

interface GridPaneProps {
  item: GridTile;
  box: PaneBox | undefined;
  renderTile: (item: GridTile) => ReactNode;
}

// One tile in its pane. Memoized on purpose: this grid re-renders on every
// frame of a window resize (its width is React state) and must not take every
// tile with it.
// Notes to self: `box` is left out of the comparison because only the first
// render reads it. Do not "fix" that by adding it: it changes on every frame.
// For the memo to work the caller has to pass a stable renderTile.
const GridPane = memo<GridPaneProps>(
  ({ item, box, renderTile }) => <Pane initial={box}>{renderTile(item)}</Pane>,
  (prev, next) => prev.item === next.item && prev.renderTile === next.renderTile,
);
GridPane.displayName = 'GridPane';

export const DashboardGrid: FC<DashboardGridProps> = ({
  items,
  isEditing,
  selectedId,
  focusId,
  onSelect,
  onCommit,
  onDuplicate,
  onRemove,
  renderTile,
  tileName,
}) => {
  // measureBeforeMount: without it the grid is first drawn at a made-up 1280px
  // and corrected a moment later, so a phone built (and animated out of) the
  // whole desktop layout on every load, with every pane at the wrong size.
  const { width, containerRef, mounted } = useContainerWidth({ measureBeforeMount: true });
  const { cols, layout } = useMemo(() => displayLayout(items, width, isEditing), [items, width, isEditing]);
  const gridRef = useRef<HTMLDivElement | null>(null);
  // Each pane's box from the DISPLAYED layout (after reflow), for its first
  // render only. From then on the pane measures itself.
  const boxes = useMemo(
    () => new Map(layout.map((l) => [l.i, gridPaneBox(l, cols, width)])),
    [layout, cols, width],
  );

  // Scroll a freshly added/duplicated tile into view and flash it so the user
  // sees where it landed instead of hunting at the bottom of the page.
  useEffect(() => {
    if (!focusId || !gridRef.current) return;
    const el = gridRef.current.querySelector<HTMLElement>(`[data-tile-id="${focusId}"]`);
    if (!el) return;
    el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    el.classList.add('grid-tile--flash');
    const t = window.setTimeout(() => el.classList.remove('grid-tile--flash'), 1400);
    return () => window.clearTimeout(t);
  }, [focusId, items]);

  const commit = (next: Layout) => {
    const changes = diff(items, next);
    if (changes.length) onCommit(changes);
  };

  return (
    <div ref={containerRef} className="dashboard-grid-container">
      {mounted && (
        <GridLayout
          className={`dashboard-grid${isEditing ? ' dashboard-grid--editing' : ''}`}
          innerRef={gridRef}
          width={width}
          layout={layout}
          gridConfig={{ cols, rowHeight: ROW_HEIGHT, margin: GRID_MARGIN, containerPadding: [0, 0] }}
          compactor={fixedSlotCompactor}
          dragConfig={{
            enabled: isEditing,
            // Whole tile is the drag surface; only the action buttons and the
            // resize handle opt out. 4px threshold keeps clicks as clicks.
            cancel: '.grid-tile__actions, .react-resizable-handle',
            threshold: 4,
          }}
          resizeConfig={{ enabled: isEditing, handles: ['se'] }}
          onDragStop={(next) => commit(next)}
          onResizeStop={(next) => commit(next)}
        >
          {items.map((item) => {
            const selected = selectedId === item.id;
            const cls = ['grid-tile', isEditing && 'grid-tile--editing', selected && 'grid-tile--selected']
              .filter(Boolean)
              .join(' ');
            return (
              <div key={item.id} className={cls} data-tile-id={item.id}>
                <GridPane item={item} box={boxes.get(item.id)} renderTile={renderTile} />
                {isEditing && (
                  <div
                    className="grid-tile__overlay"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelect(item.id);
                    }}
                  >
                    <div className="grid-tile__actions">
                      <button
                        type="button"
                        className="grid-tile__action"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDuplicate(item.id);
                        }}
                        aria-label="Duplicate tile"
                        title="Duplicate"
                      >
                        ⎘
                      </button>
                      <button
                        type="button"
                        className="grid-tile__action grid-tile__action--danger"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemove(item.id);
                        }}
                        aria-label="Delete tile"
                        title="Delete"
                      >
                        ✕
                      </button>
                    </div>
                    <div className="grid-tile__name">{tileName(item.type) ?? item.type}</div>
                  </div>
                )}
              </div>
            );
          })}
        </GridLayout>
      )}
    </div>
  );
};
