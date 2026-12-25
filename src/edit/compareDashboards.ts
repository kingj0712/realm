// What is different between two versions of the dashboard, in a few short lines.
// For the question which of the two to keep (ConflictDialog): "2 tabs, 92 panes"
// on both sides is no help to anyone, and most edits leave the counts alone.

import { isSectionHeader } from '../layout/sections';
import type { DashboardState, Tab } from '../state';
import { sameJson } from '../state/sync/content';
import { heldOf, movedInOrder, nameOf } from './canvas/changes';
import { countOf } from './canvas/words';
import type { LayoutItem } from './types';

// 'since': `from` is what both versions started out as, so a difference is
// something that was done. 'against': nobody knows that any more, and `from` is
// the other version.
export type Comparison = 'since' | 'against';

const WORDS = {
  since: { added: 'added', removed: 'removed', moved: 'moved', changed: 'changed' },
  against: { added: 'only here', removed: 'missing', moved: 'in another place', changed: 'different' },
};
type Kind = keyof (typeof WORDS)['since'];
const KINDS: readonly Kind[] = ['added', 'removed', 'moved', 'changed'];

const samePlace = (a: LayoutItem, b: LayoutItem): boolean => a.x === b.x && a.y === b.y;
const sameSize = (a: LayoutItem, b: LayoutItem): boolean => a.w === b.w && a.h === b.h;

// The panes of a tab, by what became of them. One word for each: what a pane shows says
// more than where it is.
function sorted(from: Tab, to: Tab): Record<Kind, LayoutItem[]> {
  const old = new Map(from.items.map((item) => [item.id, item]));
  const now = new Set(to.items.map((item) => item.id));
  const isSame = (item: LayoutItem) => {
    const before = old.get(item.id)!;
    return before.type === item.type && sameJson(before.props, item.props);
  };
  const stayed = to.items.filter((item) => old.has(item.id));
  const same = stayed.filter(isSame);
  const added = to.items.filter((item) => !old.has(item.id));
  const removed = from.items.filter((item) => !now.has(item.id));
  // What was in somebody's hand, and not the page below it that made room or closed up.
  const sized = same.filter((item) => !sameSize(old.get(item.id)!, item));
  const elsewhere = same.filter((item) => !sized.includes(item) && !samePlace(old.get(item.id)!, item));
  const hasReason = added.length + removed.length + sized.length > 0;
  const held = heldOf(from.items, to.items, elsewhere, hasReason);
  return {
    added,
    removed,
    moved: [...sized, ...held.filter((item) => elsewhere.includes(item))],
    changed: stayed.filter((item) => !isSame(item)),
  };
}

// "3 panes moved, 1 added": the first one says what is being counted. The title of a
// section is not a pane to anybody, so it counts only where there is nothing else.
function counted(kinds: Record<Kind, readonly LayoutItem[]>, words: Record<Kind, string>): string {
  const isTitle = (item: LayoutItem) => isSectionHeader(item);
  const titles = KINDS.every((kind) => kinds[kind].every(isTitle));
  return KINDS.map((kind) => ({
    n: titles ? kinds[kind].length : kinds[kind].filter((item) => !isTitle(item)).length,
    word: words[kind],
  }))
    .filter(({ n }) => n > 0)
    .map(({ n, word }, i) =>
      i > 0 ? `${n} ${word}` : `${titles ? (n === 1 ? '1 title' : `${n} titles`) : countOf(n)} ${word}`,
    )
    .join(', ');
}

// Every tab of the one with the same tab of the other. The empty Home of a new Realm has an
// id of its own in every browser, so an empty tab is also the other one of that name.
function pairs(from: DashboardState, to: DashboardState): Map<Tab, Tab> {
  const known = new Map(from.tabs.map((tab) => [tab.id, tab]));
  const now = new Set(to.tabs.map((tab) => tab.id));
  const left = from.tabs.filter((tab) => !now.has(tab.id));
  const isBlank = (tab: Tab) => tab.items.length === 0;
  const found = new Map<Tab, Tab>();
  for (const tab of to.tabs) {
    const same =
      known.get(tab.id) ?? left.find((old) => old.name === tab.name && (isBlank(old) || isBlank(tab)));
    if (!same) continue;
    found.set(tab, same);
    if (left.includes(same)) left.splice(left.indexOf(same), 1);
  }
  return found;
}

