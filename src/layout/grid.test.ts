import { describe, expect, it } from 'vitest';
import {
  breakpointForWidth,
  collides,
  findFreeSlot,
  hasOverlaps,
  reflow,
  repairLayout,
  scaleWidth,
  type GridItem,
} from './grid';

const item = (id: string, x: number, y: number, w: number, h: number): GridItem => ({ id, x, y, w, h });

describe('collides', () => {
  it('treats touching edges as not colliding', () => {
    expect(collides({ x: 0, y: 0, w: 2, h: 2 }, { x: 2, y: 0, w: 2, h: 2 })).toBe(false);
    expect(collides({ x: 0, y: 0, w: 2, h: 2 }, { x: 0, y: 2, w: 2, h: 2 })).toBe(false);
  });
  it('detects overlap', () => {
    expect(collides({ x: 0, y: 0, w: 3, h: 3 }, { x: 2, y: 2, w: 2, h: 2 })).toBe(true);
  });
});

describe('breakpointForWidth', () => {
  it('maps container widths to breakpoints', () => {
    expect(breakpointForWidth(1400)).toEqual({ bp: 'lg', cols: 12 });
    expect(breakpointForWidth(990)).toEqual({ bp: 'md', cols: 8 });
    expect(breakpointForWidth(600)).toEqual({ bp: 'sm', cols: 6 });
    // A portrait tablet (768 viewport, 736 container) is sm, not md: 8 columns
    // made its quarter-width panes 178px wide. md starts at 900.
    expect(breakpointForWidth(736)).toEqual({ bp: 'sm', cols: 6 });
    expect(breakpointForWidth(899)).toEqual({ bp: 'sm', cols: 6 });
    expect(breakpointForWidth(900)).toEqual({ bp: 'md', cols: 8 });
    expect(breakpointForWidth(380)).toEqual({ bp: 'xs', cols: 4 });
  });
});

describe('findFreeSlot', () => {
  it('fills a gap before going to the bottom', () => {
    const items = [item('a', 0, 0, 4, 2), item('b', 8, 0, 4, 2)];
    expect(findFreeSlot(items, 4, 2, 12)).toEqual({ x: 4, y: 0 });
  });
  it('goes below when no gap fits', () => {
    const items = [item('a', 0, 0, 12, 2)];
    expect(findFreeSlot(items, 6, 3, 12)).toEqual({ x: 0, y: 2 });
  });
  it('respects startY', () => {
    expect(findFreeSlot([], 3, 3, 12, 5)).toEqual({ x: 0, y: 5 });
  });
  it('clamps oversize widths to the grid', () => {
    expect(findFreeSlot([], 20, 1, 4)).toEqual({ x: 0, y: 0 });
  });
});

describe('scaleWidth', () => {
  it('keeps full-width tiles full width', () => {
    expect(scaleWidth(12, 8)).toBe(8);
    expect(scaleWidth(12, 4)).toBe(4);
  });
  it('keeps small tiles two-up on phones', () => {
    expect(scaleWidth(3, 4)).toBe(2);
    expect(scaleWidth(6, 4)).toBe(4);
  });
  it('scales proportionally on tablets with a floor of 2', () => {
    expect(scaleWidth(6, 8)).toBe(4);
    expect(scaleWidth(2, 8)).toBe(2);
  });
});

