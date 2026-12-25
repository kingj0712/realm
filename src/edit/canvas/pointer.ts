// The gestures on the canvas: moving panes, moving a section, resizing, drawing a box
// around several, and holding something from outside over it. Each one asks landing.ts
// where it is, tells the store (canvasStore.ts) when the answer changes, and changes the
// document once, when it is let go.

import { CANONICAL_COLS, collides, type LayoutChange } from '../../layout/grid';
import { activeTabOf, getDashboardStore } from '../../state';
import { sameJson } from '../../state/sync/content';
import type { LayoutItem } from '../types';
import { canvasStore, setCanvas, type Brought, type Busy } from './canvasStore';
import { follow } from './follow';
import { STEP_Y, boxOf, cellAt, stepX, type Metrics, type Point } from './geometry';
import { byHand, tellWhere } from './commands';
import { dropHeld, landAt, landSection, nearestRow, sameLanding, type Landing } from './landing';
import { liftPanes } from './lift';
import { withSection } from './sections';
import { isSectionHeader, sectionOf, sectionsOf } from '../../layout/sections';
import { freeSpan, nearestSpan, offeredSpans, reachableSpans, spanName, type Edge, type Span } from './sizes';
import { pxText } from './words';

const COLS = CANONICAL_COLS;

// The canvas that is on screen. There is one at most, and none in a list.
interface OpenCanvas {
  root: HTMLElement;
  metrics: Metrics;
}
let open: OpenCanvas | null = null;
export function setOpenCanvas(canvas: OpenCanvas | null): void {
  open = canvas;
}
export const openCanvas = (): OpenCanvas | null => open;

const actions = () => getDashboardStore().getState().actions;
const openItems = (): LayoutItem[] => activeTabOf(getDashboardStore().getState().history.present).items;
const elementOf = (root: HTMLElement, id: string) =>
  root.querySelector<HTMLElement>(`[data-tile-id="${CSS.escape(id)}"]`);

// The pointer in px of the grid. Asked every time: the page scrolls under it, and the
// canvas steps aside for the panel.
function onGrid(root: HTMLElement, at: Point): Point {
  const box = root.getBoundingClientRect();
  return { x: at.x - box.left, y: at.y - box.top };
}

// What lies over the page: the top bar. The dock makes way.
const COVERED = { top: 48, bottom: 0 };

function setBusy(busy: Busy | null): void {
  setCanvas({ busy });
}
// Tell only when the answer is another one.
function setLanding(landing: Landing | null): void {
  const { busy } = canvasStore.getState();
  if (!busy || !('landing' in busy) || sameLanding(busy.landing, landing)) return;
  setBusy({ ...busy, landing });
}
const landingNow = (): Landing | null => {
  const { busy } = canvasStore.getState();
  return busy && 'landing' in busy ? busy.landing : null;
};

// ---- moving ----

// Let go: the panes of the tab as they are now, with what was held in its new place.
//
// Notes to self: never the list from the moment of the press. The press takes the keyboard
// out of a field, and a limit that was typed a moment ago is saved because of that. Writing
// the old list back would throw it away without a word.
function drop(ids: readonly string[], header?: string): (() => void) | null {
  const landing = landingNow();
  const change = (now: LayoutItem[]): LayoutItem[] =>
    landing && ids.every((id) => now.some((it) => it.id === id)) ? dropHeld(now, landing, COLS, header) : now;
  const items = openItems();
  // Back where it was, by whatever way. Then there is nothing to draw, and no step to undo.
  if (sameJson(change(items), items)) return null;
  const inHand = header ? withSection(items, [header], COLS).map((it) => it.id) : ids;
  return () => byHand(inHand, () => actions().changeItems(change));
}

export function startMove(e: PointerEvent, id: string): void {
  const canvas = open;
  const items = openItems();
  const item = items.find((it) => it.id === id);
  if (!canvas || !item) return;
  const { selectedIds } = getDashboardStore().getState();
  const together = selectedIds.includes(id) && selectedIds.length > 1;
  if (isSectionHeader(item, COLS) && !together) startSection(e, item, canvas);
  else startPanes(e, item, together ? selectedIds : [id], canvas);
}

