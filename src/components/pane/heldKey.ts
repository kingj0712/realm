import type { KeyboardEvent } from 'react';

// A key that is held down presses a button thirty times a second. Open turns into Stop
// while the finger is still on the key, and a lamp flickers. One press is one command.
export function ignoreHeldKey(e: KeyboardEvent): void {
  if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault();
}