describe('reflow', () => {
  const desktop = [
    item('header', 0, 0, 12, 2),
    item('a', 0, 2, 4, 5),
    item('b', 4, 2, 4, 5),
    item('c', 8, 2, 4, 5),
    item('footer', 0, 7, 12, 2),
  ];

  it('never produces overlaps at any breakpoint', () => {
    for (const cols of [8, 6, 4]) {
      const out = reflow(desktop, cols);
      expect(hasOverlaps(out)).toBe(false);
      expect(out.every((it) => it.x + it.w <= cols)).toBe(true);
    }
  });

  it('preserves reading order', () => {
    const out = reflow(desktop, 4).sort((p, q) => p.y - q.y || p.x - q.x);
    expect(out.map((o) => o.id)).toEqual(['header', 'a', 'b', 'c', 'footer']);
  });

  it('keeps a stack together where the columns are gone', () => {
    // Two alarms in one column beside a list and a camera, then the next band.
    const band = [
      { id: 'leak', x: 0, y: 0, w: 3, h: 4 },
      { id: 'sump', x: 0, y: 4, w: 3, h: 4 },
      { id: 'doors', x: 3, y: 0, w: 3, h: 8 },
      { id: 'camera', x: 6, y: 0, w: 6, h: 8 },
      { id: 'smoke', x: 0, y: 8, w: 3, h: 4 },
    ];
    const at = (cols: number) => reflow(band, cols).map((i) => `${i.id} ${i.x},${i.y}`);
    expect(at(4)).toEqual(['leak 0,0', 'sump 2,0', 'doors 0,4', 'camera 0,12', 'smoke 0,20']);
    // Eight columns are a quarter each, like twelve: the stack stays a stack.
    expect(at(8)).toEqual(['leak 0,0', 'doors 2,0', 'camera 4,0', 'sump 0,4', 'smoke 0,8']);
  });

  it('gives a pane without a neighbor the whole width, on a tablet and a phone', () => {
    // Five panes of a quarter: two and two, and the last one alone.
    const odd = [0, 3, 6, 9].map((x) => item(`p${x}`, x, 0, 3, 8));
    odd.push(item('last', 0, 8, 3, 8));
    const last = (cols: number) => reflow(odd, cols).find((i) => i.id === 'last')!;
    expect(last(6)).toMatchObject({ x: 0, w: 6 });
    expect(last(4)).toMatchObject({ x: 0, w: 4 });
    // Eight columns keep the columns of the desktop, and with them its gaps.
    expect(last(8).w).toBe(2);
    // A stack beside a tall pane has a neighbor.
    const pair = [item('tall', 0, 0, 6, 8), item('top', 6, 0, 6, 4), item('low', 6, 4, 6, 4)];
    expect(reflow(pair, 6).map((i) => i.w)).toEqual([6, 6, 6]);
  });

  it('does not mutate its input', () => {
    const copy = structuredClone(desktop);
    reflow(desktop, 4);
    expect(desktop).toEqual(copy);
  });

  it('is identity at full width', () => {
    expect(reflow(desktop, 12)).toEqual(desktop);
  });
});

describe('repairLayout', () => {
  it('is a no-op for a healthy layout', () => {
    const good = [item('a', 0, 0, 6, 2), item('b', 6, 0, 6, 2)];
    const { items, moved } = repairLayout(good);
    expect(items).toEqual(good);
    expect(moved).toEqual([]);
  });

  it('separates stacked tiles (the breakpoint-corruption symptom)', () => {
    // Real damaged Welcome layout: two tiles both at (4,6).
    const broken = [item('a', 0, 6, 4, 5), item('b', 4, 6, 4, 5), item('c', 4, 6, 4, 5)];
    const { items, moved } = repairLayout(broken);
    expect(hasOverlaps(items)).toBe(false);
    expect(moved).toEqual(['c']);
    expect(items.find((i) => i.id === 'c')).toMatchObject({ x: 8, y: 6 });
  });

  it('clamps tiles that hang off the right edge', () => {
    const { items } = repairLayout([item('a', 10, 0, 4, 2)]);
    expect(items[0]).toMatchObject({ x: 8, w: 4 });
  });

  it('moves neighbors instead of a pinned tile', () => {
    // 'a' was just widened to 12 and now covers 'b'.
    const { items, moved } = repairLayout([item('a', 0, 0, 12, 2), item('b', 6, 0, 6, 2)], 12, ['a']);
    expect(moved).toEqual(['b']);
    expect(items[0]).toMatchObject({ x: 0, y: 0, w: 12 });
    expect(items[1]).toMatchObject({ y: 2 });
  });

  it('keeps caller array order', () => {
    const { items } = repairLayout([item('z', 0, 5, 2, 2), item('a', 0, 0, 2, 2)]);
    expect(items.map((i) => i.id)).toEqual(['z', 'a']);
  });
});
