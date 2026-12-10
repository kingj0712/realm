import { describe, expect, it } from 'vitest';
import { COALESCE_MS, HISTORY_LIMIT, createHistory, record, redo, replacePresent, undo } from './history';

describe('history', () => {
  it('records, undoes and redoes', () => {
    let h = createHistory('a');
    h = record(h, 'b', null, 0);
    h = record(h, 'c', null, 10);
    expect(h.present).toBe('c');
    h = undo(h);
    expect(h.present).toBe('b');
    h = undo(h);
    expect(h.present).toBe('a');
    expect(undo(h)).toBe(h);
    h = redo(redo(h));
    expect(h.present).toBe('c');
    expect(redo(h)).toBe(h);
  });

  it('drops the redo stack when a new edit is recorded', () => {
    let h = record(record(createHistory('a'), 'b', null, 0), 'c', null, 0);
    h = undo(h);
    h = record(h, 'd', null, 0);
    expect(h.future).toEqual([]);
    expect(undo(h).present).toBe('b');
  });

  it('coalesces edits with the same key inside the window', () => {
    let h = createHistory('');
    h = record(h, 'h', 'name', 0);
    h = record(h, 'he', 'name', 300);
    h = record(h, 'hey', 'name', 600);
    expect(h.past).toEqual(['']);
    expect(undo(h).present).toBe('');
  });

  it('does not coalesce different keys or edits after the window', () => {
    let h = createHistory(0);
    h = record(h, 1, 'a', 0);
    h = record(h, 2, 'b', 10);
    h = record(h, 3, 'b', 10 + COALESCE_MS);
    expect(h.past).toEqual([0, 1, 2]);
  });

  it('ignores a record of the same document', () => {
    const h = createHistory({ v: 1 });
    expect(record(h, h.present, null, 0)).toBe(h);
  });

  it('caps the undo stack', () => {
    let h = createHistory(0);
    for (let i = 1; i <= HISTORY_LIMIT + 20; i++) h = record(h, i, null, i);
    expect(h.past).toHaveLength(HISTORY_LIMIT);
    expect(h.past[0]).toBe(20);
  });

  it('replacePresent changes the present without an undo step', () => {
    let h = record(createHistory('a'), 'b', null, 0);
    h = replacePresent(h, 'b2');
    expect(h.present).toBe('b2');
    expect(h.past).toEqual(['a']);
    expect(undo(h).present).toBe('a');
  });
});
