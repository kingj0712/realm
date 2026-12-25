import { useCallback, useSyncExternalStore } from 'react';

// Whether a media query fits right now. False where nobody can say (jsdom).
export function useMedia(query: string): boolean {
  const list = () => (typeof window.matchMedia === 'function' ? window.matchMedia(query) : null);
  return useSyncExternalStore(
    useCallback(
      (onChange: () => void) => {
        const media = typeof window.matchMedia === 'function' ? window.matchMedia(query) : null;
        media?.addEventListener('change', onChange);
        return () => media?.removeEventListener('change', onChange);
      },
      [query],
    ),
    () => list()?.matches ?? false,
  );
}
