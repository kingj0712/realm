import { useMemo, useSyncExternalStore } from 'react';
import { useHass } from './HassProvider';
import type { HassEntity } from '../types';
import type { HassStore } from './HassStore';

// Subscribe to a single entity. Only re-renders the calling component when
// THIS entity changes, never on every hass state update.
export function useEntity(entityId: string): HassEntity | null {
  const store = useHass();
  return useSyncExternalStore(
    (cb) => store.subscribe(entityId, cb),
    () => store.getEntity(entityId),
  );
}

// Builds a subscribe/getSnapshot pair for a fixed list of entity ids. Lives
// outside the hook so the snapshot cache is plain closure state: the array
// stays referentially stable until one of the entity objects changes, which
// is what useSyncExternalStore needs to avoid render loops.
function createListSource(store: HassStore, ids: string[]) {
  let last: (HassEntity | null)[] = [];
  return {
    subscribe: (cb: () => void) => {
      const offs = ids.map((id) => store.subscribe(id, cb));
      return () => offs.forEach((off) => off());
    },
    getSnapshot: () => {
      const next = ids.map((id) => store.getEntity(id));
      const same = next.length === last.length && next.every((e, i) => e === last[i]);
      if (!same) last = next;
      return last;
    },
  };
}

// Subscribe to a variable-length list of entities with ONE hook call.
// Calling useEntity inside .map() breaks the rules of hooks (the call count
// changes when the list changes), so list-style tiles use this instead.
export function useEntities(entityIds: readonly string[]): (HassEntity | null)[] {
  const store = useHass();
  // Join to a string (entity ids never contain commas) so callers can pass a fresh array every render without
  // resubscribing.
  const key = entityIds.join(',');
  const source = useMemo(() => createListSource(store, key ? key.split(',') : []), [store, key]);
  return useSyncExternalStore(source.subscribe, source.getSnapshot);
}
