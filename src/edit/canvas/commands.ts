// What can be done to the panes of the open tab, for the keyboard, the action bar and the
// panel alike. Plain functions: each one is one undo step, says what it did, and leaves
// selected what it worked on.
//
// "The selection" is what is selected, and a header that is selected alone stands for its
// whole section (editor.md section 5).

import { pushToast, type ToastRequest } from '../../components/toasts';
import { uid } from '../../hass/uid';
import { CANONICAL_COLS, repairLayout, type GridItem } from '../../layout/grid';
import { orderOn, withOrder, type NarrowBreakpoint } from '../../layout/phoneOrder';
import { activeTabOf, getDashboardStore, type NewTileSpec } from '../../state';
import { SIZE, type LayoutItem, type SizeClass } from '../types';
import { canvasStore, say, setCanvas } from './canvasStore';
import { changeBetween, done, rememberHand } from './changes';
import { clipboard } from './clipboard';
import { insertHeld, swapRects, type Landing } from './landing';
import { after, atEnd, neighborOf, resizeAlone, settle, stepPanes, toSection, type Direction } from './moves';
import { isSectionHeader, sectionOf, sectionsOf, type Piece } from '../../layout/sections';
import { closeRows, moveSection, openRows, stepSection, withSection } from './sections';
import { reachableSpans, spanName } from './sizes';
import { countOf, tileDisplayName } from './words';

const UNDO_TOAST_MS = 6000;
const COLS = CANONICAL_COLS;

const store = () => getDashboardStore().getState();
const openItems = (): LayoutItem[] => activeTabOf(store().history.present).items;
const itemOf = (id: string) => openItems().find((it) => it.id === id);

export const nameOfPane = (id: string): string => {
  const item = itemOf(id);
  return item ? tileDisplayName(item) : 'pane';
};

// The section header that is selected alone, if that is what is selected.
export function selectedHeader(): LayoutItem | null {
  const { selectedTileId } = store();
  const item = selectedTileId ? itemOf(selectedTileId) : undefined;
  return item && isSectionHeader(item, COLS) ? item : null;
}
const selection = (): LayoutItem[] => withSection(openItems(), store().selectedIds, COLS);

const nameOf = (panes: readonly LayoutItem[]): string =>
  panes.length === 1 ? tileDisplayName(panes[0]) : countOf(panes.length);

const freshCopy = (items: readonly LayoutItem[]): LayoutItem[] =>
  items.map(({ layouts: _layouts, ...it }) => ({ ...it, id: uid(), props: structuredClone(it.props) }));

// ---- there and back ----

// Takes the message down that offers to undo something.
let takeDown: (() => void) | null = null;

// A toast that takes it back. Only as long as nothing else has changed: after that it
// would undo whatever was done next, and a button that does nothing is no better. So it
// goes with the next change.
export function withUndo(toast: Omit<ToastRequest, 'action'>): void {
  const made = store().history.present;
  // Looking at another tab is no change.
  const isLast = () => store().history.present.tabs === made.tabs;
  takeDown?.();
  const close = pushToast({
    ...toast,
    action: { label: 'Undo', run: () => isLast() && undoLast() },
  });
  const unhear = getDashboardStore().subscribe(() => {
    if (!isLast()) down();
  });
  const down = () => {
    unhear();
    close();
    if (takeDown === down) takeDown = null;
  };
  takeDown = down;
}
export const offerUndo = (title: string, detail?: string): void =>
  withUndo({ kind: 'info', title, detail, durationMs: UNDO_TOAST_MS });

export const undoLast = (): void => step('undo');
export const redoLast = (): void => step('redo');

