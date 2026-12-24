import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Pane, type usePaneSize, type usePaneValue } from './PaneContext';

// jsdom has no layout, so the observer is a stand-in and each test reports the
// sizes itself. What is under test is who re-renders, and when.
let report: (width: number, height: number) => void = () => {};
let observers = 0;

beforeEach(() => {
  observers = 0;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      targets = new Set<Element>();
      constructor(callback: (entries: unknown[]) => void) {
        observers += 1;
        report = (width, height) =>
          callback([...this.targets].map((target) => ({ target, contentRect: { width, height } })));
      }
      observe(el: Element) {
        this.targets.add(el);
      }
      unobserve(el: Element) {
        this.targets.delete(el);
      }
    },
  );
  // The observer is created once per module, so each test takes a fresh copy.
  vi.resetModules();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function fresh(): Promise<{
  Pane: typeof Pane;
  usePaneSize: typeof usePaneSize;
  usePaneValue: typeof usePaneValue;
}> {
  return import('./PaneContext');
}

describe('Pane', () => {
  it('is right on the first render when it is told its size', async () => {
    const m = await fresh();
    const seen: string[] = [];
    const Probe = () => {
      seen.push(m.usePaneSize().cls);
      return null;
    };
    const { container } = render(
      <m.Pane initial={{ w: 680, h: 104 }}>
        <Probe />
      </m.Pane>,
    );
    expect(seen).toEqual(['W']);
    const pane = container.querySelector('.pane')!;
    expect(pane.getAttribute('data-pane')).toBe('W');
    expect(pane.getAttribute('data-pane-h')).toBe('short');
    expect(pane.getAttribute('data-pane-w')).toBe('wide');
  });

  it('re-renders a tile only when the class changes, not on every tick', async () => {
    const m = await fresh();
    const seen: string[] = [];
    const Probe = () => {
      seen.push(m.usePaneSize().cls);
      return null;
    };
    render(
      <m.Pane initial={{ w: 336, h: 104 }}>
        <Probe />
      </m.Pane>,
    );
    act(() => report(340, 104));
    act(() => report(400, 120));
    act(() => report(470, 149));
    expect(seen).toEqual(['S']);
    act(() => report(480, 149));
    expect(seen).toEqual(['S', 'W']);
  });

  it('re-renders a px question only when its answer changes', async () => {
    const m = await fresh();
    const seen: boolean[] = [];
    const Probe = () => {
      seen.push(m.usePaneValue((box) => box.w >= 264));
      return null;
    };
    render(
      <m.Pane initial={{ w: 336, h: 104 }}>
        <Probe />
      </m.Pane>,
    );
    act(() => report(300, 104));
    act(() => report(264, 104));
    expect(seen).toEqual([true]);
    act(() => report(263, 104));
    expect(seen).toEqual([true, false]);
  });

  it('keeps its class while it is hidden', async () => {
    const m = await fresh();
    const { container } = render(<m.Pane initial={{ w: 680, h: 216 }}>x</m.Pane>);
    act(() => report(0, 0));
    expect(container.querySelector('.pane')?.getAttribute('data-pane')).toBe('L');
  });

  it('classifies an auto-height pane by its nominal height', async () => {
    const m = await fresh();
    const { container } = render(<m.Pane nominalHeight={104}>x</m.Pane>);
    const pane = container.querySelector('.pane')!;
    expect(pane.getAttribute('data-pane')).toBe('S');
    // Its content grew. That must not turn it into a taller class.
    act(() => report(336, 400));
    expect(pane.getAttribute('data-pane')).toBe('S');
    act(() => report(600, 400));
    expect(pane.getAttribute('data-pane')).toBe('W');
  });

  it('shares one observer between panes', async () => {
    const m = await fresh();
    render(
      <>
        <m.Pane>a</m.Pane>
        <m.Pane>b</m.Pane>
        <m.Pane>c</m.Pane>
      </>,
    );
    expect(observers).toBe(1);
  });

  it('gives a tile outside any pane a usable size', async () => {
    const m = await fresh();
    let cls = '';
    const Probe = () => {
      cls = m.usePaneSize().cls;
      return null;
    };
    render(<Probe />);
    expect(cls).toBe('M');
  });
});