export function differences(from: DashboardState, to: DashboardState, how: Comparison): string[] {
  const words = WORDS[how];
  const tabs: string[] = [];
  const inside: string[] = [];
  const beforeOf = pairs(from, to);
  const kindsOf = new Map([...beforeOf].map(([tab, before]) => [tab, sorted(before, tab)]));

  // Gone from one tab and new on another: it went there. As a pane that is gone here and one
  // that is new there it reads like a loss.
  const went: string[] = [];
  for (const [there, { added }] of kindsOf) {
    for (const [here, { removed }] of kindsOf) {
      const panes = here === there ? [] : added.filter((item) => removed.some(({ id }) => id === item.id));
      if (panes.length === 0) continue;
      const isGone = (item: LayoutItem) => panes.some(({ id }) => id === item.id);
      const what = nameOf(panes);
      went.push(
        how === 'since'
          ? `${what} moved to ${there.name}`
          : `${what} on ${there.name} instead of ${here.name}`,
      );
      kindsOf.get(there)!.added = kindsOf.get(there)!.added.filter((item) => !isGone(item));
      kindsOf.get(here)!.removed = kindsOf.get(here)!.removed.filter((item) => !isGone(item));
    }
  }

  for (const tab of to.tabs) {
    const before = beforeOf.get(tab);
    if (!before) {
      tabs.push(`Tab "${tab.name}" ${words.added}`);
      continue;
    }
    if (before.name !== tab.name) tabs.push(`Tab "${tab.name}" instead of "${before.name}"`);
    const panes = counted(kindsOf.get(tab)!, words);
    if (panes) inside.push(`${tab.name}: ${panes}`);
    if (hasOtherOrder(before, tab)) inside.push(`${tab.name}: other order on a phone`);
    if (!sameJson(before.alarmEntities ?? [], tab.alarmEntities ?? [])) {
      inside.push(`${tab.name}: other alarms`);
    }
  }
  const met = new Set(beforeOf.values());
  for (const tab of from.tabs) if (!met.has(tab)) tabs.push(`Tab "${tab.name}" ${words.removed}`);
  // Only when nothing else explains it: an added tab moves the others along.
  const order = (doc: DashboardState) => doc.tabs.map((tab) => (beforeOf.get(tab) ?? tab).id).join();
  if (tabs.length === 0 && order(from) !== order(to)) tabs.push('Tabs in another order');
  const lines = [...tabs, ...went, ...inside];
  // A choice without a line reads as if nothing had been done there, and gets given away.
  const said = (doc: DashboardState) =>
    doc.tabs.map((tab) => ({ ...tab, alarmEntities: tab.alarmEntities ?? [] }));
  return lines.length > 0 || sameJson(said(from), said(to)) ? lines : ['Other changes'];
}

// Among the panes both have: a new one has a place of its own on a phone as well.
function hasOtherOrder(from: Tab, to: Tab): boolean {
  const both = (one: Tab, other: Tab) =>
    one.items.filter((item) => other.items.some(({ id }) => id === item.id));
  return movedInOrder(both(from, to), both(to, from)).length > 0;
}

const amountOf = ({ tabs }: DashboardState): string => {
  const panes = tabs.flatMap((tab) => tab.items).filter((item) => !isSectionHeader(item));
  return `${tabs.length} tab${tabs.length === 1 ? '' : 's'} with ${countOf(panes.length)} in all`;
};

// The lines on the two buttons of the question. Two people who set up the same house get
// the same words, and then the amount is what tells the one from the other.
export function bothSides(
  base: DashboardState | null,
  mine: DashboardState,
  theirs: DashboardState,
): { mine: string[]; theirs: string[] } {
  const said = {
    mine: shortList(base ? differences(base, mine, 'since') : differences(theirs, mine, 'against')),
    theirs: shortList(base ? differences(base, theirs, 'since') : differences(mine, theirs, 'against')),
  };
  // Changed and taken back again, or taken out what this device had saved.
  if (said.theirs.length === 0) said.theirs = ['As it was before your changes'];
  if (!sameJson(said.mine, said.theirs) || amountOf(mine) === amountOf(theirs)) return said;
  return { mine: [...said.mine, amountOf(mine)], theirs: [...said.theirs, amountOf(theirs)] };
}

// As many lines as fit on the button that picks this version.
export function shortList(lines: string[], limit = 4): string[] {
  if (lines.length <= limit) return lines;
  return [...lines.slice(0, limit - 1), `and ${lines.length - limit + 1} more differences`];
}
