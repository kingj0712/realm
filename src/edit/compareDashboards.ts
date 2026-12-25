// What is different between two versions of the dashboard, in a few short lines.
// For the question which of the two to keep (ConflictDialog): "2 tabs, 92 panes"
// on both sides is no help to anyone, and most edits leave the counts alone.

import type { DashboardState, Tab } from '../state';
import { sameJson } from '../state/sync/content';
import type { LayoutItem } from './types';

// 'since': `from` is what both versions started out as, so a difference is
// something that was done. 'against': nobody knows that any more, and `from` is
// the other version.
export type Comparison = 'since' | 'against';

const WORDS = {
  since: { added: 'added', removed: 'removed', moved: 'moved', changed: 'changed' },
  against: { added: 'only here', removed: 'missing', moved: 'in another place', changed: 'different' },
};

const samePlace = (a: LayoutItem, b: LayoutItem): boolean =>
  a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;

function paneCounts(from: Tab, to: Tab) {
  const old = new Map(from.items.map((item) => [item.id, item]));
  const counts = { added: 0, removed: 0, moved: 0, changed: 0 };
  for (const item of to.items) {
    const before = old.get(item.id);
    old.delete(item.id);
    if (!before) counts.added += 1;
    // One word for each pane. What it shows says more than where it is.
    else if (before.type !== item.type || !sameJson(before.props, item.props)) counts.changed += 1;
    else if (!samePlace(before, item)) counts.moved += 1;
  }
  counts.removed = old.size;
  return counts;
}

export function differences(from: DashboardState, to: DashboardState, how: Comparison): string[] {
  const lines: string[] = [];
  const oldTabs = new Map(from.tabs.map((tab) => [tab.id, tab]));
  const words = WORDS[how];
  const inside: string[] = [];
  for (const tab of to.tabs) {
    const before = oldTabs.get(tab.id);
    oldTabs.delete(tab.id);
    if (!before) {
      lines.push(`Tab "${tab.name}" ${words.added}`);
      continue;
    }
    if (before.name !== tab.name) lines.push(`Tab "${tab.name}" instead of "${before.name}"`);
    const counts = paneCounts(before, tab);
    const parts = (Object.keys(counts) as Array<keyof typeof counts>)
      .filter((key) => counts[key] > 0)
      .map((key) => ({ n: counts[key], word: words[key] }))
      // "3 panes moved, 1 added": the first one says what is being counted.
      .map(({ n, word }, i) => (i === 0 ? `${n} pane${n === 1 ? '' : 's'} ${word}` : `${n} ${word}`));
    if (parts.length > 0) inside.push(`${tab.name}: ${parts.join(', ')}`);
    if (!sameJson(before.alarmEntities ?? [], tab.alarmEntities ?? [])) {
      inside.push(`${tab.name}: other alarms`);
    }
  }
  for (const tab of oldTabs.values()) lines.push(`Tab "${tab.name}" ${words.removed}`);
  // Only when nothing else explains it: an added tab moves the others along.
  const order = (doc: DashboardState) => doc.tabs.map((tab) => tab.id).join();
  if (lines.length === 0 && order(from) !== order(to)) lines.push('Tabs in another order');
  return [...lines, ...inside];
}

// As many lines as fit on the button that picks this version.
export function shortList(lines: string[], limit = 4): string[] {
  if (lines.length <= limit) return lines;
  return [...lines.slice(0, limit - 1), `and ${lines.length - limit + 1} more differences`];
}