function startPanes(
  e: PointerEvent,
  lead: LayoutItem,
  ids: readonly string[],
  { root, metrics }: OpenCanvas,
) {
  let items = openItems();
  let rects = items.filter((it) => ids.includes(it.id));
  let lifted: ReturnType<typeof liftPanes> | null = null;
  let grip: Point = { x: 0, y: 0 };
  const home = boxOf(lead, metrics);

  follow(e, {
    begin: 'press',
    scrolls: root,
    covered: COVERED,
    onBegin: (at) => {
      grip = onGrid(root, at);
      items = openItems();
      rects = items.filter((it) => ids.includes(it.id));
      // What is not in the hand is not selected, or its frame stays behind.
      if (!getDashboardStore().getState().selectedIds.includes(lead.id)) actions().selectTile(null);
      setBusy({ kind: 'move', ids, lead: lead.id, landing: null });
      lifted = liftPanes(ids.flatMap((one) => elementOf(root, one) ?? []));
    },
    onMove: (at) => {
      const now = onGrid(root, at);
      const by = { x: now.x - grip.x, y: now.y - grip.y };
      lifted?.moveBy(by);
      const question = {
        items,
        held: { rects, lead: lead.id },
        at: cellAt({ x: home.left + by.x, y: home.top + by.y }, metrics),
        pointer: cellAt(now, metrics),
        cols: COLS,
        stepX: stepX(metrics),
      };
      setLanding(landAt(question) ?? nearestRow(question));
    },
    onDrop: () => {
      const landing = landingNow();
      const change = drop(ids);
      if (change) lifted?.drop(change);
      else lifted?.home();
      actions().selectTiles(ids);
      setBusy(null);
      if (landing?.kind !== 'swap' || !change) return;
      const partner = boxOf(
        landing.rects.find((r) => r.id === landing.with)!,
        metrics,
      );
      const top = root.getBoundingClientRect().top + partner.top;
      if (top + partner.height < COVERED.top || top > window.innerHeight) tellWhere(landing.with);
    },
    onCancel: () => {
      lifted?.home();
      setBusy(null);
    },
  });
}

function startSection(e: PointerEvent, header: LayoutItem, { root, metrics }: OpenCanvas) {
  const items = openItems();
  const section = sectionOf(sectionsOf(items, COLS), header.id);
  let lifted: ReturnType<typeof liftPanes> | null = null;
  let grip: Point = { x: 0, y: 0 };
  // The panes of the section stay where they are until it is let go, and fade to say that
  // they go along.
  const along = (section?.items ?? [])
    .filter((it) => it !== header)
    .flatMap((it) => elementOf(root, it.id) ?? []);
  const fade = (on: boolean) => along.forEach((el) => el.toggleAttribute('data-along', on));
  follow(e, {
    begin: 'press',
    scrolls: root,
    covered: COVERED,
    onBegin: (at) => {
      grip = onGrid(root, at);
      actions().selectTile(null);
      fade(true);
      setBusy({
        kind: 'section',
        header: header.id,
        panes: (section?.items.length ?? 1) - 1,
        landing: null,
      });
      const el = elementOf(root, header.id);
      lifted = liftPanes(el ? [el] : []);
    },
    onMove: (at) => {
      const now = onGrid(root, at);
      lifted?.moveBy({ x: now.x - grip.x, y: now.y - grip.y });
      setLanding(landSection(items, cellAt(now, metrics).y, COLS, header.id));
    },
    onDrop: () => {
      fade(false);
      const change = drop([header.id], header.id);
      if (change) lifted?.drop(change);
      else lifted?.home();
      actions().selectTile(header.id);
      setBusy(null);
    },
    onCancel: () => {
      fade(false);
      lifted?.home();
      setBusy(null);
    },
  });
}

// ---- resizing ----

// The smallest a pane gets under the pointer. Smaller than this it would only show that
// it is too small.
const LEAST_PX = { width: 120, height: 64 };

export function startResize(e: PointerEvent, id: string, edge: Edge): void {
  const canvas = open;
  const items = openItems();
  const item = items.find((it) => it.id === id);
  if (!canvas || !item) return;
  const { root, metrics } = canvas;
  const el = elementOf(root, id);
  const from = boxOf(item, metrics);
  const px = (span: Span) => boxOf({ x: item.x, y: item.y, ...span }, metrics);
  const offered = offeredSpans(item, edge);
  const spans = reachableSpans(item, items, edge, COLS);
  const others = spans.filter((span) => span.w !== item.w || span.h !== item.h);
  let span: Span = { w: item.w, h: item.h };
  let grip: Point = { x: 0, y: 0 };
  let lifted: ReturnType<typeof liftPanes> | null = null;
  const tell = (says: string) => {
    const { busy } = canvasStore.getState();
    const rect = { x: item.x, y: item.y, ...span };
    if (busy?.kind === 'resize' && busy.says === says && busy.rect.w === rect.w && busy.rect.h === rect.h) {
      return;
    }
    setBusy({ kind: 'resize', id, rect, sizes: others.map((o) => ({ x: item.x, y: item.y, ...o })), says });
  };

  follow(e, {
    begin: 'now',
    scrolls: root,
    covered: COVERED,
    onBegin: (at) => {
      grip = onGrid(root, at);
      actions().selectTile(id);
      lifted = liftPanes(el ? [el] : [], 'sized');
    },
    onMove: (at, free) => {
      const now = onGrid(root, at);
      const width = Math.max(LEAST_PX.width, from.width + (edge === 's' ? 0 : now.x - grip.x));
      const height = Math.max(LEAST_PX.height, from.height + (edge === 'e' ? 0 : now.y - grip.y));
      lifted?.sizeTo(width, height);
      root.style.setProperty('--sized-right', `${from.left + width}px`);
      root.style.setProperty('--sized-bottom', `${from.top + height}px`);
      if (free) {
        const want = { w: (width + 8) / stepX(metrics), h: (height + 8) / STEP_Y };
        const { span: got, held } = freeSpan(item, items, want, COLS);
        span = got;
        if (held === 'small') tell('Too small for this pane');
        else if (held === 'room') tell('No room');
        else tell(`${spanName(got)}, ${pxText(px(got))}`);
        return;
      }
      span = nearestSpan(spans, { width, height }, px);
      // What it would be if nothing stood in the way.
      const wish = nearestSpan(offered, { width, height }, px);
      const blocked = !spans.some((s) => s.w === wish.w && s.h === wish.h);
      tell(blocked ? `No room for ${spanName(wish)}` : `${spanName(span)}, ${pxText(px(span))}`);
    },
    onDrop: () => {
      const change: LayoutChange = { id, x: item.x, y: item.y, ...span };
      if (span.w === item.w && span.h === item.h) lifted?.home();
      else lifted?.drop(() => actions().commitLayout([change]));
      setBusy(null);
    },
    onCancel: () => {
      lifted?.home();
      setBusy(null);
    },
  });
}

