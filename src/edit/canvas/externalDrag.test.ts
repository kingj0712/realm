import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDashboardStore } from '../../state';
import type { LayoutItem } from '../types';
import { canvasStore, leaveCanvas } from './canvasStore';
import { beginExternalDrag, type DropPlace, type ExternalDrag } from './externalDrag';
import { setOpenCanvas } from './pointer';
import { panes } from './testPanes';
import { landingWords } from './words';

// The way the panel will use it: an element, a press on it, and what comes back. The grid
// is 1368 wide at (36, 104), as on a desktop.
const root = document.createElement('div');
const row = document.createElement('button');

const put = (...lines: string[]) =>
  getDashboardStore()
    .getState()
    .actions.changeItems(() => panes(...lines).map((it) => ({ ...it, props: {} })) as LayoutItem[]);

const fire = (type: string, x: number, y: number, on: EventTarget = window, more = {}) =>
  on.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      pointerId: 1,
      pointerType: 'mouse',
      clientX: x,
      clientY: y,
      ...more,
    }),
  );

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', () => 0);
  document.body.append(root, row);
  root.getBoundingClientRect = () => new DOMRect(36, 104, 1368, 800);
  setOpenCanvas({ root, metrics: { width: 1368, cols: 12 } });
  put('H', 'ab..', 'H', 'cdef');
});
afterEach(async () => {
  setOpenCanvas(null);
  leaveCanvas();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  root.remove();
  row.remove();
  // The click after a drag is swallowed until the next turn.
  await new Promise((resolve) => setTimeout(resolve));
});

function hold(more: Partial<ExternalDrag> = {}) {
  const places: DropPlace[] = [];
  const drag = {
    label: 'Sump pump, Tank',
    w: 3,
    h: 4,
    onStart: vi.fn(),
    onCancel: vi.fn(),
    onDrop: (place: DropPlace) => void places.push(place),
    ...more,
  };
  let end = () => {};
  row.addEventListener('pointerdown', (e) => (end = beginExternalDrag(e, drag)), { once: true });
  return { places, drag, end: () => end() };
}
// px of the middle of a cell of 3 by 4, counted from the top left.
const cell = (column: number, y: number): [number, number] => [36 + column * 344 + 168, 104 + y * 28 + 52];

