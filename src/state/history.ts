// Undo/redo as plain data. The store keeps one History<DashboardState>; every
// edit goes through record(), and undo/redo just move documents between the
// past and future stacks. Documents are immutable, so storing references is
// cheap (no deep copies).

export interface History<T> {
  past: T[];
  present: T;
  future: T[];
  // Edits that share a key within COALESCE_MS fold into one undo step, so
  // typing a tile name is one undo, not one per keystroke.
  lastKey: string | null;
  lastAt: number;
}

export const HISTORY_LIMIT = 100;
export const COALESCE_MS = 1000;

export function createHistory<T>(present: T): History<T> {
  return { past: [], present, future: [], lastKey: null, lastAt: 0 };
}

export function record<T>(
  h: History<T>,
  next: T,
  key: string | null,
  now: number,
  same: (a: T, b: T) => boolean = Object.is,
): History<T> {
  if (next === h.present) return h;
  const coalesce = key !== null && key === h.lastKey && now - h.lastAt < COALESCE_MS;
  const before = h.past.at(-1);
  // A letter typed and deleted, a pane moved there and back: the folded step does nothing, so
  // it goes. Without a key, or the next letter would fold into the step before this one.
  if (coalesce && before !== undefined && same(next, before)) {
    return { past: h.past.slice(0, -1), present: before, future: [], lastKey: null, lastAt: 0 };
  }
  const past = coalesce ? h.past : [...h.past, h.present].slice(-HISTORY_LIMIT);
  return { past, present: next, future: [], lastKey: key, lastAt: now };
}

// Change the present without making an undo step. Used for things that are
// not edits (switching tabs) so undo doesn't bounce between tabs.
export function replacePresent<T>(h: History<T>, next: T): History<T> {
  return next === h.present ? h : { ...h, present: next };
}

export function undo<T>(h: History<T>): History<T> {
  if (h.past.length === 0) return h;
  const previous = h.past[h.past.length - 1];
  return {
    past: h.past.slice(0, -1),
    present: previous,
    future: [h.present, ...h.future],
    lastKey: null,
    lastAt: 0,
  };
}

export function redo<T>(h: History<T>): History<T> {
  if (h.future.length === 0) return h;
  const [next, ...rest] = h.future;
  return { past: [...h.past, h.present], present: next, future: rest, lastKey: null, lastAt: 0 };
}
