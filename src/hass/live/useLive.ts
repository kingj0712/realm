import { useCallback, useSyncExternalStore } from 'react';
import { useHass, useHidesSamples } from '../HassProvider';
import type { LiveQuery, LiveView } from './shared';

// The answer to one question about live data, for the hooks beside this file. Each of
// them makes a query and nothing more, and tiles use those, never this:
//   export function useTodoItems(entityId: string): LiveView<TodoItem[]> {
//     return useLive(useMemo(() => todoQuery(entityId), [entityId]));
//   }
// `data` is there exactly when `phase` is 'ready', so a tile can look at either.
//
// Notes to self: the query is what is subscribed to, hence the useMemo. Without it this
// still works, because the key decides what is shared, but every render of the pane
// leaves and joins again.
export function useLive<T>(query: LiveQuery<T>): LiveView<T> {
  const store = useHass();
  const hides = useHidesSamples();
  const watch = useCallback(
    (onChange: () => void) => store.liveData.watch(query, hides, onChange),
    [store, query, hides],
  );
  return useSyncExternalStore(watch, () => store.liveData.read(query, hides));
}
