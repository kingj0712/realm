import { afterEach, beforeEach, expect, it, vi } from 'vitest';

// One observer is shared by every pane, so a pane that goes has to be let go of: the
// observer, and the map beside it, would keep its element for good.
type Report = (entries: Array<{ target: Element; contentRect: { width: number; height: number } }>) => void;
let report: Report;
const seen = new Set<Element>();

beforeEach(() => {
  vi.resetModules();
  seen.clear();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: Report) {
        report = callback;
      }
      observe = (el: Element) => void seen.add(el);
      unobserve = (el: Element) => void seen.delete(el);
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

it('reports to the pane that asked, and lets go of it when it leaves', async () => {
  const { observeSize } = await import('./observeSize');
  const [a, b] = [document.createElement('div'), document.createElement('div')];
  const [onA, onB] = [vi.fn(), vi.fn()];
  const stop = observeSize(a, onA);
  observeSize(b, onB);
  const resize = (target: Element, width: number) =>
    report([{ target, contentRect: { width, height: 100 } }]);
  resize(a, 300);
  expect(onA).toHaveBeenCalledWith(300, 100);
  // Hidden, not small.
  resize(b, 0);
  expect(onB).not.toHaveBeenCalled();

  stop();
  expect([...seen]).toEqual([b]);
  resize(a, 400);
  expect(onA).toHaveBeenCalledTimes(1);
});
