import { useMemo, useSyncExternalStore } from 'react';
import { useHass, useHidesSamples } from '../HassProvider';
import type { LiveQuery, LiveView } from './shared';

// One answer outside a render: what is known now, and a call when that changes. For a
// command that is done when a task or a notification has changed (`follows` in
// components/pane/command.ts).
export interface LiveSource<T> {
  read: () => LiveView<T>;
  watch: (listener: () => void) => () => void;
}

export function useLiveSource<T>(query: LiveQuery<T>): LiveSource<T> {
  const store = useHass();
  const hides = useHidesSamples();
  return useMemo(
    () => ({
      read: () => store.liveData.read(query, hides),
      watch: (listener) => store.liveData.watch(query, hides, listener),
    }),
    [store, query, hides],
  );
}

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
  const { watch, read } = useLiveSource(query);
  return useSyncExternalStore(watch, read);
}
