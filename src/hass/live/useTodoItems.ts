import { useMemo } from 'react';
import type { EntitySource, LiveQuery, LiveView } from './shared';
import { readItemsAttribute, readTodoItems, type TodoItem } from './todo';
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

// The tasks of a list, the open and the done ones, in the order of the list.
// Notes to self: a list that has not loaded yet (its state is unknown) is sent as an
// empty one. Look at the state before you say that there is nothing to do.
export const useTodoItems = (entityId: string): LiveView<TodoItem[]> =>
  useLive(useMemo(() => todoQuery(entityId), [entityId]));

// The same for a command that ticks one off.
export const useTodoSource = (entityId: string): LiveSource<TodoItem[]> =>
  useLiveSource(useMemo(() => todoQuery(entityId), [entityId]));
