import { useEffect, useState } from 'react';
import { useHass } from './HassProvider';
import { useEntity } from './useEntity';

// Returns N most-recent numeric history points for an entity.
// Re-evaluates when entity.last_changed advances (a state event), so the
// sparkline can refresh on updates without polling.
export function useHistory(entityId: string, points: number = 24): number[] {
  const store = useHass();
  const entity = useEntity(entityId);
  const key = `${entityId}:${points}:${entity?.last_changed ?? ''}`;
  // Async results are tagged with the key they were loaded for, so a stale
  // response never shows under a newer entity/points combination.
  const [loaded, setLoaded] = useState<{ key: string; data: number[] } | null>(null);

  useEffect(() => {
    let cancelled = false;
    store.loadHistory(entityId, points).then((data) => {
      if (!cancelled) setLoaded({ key, data });
    });
    return () => {
      cancelled = true;
    };
  }, [store, entityId, points, key]);

  // Until the async load lands, fall back to whatever the store has cached
  // (demo history is synchronous, so demo tiles never flash empty).
  return loaded?.key === key ? loaded.data : store.getHistory(entityId, points);
}