// ---- a box around several panes ----

export function startMark(e: PointerEvent): void {
  const canvas = open;
  // A finger on the empty canvas scrolls.
  if (!canvas || e.pointerType === 'touch') return;
  const { root, metrics } = canvas;
  const items = openItems();
  const add = e.shiftKey || e.ctrlKey || e.metaKey ? getDashboardStore().getState().selectedIds : [];
  let from: Point = { x: 0, y: 0 };
  follow(e, {
    begin: 'press',
    scrolls: root,
    covered: COVERED,
    onBegin: (at) => {
      from = onGrid(root, at);
    },
    onMove: (at) => {
      const now = onGrid(root, at);
      // It can begin in the margin of the page, and be all in there.
      const within = (x: number) => Math.min(metrics.width, Math.max(0, x));
      const box = {
        left: within(Math.min(from.x, now.x)),
        top: Math.max(0, Math.min(from.y, now.y)),
        width: 0,
        height: 0,
      };
      box.width = within(Math.max(from.x, now.x)) - box.left;
      box.height = Math.max(0, from.y, now.y) - box.top;
      setBusy({ kind: 'mark', box });
      const cells = {
        x: box.left / stepX(metrics),
        y: box.top / STEP_Y,
        w: box.width / stepX(metrics),
        h: box.height / STEP_Y,
      };
      const hit = items.filter((it) => collides(it, cells) && !isSectionHeader(it, COLS));
      const ids = [...new Set([...add, ...hit.map((it) => it.id)])];
      if (ids.join() !== getDashboardStore().getState().selectedIds.join()) actions().selectTiles(ids);
    },
    onDrop: () => setBusy(null),
    onCancel: () => {
      actions().selectTiles(add);
      setBusy(null);
    },
  });
}

// ---- something from outside ----

export interface Bringing {
  what: Brought;
  // An area lands between two sections and nowhere else.
  asSection?: boolean;
  // Sizes to try where there is no room for it.
  smaller?: readonly Span[];
  uses?: (item: LayoutItem) => boolean;
  // The id the landing gives the new pane.
  id: string;
}

// Where it would land with the pointer there. Null: not on the canvas.
export function landBrought({ what, asSection, smaller, uses, id }: Bringing, at: Point): Landing | null {
  const canvas = open;
  if (!canvas) return null;
  const { root, metrics } = canvas;
  const page = root.closest('.shell__main') ?? root;
  const sides = page.getBoundingClientRect();
  if (at.x < sides.left || at.x > sides.right || at.y < COVERED.top) return null;
  const now = onGrid(root, at);
  const items = openItems();
  const pointer = cellAt(now, metrics);
  if (asSection) return landSection(items, pointer.y, COLS);
  const asking = ({ w, h }: Span) => {
    const box = boxOf({ x: 0, y: 0, w, h }, metrics);
    return {
      items,
      held: { rects: [{ id, x: 0, y: 0, w, h }], lead: id },
      // Held in its middle, but never by more than a hand's width from its top: the pointer
      // is what is aimed with, not the middle of something big.
      at: cellAt({ x: now.x - box.width / 2, y: now.y - Math.min(box.height / 2, 60) }, metrics),
      pointer,
      cols: COLS,
      stepX: stepX(metrics),
      uses: uses && ((one: string) => uses(items.find((it) => it.id === one)!)),
    };
  };
  const landing = landAt(asking(what));
  if (landing) return landing;
  // Somebody points at a gap, and it is too small for the size this would like to have. In
  // a smaller one it is good at as well there may be room.
  for (const span of smaller ?? []) {
    const small = landAt(asking(span));
    if (small?.kind === 'free') return small;
  }
  return nearestRow(asking(what));
}
