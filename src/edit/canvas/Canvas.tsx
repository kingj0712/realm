import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FC,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { DashboardGrid, type GridEditor, type GridTile } from '../../layout/DashboardGrid';
import { CANONICAL_COLS, type GridMetrics } from '../../layout/grid';
import { observeSize } from '../../layout/observeSize';
import { useHass } from '../../hass';
import { useActiveTab, useDashboard, useDashboardActions, useIsEditing } from '../../state';
import type { LayoutItem } from '../types';
import { leaveCanvas, setCanvas, useCanvas, useCanvasBusy } from './canvasStore';
import { CanvasLayer } from './CanvasLayer';
import { CanvasList } from './CanvasList';
import { boxOf } from './geometry';
import { swapPartners } from './moves';
import { PaneOver } from './PaneOver';
import { setOpenCanvas, startMark, startMove, startResize } from './pointer';
import { readingOrder } from '../../layout/sections';
import { setFriendlyNames } from './words';
import type { Edge } from './sizes';

// How wide the panel at the right is, and the air between it and the pane it is about.
const PANEL_PX = 440;
const PANEL_GAP = 16;

// The pane the panel is about must not lie under it. So the canvas steps to the left, by
// as much as it takes and as a whole: no pane gets another size, because the one that is
// being changed is its own preview (visual-language.md 9.5).
export function panelShift(
  pane: { left: number; right: number },
  room: { left: number; right: number },
): number {
  const covered = pane.right - (room.right - PANEL_PX);
  if (covered <= 0) return 0;
  // Its left edge stays on screen: the name of a pane says more than its end.
  return Math.max(0, Math.min(covered + PANEL_GAP, pane.left - room.left));
}

interface CanvasProps {
  renderTile: (item: GridTile) => ReactNode;
  // The panel is on screen.
  hasPanel: boolean;
}

