// Panes on the clipboard. Pure, except for the one copy that is kept here for a touch
// screen, where nothing is pasted with keys.
//
// Notes to self: they go out as text, so they can also be pasted into Realm in another
// window. What comes in is somebody's text until every pane in it has been looked at.

import { isLayoutItem } from '../../state/model';
import type { LayoutItem } from '../types';

const MARK = 'realm-panes';

export function toText(items: readonly LayoutItem[]): string {
  // Without the places on a phone: they belong to the panes that stay.
  return JSON.stringify({ [MARK]: 1, items: items.map(({ layouts: _layouts, ...item }) => item) });
}

export function fromText(text: string): LayoutItem[] | null {
  if (!text.includes(MARK)) return null;
  try {
    const read = JSON.parse(text) as Record<string, unknown> | null;
    if (!read || read[MARK] !== 1 || !Array.isArray(read.items)) return null;
    const items = read.items.filter(isLayoutItem);
    return items.length > 0 ? items : null;
  } catch {
    return null;
  }
}

let kept: LayoutItem[] | null = null;
const listeners = new Set<() => void>();
export const clipboard = {
  get: () => kept,
  set: (items: readonly LayoutItem[]) => {
    kept = [...items];
    listeners.forEach((run) => run());
  },
  subscribe: (run: () => void) => {
    listeners.add(run);
    return () => void listeners.delete(run);
  },
};
