// The tasks of a to-do list as Home Assistant sends them. Pure.
import { parseNumber } from '../../format/value';
import type { HassEntity } from '../../types';
import type { Reading } from './shared';

export interface TodoItem {
  // A few services have none, and then it cannot be ticked off: update_item would have to
  // go by its name, and two tasks can have the same one.
  uid?: string;
  summary: string;
  status: 'needs_action' | 'completed';
  // A date, or a date and a time. Home Assistant's own names for both.
  due?: string;
  description?: string;
}

const textOf = (raw: unknown): string | undefined => (typeof raw === 'string' && raw ? raw : undefined);

function itemsFrom(list: unknown): TodoItem[] | null {
  if (!Array.isArray(list)) return null;
  return list.flatMap((raw): TodoItem[] => {
    const { uid, summary, status, due, description } = (raw ?? {}) as Record<string, unknown>;
    if (typeof summary !== 'string' || !summary) return [];
    // What there is not is null in a message and missing in a sample.
    return [
      {
        uid: textOf(uid),
        summary,
        status: status === 'completed' ? 'completed' : 'needs_action',
        due: textOf(due),
        description: textOf(description),
      },
    ];
  });
}

// { items: [...] }, the whole list every time.
export function readTodoItems(message: unknown): Reading<TodoItem[]> {
  const data = itemsFrom((message as { items?: unknown } | null)?.items);
  return data ? { data } : 'failed';
}

// A sample, or something that is not a to-do list and has its tasks in an attribute.
export function readItemsAttribute(entity: HassEntity | null): Reading<TodoItem[]> {
  const data = itemsFrom(entity?.attributes.items);
  return data ? { data } : 'none';
}

// A list that is starting up is sent as an empty one, while its state still has the count of
// before. Then nothing is known: no task is gone, and none is ticked off by it.
export const isStarting = (items: readonly TodoItem[], entity: HassEntity | null): boolean =>
  items.length === 0 && (parseNumber(entity?.state) ?? 0) > 0;

// Has the list done what was asked of this task? Todoist shows only what is open: a task
// that is finished is gone from it, and one that repeats is back with its next date.
export function hasStatus(items: readonly TodoItem[], asked: TodoItem, status: TodoItem['status']): boolean {
  const item = items.find((i) => i.uid === asked.uid);
  if (!item) return status === 'completed';
  return item.status === status || (status === 'completed' && item.due !== asked.due);
}
