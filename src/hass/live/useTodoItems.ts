import { useMemo } from 'react';
import type { HassEntity } from '../../types';
import { useHass } from '../HassProvider';
import { useEntity } from '../useEntity';
import type { EntitySource, LiveQuery, LiveView } from './shared';
import { isStarting, readItemsAttribute, readTodoItems, type TodoItem } from './todo';
import { useLive, useLiveSource, type LiveSource } from './useLive';

const FROM_ATTRIBUTE: EntitySource<TodoItem[]> = {
  kind: 'entity',
  read: ([entity]) => readItemsAttribute(entity),
};

const todoQuery = (entityId: string): LiveQuery<TodoItem[]> => ({
  key: `todo:${entityId}`,
  entityId,
  live: entityId.startsWith('todo.')
    ? {
        kind: 'subscription',
        message: () => ({ type: 'todo/item/subscribe', entity_id: entityId }),
        read: readTodoItems,
      }
    : FROM_ATTRIBUTE,
  sample: FROM_ATTRIBUTE,
});

const WAITING: LiveView<never> = Object.freeze({ phase: 'waiting', data: null });
const known = (view: LiveView<TodoItem[]>, entity: HassEntity | null): LiveView<TodoItem[]> =>
  view.data && isStarting(view.data, entity) ? WAITING : view;

// The tasks of a list, the open and the done ones, in the order of the list.
// Notes to self: a list whose state is unknown is empty as well. Look at the state before
// you say that there is nothing to do.
export const useTodoItems = (entityId: string): LiveView<TodoItem[]> =>
  known(useLive(useMemo(() => todoQuery(entityId), [entityId])), useEntity(entityId));

// The same for a command that ticks one off.
export function useTodoSource(entityId: string): LiveSource<TodoItem[]> {
  const store = useHass();
  const { read, watch } = useLiveSource(useMemo(() => todoQuery(entityId), [entityId]));
  return useMemo(
    () => ({
      read: () => known(read(), store.getEntity(entityId)),
      // The count says when an empty list is one, and it can come after the list.
      watch: (listener) => {
        const offs = [watch(listener), store.subscribe(entityId, listener)];
        return () => offs.forEach((off) => off());
      },
    }),
    [store, entityId, read, watch],
  );
}
