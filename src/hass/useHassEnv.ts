import { useCallback, useSyncExternalStore } from 'react';
import { useHass } from './HassProvider';
import type { HassEnv } from './HassStore';

// The user's HA locale, the entity registry and HA's state formatter, for
// passing to the helpers in src/format:
//   const env = useHassEnv();
//   formatClock(now, { locale: env.locale });
//   decimalsFor(entity, { displayPrecision: env.entities?.[id]?.display_precision });
//   stateText(entity, { formatEntityState: env.formatEntityState, language: env.locale?.language });
//
// Notes to self: this re-renders the caller only when one of the three
// changes (a profile setting, a registry edit), not on every state update.
// Every field is undefined in the demo store and on an HA too old to send it.
export function useHassEnv(): HassEnv {
  const store = useHass();
  const subscribe = useCallback((cb: () => void) => store.subscribeEnv(cb), [store]);
  const getSnapshot = useCallback(() => store.getEnv(), [store]);
  return useSyncExternalStore(subscribe, getSnapshot);
}
