import { useEffect, useState } from 'react';

// A second is what somebody waits without wondering (visual-language.md 7.8).
const LATE_MS = 1000;

// Has this been going on for longer than that? For a place that is kept empty because what
// comes there is better than what there is now: in a moment it is there, and on a slow
// evening an empty pane is worse than the second best.
export function useLate(isWaiting: boolean): boolean {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!isWaiting) return;
    const timer = setTimeout(() => setLate(true), LATE_MS);
    return () => {
      clearTimeout(timer);
      setLate(false);
    };
  }, [isWaiting]);
  return isWaiting && late;
}