// Undo, and go where it happened. What comes back above the part of the page somebody looks
// at has not come back for them, and they press again.
//
// Notes to self: every document in the history says which tab was open when it was left, and
// that is not the one it was changed on. Somebody deletes a pane on Home, looks at the
// garage and deletes one there: two times Undo was right, and then Redo took the pane from
// Home while the garage was on the screen.
function step(way: 'undo' | 'redo'): void {
  const { history, actions, isEditing } = store();
  const from = focused();
  const other = way === 'undo' ? history.past.at(-1) : history.future[0];
  if (!other) return;
  const change =
    way === 'undo' ? changeBetween(other, history.present) : changeBetween(history.present, other);
  // Its button is about something that is over.
  takeDown?.();
  takeDown = null;
  actions[way]();
  if (!change) return;
  const { verb, what, panes, tabs } = change;
  const open = history.present.activeTabId;
  const left = store().history.present.tabs.map((tab) => tab.id);
  const where = [open, ...tabs].find((id) => tabs.includes(id) && left.includes(id));
  if (where) actions.switchTab(where);
  // The message goes with its button. When there is no pane to go on from, a tab that came
  // back or a whole dashboard, that is the name of the tab.
  if (from?.closest('.toast') && (!isEditing || panes.length === 0)) {
    const page = from.getRootNode() as ShadowRoot;
    requestAnimationFrame(() =>
      page
        .querySelector<HTMLElement>('.tab-bar__tab--active .tab-bar__label')
        ?.focus({ preventScroll: true }),
    );
  }
  // From a message after Done. Nothing is selected then, or edit mode would start with a
  // pane in the hand that nobody has pressed, and the next Delete would be about it.
  if (!isEditing) return;
  const isBack = way === 'undo' && verb === 'delete';
  say(
    isBack
      ? `${what} ${panes.length > 1 ? 'are' : 'is'} back`
      : `${way === 'undo' ? 'Undone' : 'Redone'}: ${done(change)}`,
  );
  const [first] = panes;
  if (!first) return;
  const items = openItems();
  const here = panes.filter((pane) => items.some((it) => it.id === pane.id));
  const stay = isInTools();
  if (here.length > 0) {
    // A title stands for all of its section.
    actions.selectTiles(isSectionHeader(first, COLS) ? [first.id] : here.map((it) => it.id));
    goTo(here[0].id, stay);
  } else goTo(nextTo(items, first), stay);
}

function focused(): Element | null {
  let el = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  return el;
}
// The keyboard is on a button of the dock or in the panel, where the next step is.
const isInTools = (): boolean => focused()?.closest('.edit-dock, .panel-place') != null;

// Where to go on when a pane is gone: what stands beside it, or in a list the one after it.
function nextTo(
  items: readonly LayoutItem[],
  gone: LayoutItem,
  before: readonly LayoutItem[] = [...items, gone],
): string | null {
  const { list } = canvasStore.getState();
  if (!list) return neighborOf(items, gone);
  const order = orderOn(before, list);
  const at = order.findIndex((it) => it.id === gone.id);
  const isLeft = (it: LayoutItem) => items.some((one) => one.id === it.id);
  return (order.slice(at + 1).find(isLeft) ?? order.slice(0, at).filter(isLeft).at(-1))?.id ?? null;
}

// A key that can do nothing here says so where somebody looks, or it seems to be broken.
const REFUSED_MS = 1200;
let quiet: number | undefined;
function refuse(id: string, text: string): void {
  say(text);
  setCanvas({ refused: { id, text } });
  window.clearTimeout(quiet);
  quiet = window.setTimeout(() => setCanvas({ refused: null }), REFUSED_MS);
}

// ---- moving ----

// Move them, and remember which ones it was.
export function byHand(ids: readonly string[], move: () => void): void {
  const before = store().history.present.tabs;
  move();
  const { present } = store().history;
  if (present.tabs !== before) rememberHand(present, ids);
}
const idsOf = (panes: readonly LayoutItem[]) => panes.map((it) => it.id);

export function moveSelected(direction: Direction): void {
  const { actions, selectedIds } = store();
  const header = selectedHeader();
  if (header) {
    if (direction === 'left' || direction === 'right') return;
    const before = stepSection(openItems(), header.id, direction === 'up' ? -1 : 1, COLS);
    if (before === undefined) {
      refuse(header.id, direction === 'up' ? 'Already the first section' : 'Already the last section');
      return;
    }
    byHand(idsOf(selection()), () =>
      actions.changeItems((items) => moveSection(items, header.id, before, COLS), `nudge:${header.id}`),
    );
    goTo(header.id);
    say(`${tileDisplayName(header)} moved ${direction}`);
    return;
  }
  const step = stepPanes(openItems(), selectedIds, direction);
  if (step.kind === 'blocked') {
    if (selectedIds.length > 0) refuse(selectedIds.at(-1)!, 'No room');
    return;
  }
  byHand(selectedIds, () =>
    actions.changeItems((items) => {
      const byId = new Map(step.rects.map((r) => [r.id, r]));
      return items.map((it) => ({ ...it, ...byId.get(it.id) }));
    }, `nudge:${selectedIds.join()}`),
  );
  goTo(selectedIds.at(-1)!);
  const partner = step.kind === 'swapped' ? itemOf(step.with) : undefined;
  say(partner ? `Traded places with ${tileDisplayName(partner)}` : `Moved ${direction}`);
}

