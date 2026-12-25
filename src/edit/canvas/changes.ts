// What a step of the history did, in words, and to which panes: for the title of Undo and
// for going there after it. Read from the two documents. Pure.
//
// Notes to self: nothing is written down when something is changed. The history holds whole
// documents, also from an import or another tab, and what is different between two of them
// is all there is to say. With one exception, see rememberHand.
import { sameJson } from '../../state/sync/content';
import type { DashboardState, Tab } from '../../state';
import { isSectionHeader, readingOrder } from '../../layout/sections';
import { NARROW, hasOrder, orderOn } from '../../layout/phoneOrder';
import type { LayoutItem } from '../types';
import { countOf, tileDisplayName } from './words';

type Verb = 'add' | 'delete' | 'move' | 'resize' | 'change' | 'rename' | 'replace';
const DONE: Record<Verb, string> = {
  add: 'added',
  delete: 'deleted',
  move: 'moved',
  resize: 'resized',
  change: 'changed',
  rename: 'renamed',
  replace: 'replaced',
};

export interface Change {
  verb: Verb;
  // "Pump", "Kitchen and its 6 panes", "the tab Garage".
  what: string;
  // The panes it was about. A deleted one is in the document before.
  panes: readonly LayoutItem[];
  // The ids of the tabs it was on. None when it was about the whole dashboard.
  tabs: readonly string[];
}
type OnTab = Omit<Change, 'tabs'>;

// What was in the hand when a step was made: the ids, by the tabs that came out of it.
//
// Notes to self: a section that goes down past a smaller one and that smaller one going up
// give the same page, and Undo said and selected the wrong one of the two. Nothing in the
// two documents tells. The list of tabs is the key because it stays the same object as long
// as nothing is changed, also when somebody looks at another tab.
const hands = new WeakMap<readonly Tab[], ReadonlySet<string>>();
export const rememberHand = ({ tabs }: DashboardState, ids: readonly string[]): void =>
  void hands.set(tabs, new Set(ids));

export const doing = ({ verb, what }: OnTab): string => `${verb} ${what}`;
export const done = ({ verb, what }: OnTab): string => `${DONE[verb]} ${what}`;

export function nameOf(panes: readonly LayoutItem[]): string {
  if (panes.length === 1) return tileDisplayName(panes[0]);
  const [first, ...rest] = panes;
  return isSectionHeader(first) && !rest.some((it) => isSectionHeader(it))
    ? `${tileDisplayName(first)} and its ${countOf(rest.length)}`
    : countOf(panes.length);
}
const about = (verb: Verb, panes: readonly LayoutItem[], what = nameOf(panes)): OnTab => ({
  verb,
  what,
  panes,
});

// The ids that are not where they were between the others: what is left when the longest
// row that both lists have in common is taken out.
function outOfRow(was: readonly string[], now: readonly string[]): Set<string> {
  // How long that row is from i in the one and k in the other.
  const long = Array.from({ length: was.length + 1 }, () => new Array<number>(now.length + 1).fill(0));
  for (let i = was.length - 1; i >= 0; i--)
    for (let k = now.length - 1; k >= 0; k--)
      long[i][k] = was[i] === now[k] ? long[i + 1][k + 1] + 1 : Math.max(long[i + 1][k], long[i][k + 1]);
  const out = new Set(now);
  for (let i = 0, k = 0; i < was.length && k < now.length;) {
    if (was[i] === now[k]) {
      out.delete(now[k]);
      i++;
      k++;
    } else if (long[i + 1][k] >= long[i][k + 1]) i++;
    else k++;
  }
  return out;
}
const idsOf = (items: readonly LayoutItem[]): string[] => items.map((it) => it.id);

// When one pane goes between two others, everything below it moves as well. So it is what
// has other neighbors now that somebody had in the hand. Where all of them have the same
// ones, a pane went into a gap, and those that made room moved together. `hasReason`: panes
// came or went as well, and whatever only went up or down made room for that.
export function heldOf(
  before: readonly LayoutItem[],
  after: readonly LayoutItem[],
  moved: readonly LayoutItem[],
  hasReason = false,
): LayoutItem[] {
  const inBoth = (list: readonly LayoutItem[], other: readonly LayoutItem[]) => {
    const ids = new Set(idsOf(other));
    return idsOf(readingOrder(list)).filter((id) => ids.has(id));
  };
  const out = outOfRow(inBoth(before, after), inBoth(after, before));
  if (out.size > 0) return readingOrder(after).filter((it) => out.has(it.id));
  const old = new Map(before.map((it) => [it.id, it]));
  if (hasReason || moved.length === 0) return moved.filter((it) => it.x !== old.get(it.id)!.x);
  const groups = new Map<string, LayoutItem[]>();
  for (const it of moved) {
    const was = old.get(it.id)!;
    const way = `${it.x - was.x} ${it.y - was.y}`;
    groups.set(way, [...(groups.get(way) ?? []), it]);
  }
  return [...groups.values()].reduce((least, group) => (group.length < least.length ? group : least));
}

