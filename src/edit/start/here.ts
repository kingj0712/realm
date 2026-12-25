// Which section of the page at the right is in view, for the list at the left. A store of
// its own, because every step of the scrolling would draw all the pictures again.
import { useSyncExternalStore } from 'react';

export interface Here {
  get: () => string | null;
  set: (section: string | null) => void;
  subscribe: (run: () => void) => () => void;
}

export function createHere(): Here {
  let now: string | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => now,
    set: (section) => {
      if (section === now) return;
      now = section;
      listeners.forEach((run) => run());
    },
    subscribe: (run) => {
      listeners.add(run);
      return () => void listeners.delete(run);
    },
  };
}

export const useIsHere = (here: Here, section: string | undefined): boolean =>
  useSyncExternalStore(here.subscribe, () => section !== undefined && here.get() === section);
