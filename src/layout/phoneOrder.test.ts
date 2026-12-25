import { describe, expect, it } from 'vitest';
import { hasOverlaps } from './grid';
import { keepOrders, layoutOn, orderOn, withOrder, type Ordered } from './phoneOrder';

const pane = (id: string, x: number, y: number, w = 3, h = 4): Ordered => ({ id, x, y, w, h });
const HOUSE = [pane('H', 0, 0, 12, 2), pane('a', 0, 2), pane('b', 3, 2), pane('c', 6, 2, 6)];
const ids = (items: Ordered[]) => items.map((it) => it.id).join('');

it('without an order of its own a phone shows the order of the desktop', () => {
  expect(ids(orderOn(HOUSE, 'xs'))).toBe('Habc');
  expect(layoutOn(HOUSE, 'xs')).toBeNull();
});

it('an order is written for one breakpoint, and the desktop stays as it is', () => {
  const next = withOrder(HOUSE, 'xs', ['H', 'c', 'b', 'a']);
  expect(next.map(({ x, y, w, h }) => [x, y, w, h])).toEqual(HOUSE.map(({ x, y, w, h }) => [x, y, w, h]));
  expect(ids(orderOn(next, 'xs'))).toBe('Hcba');
  expect(ids(orderOn(next, 'sm'))).toBe('Habc');
  expect(next[3].layouts).toEqual({ xs: { x: 0, y: 2, w: 4, h: 4 } });
  expect(layoutOn(next, 'xs')!.find((it) => it.id === 'b')).toMatchObject({ x: 0, y: 6, w: 2 });
});

describe('an order outlives the desktop being edited', () => {
  const ordered = withOrder(HOUSE, 'xs', ['H', 'c', 'b', 'a']);

  it('a new pane comes after the one it stands after on the desktop', () => {
    const next = [...ordered, pane('new', 0, 6)];
    expect(ids(orderOn(next, 'xs'))).toBe('Hcnewba');
    const kept = keepOrders(ordered, next);
    expect(kept.every((it) => it.layouts?.xs)).toBe(true);
    expect(hasOverlaps(layoutOn(kept, 'xs')!)).toBe(false);
  });

  it('a pane that got taller is taller there too, and pushes the rest down', () => {
    const next = ordered.map((it) => (it.id === 'c' ? { ...it, h: 8 } : it));
    const shown = layoutOn(keepOrders(ordered, next), 'xs')!;
    expect(shown.find((it) => it.id === 'c')).toMatchObject({ y: 2, h: 8 });
    expect(shown.find((it) => it.id === 'b')).toMatchObject({ y: 10 });
  });

  it('a pane that is gone leaves no hole', () => {
    const next = ordered.filter((it) => it.id !== 'c');
    const shown = layoutOn(keepOrders(ordered, next), 'xs')!;
    expect(shown.find((it) => it.id === 'b')).toMatchObject({ y: 2 });
  });

  it('moving a pane on the desktop changes nothing on the phone', () => {
    const next = ordered.map((it) => (it.id === 'a' ? { ...it, y: 20 } : it));
    expect(keepOrders(ordered, next)).toBe(next);
  });

  it('without an order there is nothing to keep', () => {
    const next = HOUSE.slice(1);
    expect(keepOrders(HOUSE, next)).toBe(next);
  });
});

it('a layout made by hand is shown as it is', () => {
  const byHand = HOUSE.map((it, i) => ({ ...it, layouts: { sm: { x: 0, y: i * 9, w: 6, h: 9 } } }));
  expect(layoutOn(byHand, 'sm')!.map((it) => it.y)).toEqual([0, 9, 18, 27]);
  // And the heights in it stay when another pane goes.
  const kept = keepOrders(byHand, byHand.slice(1));
  expect(layoutOn(kept, 'sm')!.map((it) => it.h)).toEqual([9, 9, 9]);
});