export function swapPanes(one: string, other: string): void {
  setCanvas({ swapping: null });
  const [a, b] = [itemOf(one), itemOf(other)];
  const rects = a && b && swapRects(a, b);
  if (!rects) return;
  const { actions } = store();
  byHand([one], () => actions.commitLayout(rects));
  actions.selectTile(one);
  goTo(one);
  say(`${tileDisplayName(a)} and ${tileDisplayName(b)} traded places`);
}

// The other one of two that were traded by hand went where nobody sees it.
export function tellWhere(id: string): void {
  const header = sectionOf(sectionsOf(openItems(), COLS), id)?.header;
  offerUndo(`${nameOfPane(id)} is now ${header ? `under ${tileDisplayName(header)}` : 'at the top'}`);
}

export function moveSelectedToSection(headerId: string): void {
  const { actions, selectedIds } = store();
  const header = itemOf(headerId);
  if (!header) return;
  const panes = selection();
  byHand(selectedIds, () => actions.changeItems((items) => toSection(items, selectedIds, headerId)));
  say(`${nameOf(panes)} moved to ${tileDisplayName(header)}`);
}

export function moveSelectedToTab(tabId: string): void {
  const { actions, history } = store();
  const tab = history.present.tabs.find((t) => t.id === tabId);
  const panes = selection();
  if (!tab || panes.length === 0) return;
  const header = selectedHeader();
  actions.sendToTab(
    panes.map((it) => it.id),
    tabId,
    (left, there, moving) =>
      header
        ? { left: closeRows(left, panes), there: atEnd(there, moving) }
        : { left, there: settle(there, moving, 0, Infinity) },
  );
  offerUndo(`Moved ${header ? tileDisplayName(header) : nameOf(panes)} to ${tab.name}`);
}

// ---- size ----

export function resizeSelected(size: SizeClass): void {
  const { actions, selectedIds, selectedTileId } = store();
  if (selectedIds.length === 0) return;
  // They keep their places, and neighbors in the way go to the next one that is free.
  actions.changeItems(
    (items) =>
      (selectedTileId && resizeAlone(items, selectedTileId, SIZE[size])) ||
      repairLayout(
        items.map((it) => (selectedIds.includes(it.id) ? { ...it, ...SIZE[size] } : it)),
        COLS,
        selectedIds,
      ).items,
    `size:${selectedIds.join()}`,
  );
  goTo(selectedIds[0], true);
  say(spanName(SIZE[size]));
}

// Shift and an arrow: the next size in that direction that fits. With Alt one cell.
export function stepSize(direction: Direction, free: boolean): void {
  const { actions, selectedIds, selectedTileId } = store();
  const item = selectedTileId ? itemOf(selectedTileId) : undefined;
  if (!item) {
    if (selectedIds.length > 1) refuse(selectedIds.at(-1)!, 'One pane at a time');
    return;
  }
  if (isSectionHeader(item, COLS)) return refuse(item.id, 'A section has no size');
  const wide = direction === 'left' || direction === 'right';
  const more = direction === 'right' || direction === 'down';
  if (free) {
    const by = more ? 1 : -1;
    if (!actions.resizeTileBy(item.id, wide ? by : 0, wide ? 0 : by)) return refuse(item.id, 'No room');
    const { w, h } = itemOf(item.id)!;
    say(`${spanName({ w, h })}, ${w} by ${h}`);
    return;
  }
  const side = wide ? 'w' : 'h';
  const next = reachableSpans(item, openItems(), wide ? 'e' : 's', COLS)
    .filter((span) => (more ? span[side] > item[side] : span[side] < item[side]))
    .sort((a, b) => (more ? a[side] - b[side] : b[side] - a[side]))[0];
  if (!next) {
    refuse(item.id, more ? 'No room' : 'It does not get smaller');
    return;
  }
  actions.commitLayout([{ id: item.id, x: item.x, y: item.y, ...next }]);
  say(spanName(next));
}

// ---- copies ----

