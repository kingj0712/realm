import { useSyncExternalStore } from 'react';

const never = () => () => {};
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;

function everySecond(listener: () => void): () => void {
  listeners.add(listener);
  timer ??= setInterval(() => {
    for (const l of [...listeners]) l();
  }, 1000);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer != null) {
      clearInterval(timer);
      timer = null;
    }
  };
}

// The current second in epoch ms, for the two panes that count: a song and a timer.
// One clock for all of them, and none while `running` is false. Everything else
// ages by the minute (components/pane/clock.ts): a pane that uses this renders every
// second.
export const useSecond = (running: boolean): number =>
  useSyncExternalStore(running ? everySecond : never, () => Math.floor(Date.now() / 1000) * 1000);
