import { memo, useMemo, type FC, type PointerEvent, type KeyboardEvent, type ReactNode } from 'react';
import { GridLayout, useContainerWidth, noCompactor } from 'react-grid-layout';
import {
  CANONICAL_COLS,
  GRID_MARGIN,
  LIST_BELOW,
  ROW_HEIGHT,
  breakpointForWidth,
  reflow,
  type Breakpoint,
  type GridItem,
  type GridMetrics,
} from './grid';
import { Pane } from './PaneContext';
import { gridPaneBox, type PaneBox } from './paneSize';
import { layoutOn } from './phoneOrder';

export interface GridTile extends GridItem {
  type: string;
  layouts?: Partial<Record<Breakpoint, { x: number; y: number; w: number; h: number }>>;
}

// What edit mode puts on the grid. The grid itself knows nothing about editing: it says
// where the panes are, and edit/canvas/ does the rest.
export interface GridEditor {
  selectedIds: readonly string[];
  // On top of one pane, inside the box that is lifted with it.
  over: (item: GridTile) => ReactNode;
  // Over the whole grid, in the same px.
  layer: (metrics: GridMetrics) => ReactNode;
  // In the place of the grid where that is too narrow to edit.
  list: (width: number) => ReactNode;
  onPointerDown: (e: PointerEvent<HTMLElement>) => void;
  onKeyDown: (e: KeyboardEvent<HTMLElement>) => void;
}

interface DashboardGridProps {
  items: readonly GridTile[];
  editor?: GridEditor | null;
  renderTile: (item: GridTile) => ReactNode;
}

// Picks the layout to display:
//  - Editing: always the canonical 12-col layout, whatever the width, so you
//    are always editing the thing that gets saved.
//  - Viewing at desktop width: canonical.
//  - Viewing narrower: the order somebody gave this breakpoint, or the layout
//    they made for it, otherwise an automatic reflow (reading order, no overlaps).
// Looking never writes: a phone cannot rewrite the saved desktop layout.
function displayLayout(items: readonly GridTile[], width: number, isEditing: boolean) {
  const { bp, cols } = breakpointForWidth(width);
  if (isEditing || cols >= CANONICAL_COLS) {
    return { cols: CANONICAL_COLS, layout: items.map(({ id, x, y, w, h }) => ({ i: id, x, y, w, h })) };
  }
  const placed: readonly GridItem[] =
    layoutOn(items, bp) ??
    reflow(
      items.map(({ id, x, y, w, h }) => ({ id, x, y, w, h })),
      cols,
    );
  return { cols, layout: placed.map(({ id, x, y, w, h }) => ({ i: id, x, y, w, h })) };
}

// At once: from the end of a long page it would take a moment to come up.
const NO_HEIGHT = { height: 0, transition: 'none' };

interface GridPaneProps {
  item: GridTile;
  box: PaneBox | undefined;
  // In edit mode nothing in a pane can be pressed or reached with Tab.
  isInert: boolean;
  renderTile: (item: GridTile) => ReactNode;
}

// One tile in its pane. Memoized on purpose: this grid re-renders on every
// frame of a window resize (its width is React state) and must not take every
// tile with it.
// Notes to self: `box` is left out of the comparison because only the first
// render reads it. Do not "fix" that by adding it: it changes on every frame.
// For the memo to work the caller has to pass a stable renderTile.
const GridPane = memo<GridPaneProps>(
  ({ item, box, isInert, renderTile }) => (
    <Pane initial={box} inert={isInert}>
      {renderTile(item)}
    </Pane>
  ),
  (prev, next) =>
    prev.item === next.item && prev.isInert === next.isInert && prev.renderTile === next.renderTile,
);
GridPane.displayName = 'GridPane';

// The panes of a tab in their places. react-grid-layout only places them. Dragging and
// resizing are our own (edit/canvas/): it can neither trade two panes nor say why a drop
// was refused, and it wants to be the only one that moves anything.
export const DashboardGrid: FC<DashboardGridProps> = ({ items, editor, renderTile }) => {
  // measureBeforeMount: without it the grid is first drawn at a made-up 1280px
  // and corrected a moment later, so a phone built (and animated out of) the
  // whole desktop layout on every load, with every pane at the wrong size.
  const { width, containerRef, mounted } = useContainerWidth({ measureBeforeMount: true });
  const isEditing = editor != null;
  const { cols, layout } = useMemo(() => displayLayout(items, width, isEditing), [items, width, isEditing]);
  // Each pane's box from the DISPLAYED layout (after reflow), for its first
  // render only. From then on the pane measures itself.
  const boxes = useMemo(
    () => new Map(layout.map((l) => [l.i, gridPaneBox(l, cols, width)])),
    [layout, cols, width],
  );
  const isList = isEditing && width < LIST_BELOW;

  return (
    <div ref={containerRef} className="dashboard-grid-container">
      {mounted && isList && editor.list(width)}
      {mounted && !isList && (
        <div
          className={`dashboard-canvas${isEditing ? ' dashboard-canvas--editing' : ''}`}
          onPointerDown={editor?.onPointerDown}
          onKeyDown={editor?.onKeyDown}
        >
          <GridLayout
            className="dashboard-grid"
            width={width}
            layout={layout}
            // The height it works out for no panes is -8px, which is no height to the browser,
            // so it kept the one of the tab before: "Add the first pane" stood 3,000px down on
            // a black page. Left out altogether, the first panes of a page come a good deal
            // later on a tablet.
            style={items.length === 0 ? NO_HEIGHT : undefined}
            gridConfig={{ cols, rowHeight: ROW_HEIGHT, margin: GRID_MARGIN, containerPadding: [0, 0] }}
            compactor={noCompactor}
            dragConfig={{ enabled: false }}
            resizeConfig={{ enabled: false }}
          >
            {items.map((item) => {
              const cls = ['grid-tile'];
              if (isEditing) cls.push('grid-tile--editing');
              if (editor?.selectedIds.includes(item.id)) cls.push('grid-tile--selected');
              return (
                <div key={item.id} className={cls.join(' ')} data-tile-id={item.id}>
                  {/* Two boxes: the grid moves the outer one, a drag the inner one. */}
                  <div className="grid-tile__lift">
                    <GridPane
                      item={item}
                      box={boxes.get(item.id)}
                      isInert={isEditing}
                      renderTile={renderTile}
                    />
                    {editor?.over(item)}
                  </div>
                </div>
              );
            })}
          </GridLayout>
          {editor?.layer({ width, cols })}
        </div>
      )}
    </div>
  );
};