export function duplicateSelected(): void {
  const { actions } = store();
  const header = selectedHeader();
  const panes = freshCopy(selection());
  if (panes.length === 0) return;
  actions.changeItems((items) => {
    if (!header) return after(items, panes, store().selectedIds.at(-1) ?? null);
    const section = sectionOf(sectionsOf(items, COLS), header.id)!;
    const rows = section.bottom - section.top;
    return [...openRows(items, section.bottom, rows), ...panes.map((it) => ({ ...it, y: it.y + rows }))];
  });
  show(header ? panes.slice(0, 1) : panes);
  say(`Copy of ${nameOf(panes)} added`);
}

export function copySelected(): LayoutItem[] {
  const panes = selection();
  if (panes.length > 0) {
    clipboard.set(panes);
    say(`${nameOf(panes)} copied`);
  }
  return panes;
}

export function pastePanes(from: readonly LayoutItem[] | null = clipboard.get()): void {
  if (!from || from.length === 0) return;
  const { actions, selectedIds } = store();
  // It can come from anywhere, so it has to be a layout before it is put into one.
  const panes = repairLayout(freshCopy(from)).items;
  const isSection = panes.length > 1 && isSectionHeader(panes[0], COLS);
  actions.changeItems((items) => {
    if (!isSection) return after(items, panes, selectedIds.at(-1) ?? null);
    const own = sectionOf(sectionsOf(items, COLS), selectedIds.at(-1) ?? '');
    return own ? settle(items, panes, own.bottom, own.bottom) : atEnd(items, panes);
  });
  show(isSection ? panes.slice(0, 1) : panes);
  say(`${nameOf(panes)} pasted`);
}

// ---- deleting ----

// Delete, with Undo in a toast instead of a question. `headerOnly`: the panes of the
// section stay and join the one above.
export function removeTiles(ids: readonly string[], { headerOnly = false } = {}): void {
  const { actions } = store();
  const items = openItems();
  const gone = headerOnly ? items.filter((it) => ids.includes(it.id)) : withSection(items, ids, COLS);
  if (gone.length === 0) return;
  const goneIds = new Set(gone.map((it) => it.id));
  // A band that was taken out leaves no hole across the page.
  actions.changeItems((list) =>
    closeRows(
      list.filter((it) => !goneIds.has(it.id)),
      gone,
    ),
  );
  const [first] = gone;
  const section = gone.length > 1 && isSectionHeader(first, COLS) && ids.length === 1;
  offerUndo(
    section
      ? `Deleted ${tileDisplayName(first)} and its ${countOf(gone.length - 1)}`
      : `Deleted ${nameOf(gone)}`,
  );
  // The keyboard goes on from the pane that stands next to where it was.
  goTo(nextTo(openItems(), first, items));
}
export const removeSelected = (): void => removeTiles(store().selectedIds);

// ---- something new ----

// Bring a pane into view, with the keyboard on it unless that has to stay.
const goTo = (id: string | null, stay = false): void =>
  setCanvas({ goTo: id === null ? null : { id, stay } });

// Select what was just made. `stay`: somebody adds one after the other from a list, with
// the keyboard, and goes on there.
function show(items: readonly GridItem[], stay = false): void {
  store().actions.selectTiles(items.map((it) => it.id));
  goTo(items[0]?.id ?? null, stay);
}

// A new title says "Section", and what it should say is the next thing somebody does. So
// its settings open, with the keyboard in the field. Of nothing else: whoever fills a page
// adds one thing after the other.
const askName = (pane: Piece): void => {
  if (isSectionHeader(pane, COLS)) setCanvas({ panel: true, enter: {} });
};

const asItem = (spec: NewTileSpec, id: string): LayoutItem => ({
  id,
  type: spec.type,
  x: 0,
  y: 0,
  w: Math.min(spec.w, COLS),
  h: spec.h,
  props: spec.props,
});

// A new pane where something was dropped, as one undo step. Gives back its id, or null
// when that was no place for one.
export function placePane(spec: NewTileSpec, landing: Landing): string | null {
  const [rect] = 'rects' in landing ? landing.rects : [];
  if (!rect || (landing.kind !== 'free' && landing.kind !== 'row')) return null;
  const pane = asItem(spec, rect.id);
  store().actions.changeItems((items) => insertHeld(items, [pane], landing));
  // Of a title the keyboard goes on to its name, and not to where it stands.
  show([pane], isSectionHeader(pane, COLS));
  askName(pane);
  say(`${tileDisplayName(pane)} added`);
  return pane.id;
}

