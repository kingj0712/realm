import { describe, expect, it } from 'vitest';
import { hasOverlaps } from '../../layout/grid';
import { after, neighborOf, resizeAlone, settle, stepPanes, swapPartners, toSection } from './moves';
import { drawing, panes, rectOf } from './testPanes';

describe('a step', () => {
  it('goes one cell when that is free', () => {
    expect(stepPanes(panes('a.bc'), ['a'], 'right')).toEqual({
      kind: 'moved',
      rects: [{ id: 'a', x: 1, y: 0, w: 3, h: 4 }],
    });
  });

  it('trades places with the neighbor in a row without holes', () => {
    const step = stepPanes(panes('abcd'), ['b'], 'left');
    expect(step).toMatchObject({ kind: 'swapped', with: 'a' });
  });

  it('changes the order with a neighbor of another width', () => {
    const items = panes('abb.', 'cdef');
    expect(stepPanes(items, ['a'], 'right')).toEqual({
      kind: 'swapped',
      with: 'b',
      rects: [
        { id: 'a', x: 6, y: 0, w: 3, h: 4 },
        { id: 'b', x: 0, y: 0, w: 6, h: 4 },
      ],
    });
  });

  it('goes over a neighbor it cannot trade with', () => {
    // b is twice as high, and there would be a hole under a.
    const step = stepPanes(panes('ab.', 'cb.'), ['a'], 'right');
    expect(step).toEqual({ kind: 'moved', rects: [{ id: 'a', x: 6, y: 0, w: 3, h: 4 }] });
  });

  it('goes over a header, into the next section', () => {
    const step = stepPanes(panes('abcd', 'H', 'e.fg'), ['b'], 'down');
    expect(step).toEqual({ kind: 'moved', rects: [{ id: 'b', x: 3, y: 6, w: 3, h: 4 }] });
  });

  it('stops at the edge of the page and says so', () => {
    expect(stepPanes(panes('abcd'), ['a'], 'left').kind).toBe('blocked');
    expect(stepPanes(panes('abcd'), ['a'], 'up').kind).toBe('blocked');
    expect(stepPanes(panes('aabc', 'aade'), ['a'], 'right').kind).toBe('blocked');
  });

  it('takes several panes together', () => {
    const step = stepPanes(panes('ab.c'), ['a', 'b'], 'right');
    expect(step.kind === 'moved' && step.rects.map((r) => r.x)).toEqual([1, 4]);
    expect(stepPanes(panes('abcd'), ['a', 'b'], 'right').kind).toBe('blocked');
  });
});

it('knows who a pane can trade places with', () => {
  const items = panes('H', 'aabb', 'cdef');
  expect(swapPartners(items, 'a').map((i) => i.id)).toEqual(['b']);
  expect(swapPartners(items, 'c').map((i) => i.id)).toEqual(['d', 'e', 'f']);
});

describe('to a section', () => {
  const items = panes('H', 'abcd', 'H', 'e..f', 'H', 'ghij');

  it('takes its first free place', () => {
    const next = toSection(items, ['b'], 'H2');
    expect(rectOf(next, 'b')).toEqual([3, 8, 3, 4]);
    expect(rectOf(next, 'H3')).toEqual([0, 12, 12, 2]);
  });

  it('opens a row at its end when it is full', () => {
    const next = toSection(items, ['e'], 'H1');
    expect(rectOf(next, 'e')).toEqual([0, 6, 3, 4]);
    expect(rectOf(next, 'H2')).toEqual([0, 10, 12, 2]);
    expect(hasOverlaps(next)).toBe(false);
  });

  it('several panes stay together', () => {
    const next = toSection(items, ['a', 'b'], 'H2');
    expect([rectOf(next, 'a'), rectOf(next, 'b')]).toEqual([
      [3, 8, 3, 4],
      [6, 8, 3, 4],
    ]);
  });
});

describe('something new', () => {
  const fresh = panes('zz').map((it) => ({ ...it, id: 'new' }));

  it('goes after the selected pane, in its section', () => {
    const items = panes('H', 'a..b', 'H', 'c...');
    expect(rectOf(after(items, fresh, 'a'), 'new')).toEqual([3, 2, 6, 4]);
    const full = panes('H', 'abcd', 'H', 'e...');
    const next = after(full, fresh, 'b');
    expect(rectOf(next, 'new')).toEqual([0, 6, 6, 4]);
    expect(rectOf(next, 'H2')).toEqual([0, 10, 12, 2]);
  });

  it('goes to the end when nothing is selected', () => {
    expect(rectOf(after(panes('a...', 'bcde'), fresh, null), 'new')).toEqual([0, 8, 6, 4]);
    expect(rectOf(after([], fresh, null), 'new')).toEqual([0, 0, 6, 4]);
  });

  it('several keep their places to each other', () => {
    const next = settle(panes('abcd'), panes('x...', '.y..'), 0, 4);
    expect([rectOf(next, 'x'), rectOf(next, 'y')]).toEqual([
      [0, 4, 3, 4],
      [3, 8, 3, 4],
    ]);
  });
});

it('finds the pane next to one that is gone', () => {
  const items = panes('abcd', 'efgh');
  expect(
    neighborOf(
      items.filter((i) => i.id !== 'f'),
      items.find((i) => i.id === 'f')!,
    ),
  ).toBe('e');
  expect(neighborOf([], items[0])).toBeNull();
});

it('gives a pane with rows of its own another height, and the page goes along', () => {
  const page = panes('a...', 'H', 'bbcc');
  const tall = resizeAlone(page, 'a', { w: 3, h: 8 })!;
  expect(rectOf(tall, 'a')).toEqual([0, 0, 3, 8]);
  expect(rectOf(tall, 'H1')).toEqual([0, 8, 12, 2]);
  expect(rectOf(tall, 'b')[1]).toBe(10);
  // And back up again.
  expect(drawing(resizeAlone(tall, 'a', { w: 3, h: 4 })!)).toBe(drawing(page));
  // Empty rows under it are used first.
  expect(rectOf(resizeAlone(panes('a...', '....', 'b...'), 'a', { w: 6, h: 8 })!, 'b')[1]).toBe(8);
  // With something beside it that is not enough.
  expect(resizeAlone(panes('ab..', 'cccc'), 'a', { w: 3, h: 8 })).toBeNull();
  expect(resizeAlone(panes('...a'), 'a', { w: 6, h: 4 })).toBeNull();
});