describe('something from outside', () => {
  it('is told where it lands, from the press to the drop', () => {
    const { places, drag } = hold();
    fire('pointerdown', 1500, 300, row);
    expect(drag.onStart).not.toHaveBeenCalled();
    fire('pointermove', 1490, 300);
    expect(drag.onStart).toHaveBeenCalledTimes(1);
    // Beside the page there is nothing to land on.
    fire('pointermove', 1500, 20);
    expect(canvasStore.getState().busy).toMatchObject({ kind: 'bring', landing: null });
    fire('pointermove', ...cell(2, 2));
    expect(canvasStore.getState().busy).toMatchObject({ landing: { kind: 'free' } });
    fire('pointerup', ...cell(2, 2));
    expect(places).toMatchObject([{ kind: 'place', landing: { rects: [{ x: 6, y: 2, w: 3, h: 4 }] } }]);
    expect(canvasStore.getState().busy).toBeNull();
  });

  it('takes a smaller size where the one it would like has no room, and only there', () => {
    const { places } = hold({
      w: 6,
      h: 8,
      smaller: [
        { w: 3, h: 8 },
        { w: 6, h: 4 },
      ],
    });
    fire('pointerdown', 1500, 300, row);
    // Beside two panes of one cell, over the next header.
    fire('pointermove', ...cell(2, 2));
    const { busy } = canvasStore.getState();
    expect(busy).toMatchObject({ landing: { rects: [{ w: 6, h: 4 }] } });
    if (busy?.kind === 'bring') expect(landingWords(busy.landing, busy.what, String)).toBe('Wide');
    // Under the last pane there is room for all of it.
    fire('pointermove', ...cell(0, 14));
    expect(canvasStore.getState().busy).toMatchObject({ landing: { rects: [{ w: 6, h: 8 }] } });
    fire('pointermove', ...cell(2, 2));
    fire('pointerup', ...cell(2, 2));
    expect(places).toMatchObject([
      { kind: 'place', landing: { kind: 'free', rects: [{ x: 6, y: 2, w: 6, h: 4 }] } },
    ]);
  });

  it('goes on a pane that can use it, and only on such a one', () => {
    const { places } = hold({ canUse: (item) => item.id === 'a' });
    fire('pointerdown', 1500, 300, row);
    fire('pointermove', ...cell(1, 2));
    expect(canvasStore.getState().busy).not.toMatchObject({ landing: { kind: 'use' } });
    fire('pointermove', ...cell(0, 2));
    fire('pointerup', ...cell(0, 2));
    expect(places).toEqual([{ kind: 'pane', id: 'a' }]);
  });

  it('an area lands between two sections', () => {
    const { places } = hold({ asSection: true, w: 12, h: 10 });
    fire('pointerdown', 1500, 300, row);
    fire('pointermove', ...cell(3, 4));
    fire('pointerup', ...cell(3, 4));
    expect(places).toEqual([{ kind: 'section', before: 'H2' }]);
  });

  it('goes between two bands where a pane is in the way', () => {
    const { places } = hold({ w: 6, h: 8 });
    fire('pointerdown', 1500, 300, row);
    fire('pointermove', ...cell(1, 9));
    fire('pointerup', ...cell(1, 9));
    expect(places).toMatchObject([{ kind: 'place', landing: { kind: 'row' } }]);
  });

  it('Escape, beside the page and its own cancel all leave everything as it was', () => {
    const before = getDashboardStore().getState().history.present;
    const escape = hold();
    fire('pointerdown', 1500, 300, row);
    fire('pointermove', ...cell(2, 2));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fire('pointerup', ...cell(2, 2));
    const beside = hold();
    fire('pointerdown', 1500, 300, row);
    fire('pointermove', 1500, 20);
    fire('pointerup', 1500, 20);
    const ended = hold();
    fire('pointerdown', 1500, 300, row);
    fire('pointermove', ...cell(2, 2));
    ended.end();
    for (const { places, drag } of [escape, beside, ended]) {
      expect(places).toEqual([]);
      expect(drag.onCancel).toHaveBeenCalledTimes(1);
    }
    expect(getDashboardStore().getState().history.present).toBe(before);
  });

  it('is over when the window is left, and goes on when a second finger comes down', () => {
    const lost = hold();
    fire('pointerdown', 1500, 300, row);
    fire('pointermove', ...cell(2, 2));
    // The button is let go where nobody hears it.
    window.dispatchEvent(new Event('blur'));
    fire('pointerup', ...cell(2, 2));
    expect(lost.places).toEqual([]);
    expect(lost.drag.onCancel).toHaveBeenCalledTimes(1);

    const held = hold();
    fire('pointerdown', 1500, 300, row, { isPrimary: true });
    fire('pointermove', ...cell(2, 2));
    const other = hold();
    fire('pointerdown', 1500, 340, row, { pointerId: 2, isPrimary: false });
    fire('pointermove', 1480, 340, window, { pointerId: 2 });
    expect(other.drag.onStart).not.toHaveBeenCalled();
    expect(held.drag.onCancel).not.toHaveBeenCalled();
    fire('pointerup', ...cell(2, 2));
    expect(held.places).toHaveLength(1);
  });

  it('a press that goes nowhere stays a press', () => {
    const { places, drag } = hold();
    const pressed = vi.fn();
    row.addEventListener('click', pressed, { once: true });
    fire('pointerdown', 1500, 300, row);
    fire('pointermove', 1502, 301);
    fire('pointerup', 1502, 301);
    row.click();
    expect(pressed).toHaveBeenCalledTimes(1);
    expect(places).toEqual([]);
    expect(drag.onStart).not.toHaveBeenCalled();
    expect(drag.onCancel).not.toHaveBeenCalled();
  });

  it('a finger scrolls the list until it has rested', () => {
    vi.useFakeTimers();
    const finger = { pointerType: 'touch' };
    const scrolled = hold();
    fire('pointerdown', 1500, 300, row, finger);
    fire('pointermove', 1500, 330, window, finger);
    vi.advanceTimersByTime(400);
    expect(scrolled.drag.onStart).not.toHaveBeenCalled();

    const rested = hold();
    fire('pointerdown', 1500, 300, row, finger);
    vi.advanceTimersByTime(310);
    expect(rested.drag.onStart).toHaveBeenCalledTimes(1);
    // From here on the browser may not take the finger for scrolling.
    const move = new Event('touchmove', { bubbles: true, cancelable: true });
    row.dispatchEvent(move);
    expect(move.defaultPrevented).toBe(true);
    fire('pointermove', ...cell(2, 2), window, finger);
    fire('pointerup', ...cell(2, 2), window, finger);
    expect(rested.places).toHaveLength(1);
  });

  it('does not begin without a canvas', () => {
    setOpenCanvas(null);
    const { drag } = hold();
    fire('pointerdown', 1500, 300, row);
    fire('pointermove', ...cell(2, 2));
    expect(drag.onStart).not.toHaveBeenCalled();
  });
});