// The same without a pointer: the next free place after the selected pane.
export function placeNext(spec: NewTileSpec, stay = false): string {
  const id = store().actions.addTile(spec);
  goTo(id, stay);
  askName({ ...spec, x: 0, y: 0, id });
  say(`${nameOf(openItems().filter((it) => it.id === id))} added`);
  return id;
}

// Where a section goes without a pointer: after the one the selected pane is in, or at the
// end. For placeSection.
export function edgeAfterSelected(): string | null {
  const sections = sectionsOf(openItems(), COLS);
  const own = sectionOf(sections, store().selectedIds.at(-1) ?? '');
  return (own && sections[sections.indexOf(own) + 1]?.header?.id) ?? null;
}

// A whole section, header first, in front of the one with this header or at the end.
// Its rows count from 0.
export function placeSection(panes: readonly LayoutItem[], before: string | null, stay = false): void {
  if (panes.length === 0) return;
  store().actions.changeItems((items) => {
    const at = before === null ? undefined : items.find((it) => it.id === before);
    return at ? settle(items, panes, at.y, at.y) : atEnd(items, panes);
  });
  show(panes.slice(0, 1), stay);
  say(`${tileDisplayName(panes[0])} added, with ${countOf(panes.length - 1)}`);
}

// ---- the order on a phone ----

// One place up or down in the list. A header takes its section along.
export function moveInOrder(id: string, by: -1 | 1, bp: NarrowBreakpoint): void {
  const order = orderOn(openItems(), bp);
  const next = steppedOrder(order, id, by);
  if (!next) return;
  byHand(heldInOrder(order, id), () =>
    store().actions.changeItems((items) => withOrder(items, bp, next), `order:${bp}:${id}`),
  );
  const item = order.find((it) => it.id === id)!;
  say(`${tileDisplayName(item)}, place ${next.indexOf(id) + 1} of ${next.length}`);
}

// Before the row with this index, or at the end: a drag, the menu, a new pane.
export function moveInOrderTo(id: string, at: number, bp: NarrowBreakpoint): void {
  const order = orderOn(openItems(), bp);
  const next = droppedOrder(order, id, at);
  if (!next) return;
  byHand(heldInOrder(order, id), () => store().actions.changeItems((items) => withOrder(items, bp, next)));
  const item = order.find((it) => it.id === id)!;
  say(`${tileDisplayName(item)}, place ${next.indexOf(id) + 1} of ${next.length}`);
}

// A header goes with everything up to the next one.
function heldInOrder(order: readonly LayoutItem[], id: string): string[] {
  const from = order.findIndex((it) => it.id === id);
  if (from < 0 || !isSectionHeader(order[from], COLS)) return [id];
  const next = order.findIndex((it, i) => i > from && isSectionHeader(it, COLS));
  return idsOf(order.slice(from, next < 0 ? order.length : next));
}

// Null when that is where it stands. Pure.
export function droppedOrder(order: readonly LayoutItem[], id: string, at: number): string[] | null {
  const ids = idsOf(order);
  const from = ids.indexOf(id);
  if (from < 0) return null;
  const held = heldInOrder(order, id);
  if (at >= from && at <= from + held.length) return null;
  const rest = (part: string[]) => part.filter((one) => !held.includes(one));
  return [...rest(ids.slice(0, at)), ...held, ...rest(ids.slice(at))];
}

// The ids after that step. Null: there is no step that way. Pure.
export function steppedOrder(order: readonly LayoutItem[], id: string, by: -1 | 1): string[] | null {
  const ids = order.map((it) => it.id);
  const at = ids.indexOf(id);
  if (at < 0) return null;
  const isHeader = (it: LayoutItem) => isSectionHeader(it, COLS);
  if (!isHeader(order[at])) {
    const to = at + by;
    if (to < 0 || to >= ids.length) return null;
    [ids[at], ids[to]] = [ids[to], ids[at]];
    return ids;
  }
  const heads = order.flatMap((it, i) => (isHeader(it) ? [i] : []));
  const n = heads.indexOf(at);
  const other = heads[n + by];
  if (other === undefined) return null;
  const [first, second] = by === 1 ? [at, other] : [other, at];
  const end = heads[heads.indexOf(second) + 1] ?? ids.length;
  return [...ids.slice(0, first), ...ids.slice(second, end), ...ids.slice(first, second), ...ids.slice(end)];
}
