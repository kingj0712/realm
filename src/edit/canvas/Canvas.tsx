import {
  useCallback,
  useEffect,
  useLayoutEffect,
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
import { getDashboardStore, useActiveTab, useDashboard, useIsEditing } from '../../state';
import type { LayoutItem } from '../types';
import { canvasStore, leaveCanvas, setCanvas, useCanvas, useCanvasBusy } from './canvasStore';
import { CanvasLayer } from './CanvasLayer';
import { CanvasList } from './CanvasList';
import { around, boxOf } from './geometry';
import { EmptyCanvas } from './EmptyCanvas';
import { swapPartners } from './moves';
import { letGo } from './follow';
import { PaneOver } from './PaneOver';
import { setOpenCanvas, startMark, startMove, startResize } from './pointer';
import { readingOrder } from '../../layout/sections';
import { setFriendlyNames } from './words';
import type { Edge } from './sizes';

// How wide the panel at the right is, and the air between it and the pane it is about.
const PANEL_PX = 440;
const PANEL_GAP = 16;
// Under this it comes from below (panel.css).
const PANEL_BESIDE = 900;
const PAGE_MARGIN = 24;
// The bar at the top, the tabs and the dock, as in scroll-margin of canvas.css.
const AROUND_PX = 180;
// After this a pane has the size and the place it was given.
const SETTLED_MS = 240;

interface Sides {
  left: number;
  right: number;
}

// The pane the panel is about must not lie under it. So the canvas steps to the left, by
// as much as it takes and as a whole: no pane gets another size, because the one that is
// being changed is its own preview (visual-language.md 9.5). On a wide screen there is
// room for the whole canvas beside the panel. Then it stands there, whatever is selected.
export function panelShift(
  grid: Sides,
  room: Sides,
  pane: Sides | null,
): { shift: number; isDocked: boolean } {
  const edge = room.right - PANEL_PX;
  const whole = Math.max(0, grid.right + PAGE_MARGIN - edge);
  if (grid.left - whole >= room.left + PAGE_MARGIN) return { shift: whole, isDocked: true };
  const covered = pane ? pane.right - edge : 0;
  if (!pane || covered <= 0) return { shift: 0, isDocked: false };
  // Its left edge stays on screen: the name of a pane says more than its end.
  return { shift: Math.max(0, Math.min(covered + PANEL_GAP, pane.left - grid.left)), isDocked: false };
}

// A press beside the panes.
function letGoOfPanes(): void {
  if (canvasStore.getState().swapping) setCanvas({ swapping: null });
  else getDashboardStore().getState().actions.selectTile(null);
}

interface CanvasProps {
  renderTile: (item: GridTile) => ReactNode;
}

// The panes of the open tab, and in edit mode everything that can be done to them.
export const Canvas: FC<CanvasProps> = ({ renderTile }) => {
  const { id: tabId, items } = useActiveTab();
  const isEditing = useIsEditing();
  const selectedIds = useDashboard((s) => s.selectedIds);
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
  useEffect(
    () => () => {
      letGo();
      setCanvas({ swapping: null, adding: false });
    },
    [tabId],
  );

  // Deleted while it waited, by an undo or on another device: nobody is left to trade with.
  const isLost = swapping !== null && !items.some((it) => it.id === swapping);
  useEffect(() => {
    if (isLost) setCanvas({ swapping: null });
  }, [isLost]);

  useEffect(() => {
    setFriendlyNames((id) => hass.getEntity(id)?.attributes.friendly_name as string | undefined);
  }, [hass]);

  // Something was made or moved: bring it into view and put the keyboard on it. Not when
  // the focus is in a window or a field, which knows better.
  useEffect(() => {
    if (!goTo) return;
    let frame = 0;
    let timer = 0;
    let tries = 0;
    const go = () => {
      const pane = root.current?.querySelector<HTMLElement>(`[data-tile-id="${CSS.escape(goTo.id)}"]`);
      if (!pane) {
        // The grid draws a new pane one render after it is in the document.
        if (tries++ < 10) frame = requestAnimationFrame(go);
        return;
      }
      if (!goTo.stay) pane.querySelector<HTMLElement>('[data-hold]')?.focus({ preventScroll: true });
      const isCalm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const show = () => {
        // A title stands for its section, and that is what somebody wants to see of it.
        const section = root.current?.querySelector<HTMLElement>('.section-frame');
        const fits = section && section.offsetHeight < window.innerHeight - AROUND_PX;
        const what = pane.querySelector('.pane-over--header') && fits ? section : pane;
        what.scrollIntoView({ block: 'nearest', behavior: isCalm ? 'instant' : 'smooth' });
      };
      frame = requestAnimationFrame(show);
      // It grows into its place, and the page with it. Asked for only at the start, this
      // would stop at the end the page had before, with half of the pane under the dock.
      timer = window.setTimeout(show, SETTLED_MS);
    };
    go();
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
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
  const [{ shift, isDocked }, setAside] = useState({ shift: 0, isDocked: false });
  // A pane the keyboard has gone to while another one is selected. What has the focus has to
  // be seen as well, and Tab walks on under the panel.
  const [focusedId, setFocused] = useState<string | null>(null);
  const selected = selectedIds.length === 1 ? items.find((it) => it.id === selectedIds[0]) : undefined;
  const wantsPane = useCanvas((s) => s.panel);
  const wantsAdd = useCanvas((s) => s.add !== null);
  const hasPanel = isEditing && (wantsAdd || (wantsPane && selected !== undefined));
  const besideId = useCanvas((s) => s.beside);
  const beside = items.find((it) => it.id === besideId);
  const focused = items.find((it) => it.id === focusedId);
  // It was added beside the pane that was selected then.
  useEffect(() => () => setCanvas({ beside: null }), [selected?.id]);
  useEffect(() => {
    // The same answer as before is no reason to draw the canvas again.
    const stepAside = (next: { shift: number; isDocked: boolean }) =>
      setAside((was) => (was.shift === next.shift && was.isDocked === next.isDocked ? was : next));
    const measure = () => {
      const page = root.current?.parentElement?.getBoundingClientRect();
      const { width } = metrics.current;
      const isBeside = window.innerWidth >= PANEL_BESIDE;
      if (!hasPanel || !page || width === 0 || !isBeside) {
        stepAside({ shift: 0, isDocked: false });
        setCanvas({ isDocked: false, seenTo: null });
        return;
      }
      const shell = root.current?.closest('.shell')?.getBoundingClientRect();
      const grid = { left: page.left, right: page.left + width };
      const room = { left: shell?.left ?? 0, right: window.innerWidth };
      const sidesOf = (panes: readonly LayoutItem[]): Sides => {
        const box = boxOf(around(panes), metrics.current);
        return { left: page.left + box.left, right: page.left + box.left + box.width };
      };
      const what = focused ?? selected;
      const one = what && !isBusy ? sidesOf([what]) : null;
      // Both of them, when they fit beside the panel.
      const two = one && beside ? sidesOf([what!, beside]) : null;
      const free = room.right - PANEL_PX - PANEL_GAP - grid.left;
      const next = panelShift(grid, room, two && two.right - two.left <= free ? two : one);
      stepAside(next);
      // In the px of the grid. What stands at the right end of a pane has to stand before it.
      setCanvas({ isDocked: next.isDocked, seenTo: next.isDocked ? null : free + next.shift });
    };
    measure();
    // Not the window: the sidebar of Home Assistant takes room as well.
    return root.current ? observeSize(root.current, measure) : undefined;
  }, [hasPanel, isBusy, selected, beside, focused]);

  // Beside a panel that stays, all of the page stands further left, and the tabs with it
  // (canvas.css). For a pane that would be covered only the canvas moves, for as long.
  const asideOfTabs = isDocked ? shift : 0;
  useLayoutEffect(() => {
    const page = root.current?.closest<HTMLElement>('.overview');
    page?.style.setProperty('--aside', `${-asideOfTabs}px`);
  }, [asideOfTabs]);

  // ---- beside the page ----
  // A box around several panes can begin in the margin, and a press there lets go of what is
  // selected. On a page without holes, which is what Realm builds, there is hardly a free
  // place between the panes.
  //
  // Notes to self: what counts is where the press began. Somebody marks the text of a field and
  // lets go outside of the panel, and the browser gives that click to whatever holds both ends,
  // which is the page. It closed the settings under their hands.
  const beganFree = useRef(false);
  useEffect(() => {
    const shell = root.current?.closest<HTMLElement>('.shell');
    if (!isEditing || !shell) return;
    const isMargin = (e: Event) => {
      const on = e.composedPath()[0] as HTMLElement;
      return on === shell || on.matches?.('.shell__main, .overview');
    };
    let isDrawing = false;
    const onDown = (e: globalThis.PointerEvent) => {
      isDrawing = e.button === 0 && isMargin(e);
      // This runs before the handler of the canvas below, which has a say about its own places.
      beganFree.current = isDrawing;
      if (isDrawing) startMark(e);
    };
    const onClick = (e: Event) => {
      if (beganFree.current && isMargin(e)) letGoOfPanes();
    };
    // Or the browser marks the words of the page on the way.
    const onSelect = (e: Event) => isDrawing && e.preventDefault();
    shell.addEventListener('pointerdown', onDown);
    shell.addEventListener('click', onClick);
    shell.addEventListener('selectstart', onSelect);
    return () => {
      shell.removeEventListener('pointerdown', onDown);
      shell.removeEventListener('click', onClick);
      shell.removeEventListener('selectstart', onSelect);
    };
  }, [isEditing]);

  return (
    <div
      ref={root}
      className="canvas-stage"
      style={shift ? { transform: `translateX(${-shift}px)` } : undefined}
      onFocus={(e) => {
        const on = e.target as HTMLElement;
        const id = on.dataset.hold;
        if (id) setLastStop(id);
        setFocused(id && on.matches(':focus-visible') ? id : null);
      }}
      onBlur={() => setFocused(null)}
      // Beside the panes: let go of what is selected, or draw a box around several.
      onPointerDown={(e) => {
        if (!isEditing || e.button !== 0) return;
        if ((e.target as HTMLElement).closest('[data-tile-id], .pane-bar, .canvas-list')) return;
        beganFree.current = true;
        startMark(e.nativeEvent);
      }}
      onClick={(e) => {
        if (!isEditing || !beganFree.current) return;
        if ((e.target as HTMLElement).closest('[data-tile-id], .pane-bar, .canvas-list')) return;
        letGoOfPanes();
      }}
    >
      <DashboardGrid items={items} editor={editor} renderTile={renderTile} />
      {isEditing && items.length === 0 && <EmptyCanvas />}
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
