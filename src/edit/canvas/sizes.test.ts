import { describe, expect, it } from 'vitest';
import { SIZE } from '../types';
import { TILE_REGISTRY } from '../tileRegistry';
import { classOf, freeSpan, leastSpan, nearestSpan, reachableSpans, sizesFor, spanName } from './sizes';
import { panes } from './testPanes';
import { boxOf } from './geometry';

it('every pane type has sizes, and a new pane gets one of them', () => {
  for (const meta of TILE_REGISTRY) {
    const sizes = sizesFor(meta.type);
    expect(new Set(sizes).size, meta.type).toBe(sizes.length);
    for (const cls of sizes) expect(SIZE[cls], `${meta.type} ${cls}`).toBeDefined();
    const given = classOf({ w: meta.defaultColSpan, h: meta.defaultRowSpan ?? 0 });
    expect(sizes, `${meta.type} gets ${given}`).toContain(given);
  }
});

it('names a size in words', () => {
  expect(spanName({ w: 3, h: 8 })).toBe('Medium');
  expect(spanName({ w: 4, h: 5 })).toBe('Own size');
  expect(leastSpan('ValueTile')).toEqual({ w: 3, h: 4 });
});

describe('dragging an edge', () => {
  const alone = panes('a...');
  const [a] = alone;

  it('offers the sizes of the type from where the pane stands', () => {
    expect(reachableSpans(a, alone, 'se', 12).map(spanName)).toEqual(['Small', 'Medium', 'Wide', 'Large']);
    expect(reachableSpans(a, alone, 'e', 12).map(spanName)).toEqual(['Small', 'Wide']);
    expect(reachableSpans(a, alone, 's', 12).map(spanName)).toEqual(['Small', 'Medium']);
  });

  it('leaves out what would touch a neighbor or leave the page', () => {
    const items = panes('ab..', '....');
    expect(reachableSpans(items[0], items, 'se', 12).map(spanName)).toEqual(['Small', 'Medium']);
    const last = panes('...a');
    expect(reachableSpans(last[0], last, 'se', 12).map(spanName)).toEqual(['Small', 'Medium']);
  });

  it('keeps a height that is no class, and still offers the widths', () => {
    const own = [{ ...a, h: 5 }];
    expect(reachableSpans(own[0], own, 'e', 12)).toEqual([
      { w: 3, h: 5 },
      { w: 6, h: 5 },
    ]);
  });

  it('snaps to the nearest', () => {
    const px = (span: { w: number; h: number }) => boxOf({ x: 0, y: 0, ...span }, { width: 1368, cols: 12 });
    const spans = reachableSpans(a, alone, 'se', 12);
    const want = (width: number, height: number) => spanName(nearestSpan(spans, { width, height }, px));
    expect(want(340, 150)).toBe('Small');
    expect(want(340, 170)).toBe('Medium');
    expect(want(540, 200)).toBe('Large');
    expect(want(2000, 90)).toBe('Wide');
  });
});

describe('any size', () => {
  const items = panes('ab..', '....', 'cccc');
  const free = (w: number, h: number) => freeSpan(items[0], items, { w, h }, 12);

  it('is what was asked for when there is room', () => {
    const [only] = panes('a...');
    expect(freeSpan(only, [only], { w: 5.2, h: 6.8 }, 12)).toEqual({ span: { w: 5, h: 7 }, held: null });
  });
  it('stops at the neighbor', () => {
    expect(free(5, 6)).toEqual({ span: { w: 3, h: 6 }, held: 'room' });
    expect(free(3, 11)).toEqual({ span: { w: 3, h: 8 }, held: 'room' });
  });
  it('is never smaller than the pane can show', () => {
    expect(free(1, 2)).toEqual({ span: { w: 3, h: 4 }, held: 'small' });
  });
});
