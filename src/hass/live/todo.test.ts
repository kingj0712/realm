import { describe, expect, it } from 'vitest';
import { fakeEntity } from './fakeHass';
import recorded from './fixtures/todo.json';
import { hasStatus, readItemsAttribute, readTodoItems, type TodoItem } from './todo';

// The messages are those of a real Home Assistant (local_todo), see fixtures/todo.json.
const [empty, list] = recorded.takes.map((take) =>
  take.events.map((event) => {
    const reading = readTodoItems(event);
    if (typeof reading === 'string') throw new Error(reading);
    return reading.data;
  }),
);
const task = (extra: Partial<TodoItem> = {}): TodoItem => ({
  uid: 'a',
  summary: 'Water the plants',
  status: 'needs_action',
  ...extra,
});

describe('the tasks of a list', () => {
  it('has what Home Assistant sends, and nothing for what there is not', () => {
    expect(empty).toEqual([[]]);
    expect(list[0]).toEqual([
      { uid: expect.any(String), summary: 'Milk', status: 'needs_action' },
      {
        uid: expect.any(String),
        summary: 'Bread',
        status: 'needs_action',
        due: '2026-12-26',
        description: 'The dark one',
      },
      {
        uid: expect.any(String),
        summary: 'Call the bakery',
        status: 'needs_action',
        due: '2026-12-26T09:30:00-05:00',
      },
    ]);
  });

  it('is the whole list every time: done, added, renamed, undone, removed', () => {
    const said = list.map((items) =>
      items.map((i) => (i.status === 'completed' ? `(${i.summary})` : i.summary)),
    );
    expect(said).toEqual([
      ['Milk', 'Bread', 'Call the bakery'],
      ['Milk', '(Bread)', 'Call the bakery'],
      ['Milk', '(Bread)', 'Call the bakery', 'Eggs'],
      ['Oat milk', '(Bread)', 'Call the bakery', 'Eggs'],
      ['Oat milk', 'Bread', 'Call the bakery', 'Eggs'],
      ['Oat milk', 'Bread', 'Call the bakery'],
    ]);
  });

  it('copes with a task that has no uid, no status or no name, and with a message that is none', () => {
    const odd = [{ summary: 'Post', uid: null, status: null }, { summary: null, uid: 'x' }, null];
    expect(readTodoItems({ items: odd })).toEqual({ data: [{ summary: 'Post', status: 'needs_action' }] });
    expect(readTodoItems({})).toBe('failed');
    expect(readTodoItems(null)).toBe('failed');
  });

  it('comes out of an attribute for a sample, if it has one', () => {
    const items = [{ uid: '1', summary: 'Mow lawn', status: 'completed' }];
    expect(readItemsAttribute(fakeEntity('todo.x', '0', { items }))).toEqual({ data: items });
    expect(readItemsAttribute(fakeEntity('todo.x', '0', { items: [] }))).toEqual({ data: [] });
    expect(readItemsAttribute(fakeEntity('todo.x', '4'))).toBe('none');
    expect(readItemsAttribute(null)).toBe('none');
  });
});

describe('a task that was ticked off', () => {
  it('is done when the list says so', () => {
    const [milk, bread] = list[0];
    expect(hasStatus(list[0], bread, 'completed')).toBe(false);
    expect(hasStatus(list[1], bread, 'completed')).toBe(true);
    expect(hasStatus(list[1], milk, 'completed')).toBe(false);
    expect(hasStatus(list[3], list[3][1], 'needs_action')).toBe(false);
    expect(hasStatus(list[4], list[3][1], 'needs_action')).toBe(true);
  });

  it('is done when it is gone, or back with its next date', () => {
    const weekly = task({ due: '2026-12-25' });
    expect(hasStatus([], weekly, 'completed')).toBe(true);
    expect(hasStatus([task({ due: '2027-01-01' })], weekly, 'completed')).toBe(true);
    // Nothing of that is an answer to the opposite.
    expect(hasStatus([], weekly, 'needs_action')).toBe(false);
    expect(hasStatus([task({ due: '2027-01-01', status: 'completed' })], weekly, 'needs_action')).toBe(false);
  });
});