// The ones that stand somewhere else in the list of a phone.
export function movedInOrder(before: readonly LayoutItem[], after: readonly LayoutItem[]): LayoutItem[] {
  for (const bp of NARROW) {
    if (!hasOrder(after, bp) && !hasOrder(before, bp)) continue;
    const now = orderOn(after, bp);
    const out = outOfRow(idsOf(orderOn(before, bp)), idsOf(now));
    if (out.size > 0) return now.filter((it) => out.has(it.id));
  }
  return [];
}

function changeIn(before: Tab, after: Tab, hand?: ReadonlySet<string>): OnTab | null {
  if (before.name !== after.name) return about('rename', [], `the tab ${after.name}`);
  const old = new Map(before.items.map((it) => [it.id, it]));
  const now = new Set(after.items.map((it) => it.id));
  const added = after.items.filter((it) => !old.has(it.id));
  const gone = before.items.filter((it) => !now.has(it.id));
  if (added.length > 0 && gone.length > 0) return about('replace', added);
  if (added.length > 0) return about('add', added);
  if (gone.length > 0) return about('delete', gone);

  // The same object is the same pane, which is nearly all of them.
  const touched = after.items.filter((it) => old.get(it.id) !== it);
  const dressed = touched.filter((it) => old.get(it.id)!.type !== it.type);
  if (dressed.length > 0) return about('change', dressed, `the look of ${nameOf(dressed)}`);
  const told = touched.filter((it) => !sameJson(old.get(it.id)!.props, it.props));
  if (told.length > 0) return about('change', told);
  const sized = touched.filter((it) => old.get(it.id)!.w !== it.w || old.get(it.id)!.h !== it.h);
  if (sized.length > 0) return about('resize', sized);
  const moved = touched.filter((it) => old.get(it.id)!.x !== it.x || old.get(it.id)!.y !== it.y);
  const inHand = (panes: readonly LayoutItem[]) => panes.filter((it) => hand?.has(it.id));
  if (moved.length > 0) {
    const held = readingOrder(inHand(moved));
    return about('move', held.length > 0 ? held : heldOf(before.items, after.items, moved));
  }
  const listed = movedInOrder(before.items, after.items);
  if (listed.length > 0) {
    const held = readingOrder(inHand(after.items));
    return about('move', held.length > 0 ? held : listed);
  }
  return sameJson(before.alarmEntities ?? [], after.alarmEntities ?? [])
    ? null
    : about('change', [], `the alarms of ${after.name}`);
}

const isBlank = (tab: Tab): boolean => tab.items.length === 0;

// Null when the two say the same.
export function changeBetween(before: DashboardState, after: DashboardState): Change | null {
  const old = new Map(before.tabs.map((tab) => [tab.id, tab]));
  const now = new Set(after.tabs.map((tab) => tab.id));
  const added = after.tabs.filter((tab) => !old.has(tab.id));
  const gone = before.tabs.filter((tab) => !now.has(tab.id));
  const on = (tabs: readonly Tab[]) => tabs.map((tab) => tab.id);
  if (added.length > 0) {
    // New ones take the place of the empty one they were made on.
    if (gone.some((tab) => !isBlank(tab)) && gone.length === before.tabs.length)
      return { ...about('replace', [], 'the dashboard'), tabs: [] };
    const what = added.length === 1 ? `the tab ${added[0].name}` : `${added.length} tabs`;
    return { ...about('add', [], what), tabs: on(added) };
  }
  if (gone.length > 0) return { ...about('delete', [], `the tab ${gone[0].name}`), tabs: on(gone) };

  const hand = hands.get(after.tabs);
  const changes = after.tabs.flatMap((tab) => {
    const change = changeIn(old.get(tab.id)!, tab, hand);
    return change ? { ...change, tabs: [tab.id] } : [];
  });
  if (changes.length === 0) return null;
  const tabs = changes.flatMap((change) => change.tabs);
  // Gone from one and new on another: it went there.
  const there = changes.find((change) => change.verb === 'add');
  if (there && changes.some((change) => change.verb === 'delete')) return { ...there, verb: 'move', tabs };
  return { ...changes[0], tabs };
}
