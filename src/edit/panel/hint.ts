// One line for somebody who has the panel open for the first time. Gone for good once they
// have done what it says. Per device, like the switch for the single keys.
import { useSyncExternalStore } from 'react';

const KEY = 'realm:edit:add-hint';
const listeners = new Set<() => void>();
let isDone: boolean | null = null;

const read = (): boolean => {
  if (isDone === null) {
    try {
      isDone = localStorage.getItem(KEY) === 'done';
    } catch {
      isDone = false;
    }
  }
  return isDone;
};

export function hintDone(): void {
  if (read()) return;
  isDone = true;
  try {
    localStorage.setItem(KEY, 'done');
  } catch {
    // Private windows have none. Then it is back the next time.
  }
  for (const listener of listeners) listener();
}

export const useHintDone = (): boolean =>
  useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, read);