// The panes of the open tab, and in edit mode everything that can be done to them.
export const Canvas: FC<CanvasProps> = ({ renderTile, hasPanel }) => {
  const { id: tabId, items } = useActiveTab();
  const isEditing = useIsEditing();
  const selectedIds = useDashboard((s) => s.selectedIds);
  const { selectTile } = useDashboardActions();
  const swapping = useCanvas((s) => s.swapping);
  const goTo = useCanvas((s) => s.goTo);
  const isBusy = useCanvasBusy();
  const hass = useHass();
  const root = useRef<HTMLDivElement | null>(null);
  const metrics = useRef<GridMetrics>({ width: 0, cols: CANONICAL_COLS });
  // Where Tab enters the canvas: the pane that was looked at last.
  const [lastStop, setLastStop] = useState<string | null>(null);

  const order = useMemo(() => readingOrder(items), [items]);
  const has = (id: string | null | undefined) => items.some((it) => it.id === id);
  const lastSelected = selectedIds.at(-1);
  const stop = has(lastStop) ? lastStop : has(lastSelected) ? lastSelected : order[0]?.id;
  const partners = useMemo(
    () => new Set(swapping ? swapPartners(items, swapping).map((it) => it.id) : []),
    [items, swapping],
  );

  useEffect(() => {
    if (!isEditing) leaveCanvas();
  }, [isEditing]);
  // What was asked for on one tab is not meant on the next.
  useEffect(() => () => setCanvas({ swapping: null, adding: false }), [tabId]);

  useEffect(() => {
    setFriendlyNames((id) => hass.getEntity(id)?.attributes.friendly_name as string | undefined);
  }, [hass]);

  // Something was made or moved: bring it into view and put the keyboard on it. Not when
  // the focus is in a window or a field, which knows better.
  useEffect(() => {
    if (!goTo) return;
    const pane = root.current?.querySelector<HTMLElement>(`[data-tile-id="${CSS.escape(goTo.id)}"]`);
    if (!pane) return;
    const isCalm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    pane.scrollIntoView({ block: 'nearest', behavior: isCalm ? 'instant' : 'smooth' });
    pane.querySelector<HTMLElement>('[data-hold]')?.focus({ preventScroll: true });
  }, [goTo]);

  const layer = useCallback((m: GridMetrics) => {
    metrics.current = m;
    return (
      <>
        <OpenCanvas root={root} m={m} />
        <CanvasLayer m={m} />
      </>
    );
  }, []);

  const onPointerDown = (e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0 || swapping) return;
    const target = e.target as HTMLElement;
    const edge = target.closest<HTMLElement>('[data-edge]')?.dataset.edge as Edge | undefined;
    const pane = target.closest<HTMLElement>('[data-tile-id]')?.dataset.tileId;
    if (target.closest('.pane-bar')) return;
    if (pane && edge) startResize(e.nativeEvent, pane, edge);
    else if (pane) startMove(e.nativeEvent, pane);
  };

  // Tab goes through the panes in reading order, by way of the action bar of the selected
  // one. In the page they stand in the order they were made in.
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Tab') return;
    const from = e.target as HTMLElement;
    const bar = root.current?.querySelector<HTMLElement>('.pane-bar');
    const inBar = bar?.contains(from) ?? false;
    const buttons = bar ? [...bar.querySelectorAll<HTMLElement>('button')] : [];
    const at = inBar ? lastSelected : from.dataset.hold;
    if (!at) return;
    const hold = (id: string | undefined) =>
      id === undefined ? null : root.current?.querySelector<HTMLElement>(`[data-hold="${CSS.escape(id)}"]`);
    const i = order.findIndex((it) => it.id === at);
    const back = e.shiftKey;
    const n = buttons.indexOf(from);
    let to: HTMLElement | null | undefined;
    if (inBar) to = back ? (buttons[n - 1] ?? hold(at)) : (buttons[n + 1] ?? hold(order[i + 1]?.id));
    else if (!back && at === lastSelected && buttons.length > 0) to = buttons[0];
    else to = hold(order[i + (back ? -1 : 1)]?.id);
    if (!to) return;
    e.preventDefault();
    to.focus();
  };

  const editor: GridEditor | null = isEditing
    ? {
        selectedIds,
        over: (item) => (
          <PaneOver
            item={item as LayoutItem}
            isSelected={selectedIds.includes(item.id)}
            isStop={item.id === stop}
            isPartner={partners.has(item.id)}
          />
        ),
        layer,
        list: (width) => <CanvasList width={width} renderTile={renderTile} />,
        onPointerDown,
        onKeyDown,
      }
    : null;

  // ---- stepping aside ----
  const [shift, setShift] = useState(0);
  const selected = selectedIds.length === 1 ? items.find((it) => it.id === selectedIds[0]) : undefined;
  const wantsRoom = isEditing && hasPanel && !isBusy && selected !== undefined;
  useEffect(() => {
    const measure = () => {
      const page = root.current?.parentElement?.getBoundingClientRect();
      if (!wantsRoom || !selected || !page || metrics.current.width === 0) {
        setShift(0);
        return;
      }
      const box = boxOf(selected, metrics.current);
      const left = page.left + box.left;
      setShift(panelShift({ left, right: left + box.width }, { left: page.left, right: window.innerWidth }));
    };
    measure();
    // Not the window: the sidebar of Home Assistant takes room as well.
    return root.current ? observeSize(root.current, measure) : undefined;
  }, [wantsRoom, selected]);

  return (
    <div
      ref={root}
      className="canvas-stage"
      style={shift ? { transform: `translateX(${-shift}px)` } : undefined}
      onFocus={(e) => {
        const id = (e.target as HTMLElement).dataset.hold;
        if (id) setLastStop(id);
      }}
      // Beside the panes: let go of what is selected, or draw a box around several.
      onPointerDown={(e) => {
        if (!isEditing || e.button !== 0) return;
        if ((e.target as HTMLElement).closest('[data-tile-id], .pane-bar, .canvas-list')) return;
        startMark(e.nativeEvent);
      }}
      onClick={(e) => {
        if (!isEditing) return;
        if ((e.target as HTMLElement).closest('[data-tile-id], .pane-bar, .canvas-list')) return;
        if (swapping) setCanvas({ swapping: null });
        else selectTile(null);
      }}
    >
      <DashboardGrid items={items} editor={editor} renderTile={renderTile} />
      {isEditing && items.length === 0 && (
        <p className="canvas-empty">Nothing here yet. Press Add pane to begin.</p>
      )}
    </div>
  );
};

// Tells the gestures which grid is on screen.
const OpenCanvas: FC<{ root: { current: HTMLElement | null }; m: GridMetrics }> = ({ root, m }) => {
  useEffect(() => {
    const grid = root.current?.querySelector<HTMLElement>('.dashboard-canvas');
    if (!grid) return;
    setOpenCanvas({ root: grid, metrics: m });
    return () => setOpenCanvas(null);
  }, [root, m]);
  return null;
};
