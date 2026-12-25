// Picking panes up and putting them down, by hand on the elements: a pane that follows
// the pointer through React would draw every pane again for every px.
//
// Notes to self:
// - A pane has two boxes. The outer one (.grid-tile) belongs to the grid, which gives it
//   its place. The inner one (.grid-tile__lift) is ours, and is all that moves here.
// - Putting down: the document changes first, so the outer box jumps to its new place.
//   The inner one is pushed back to where the eye last saw it, and from there it goes
//   the rest of the way.
// - The state is a data attribute and not a class: React writes the classes.

import { flushSync } from 'react-dom';
import type { Point } from './geometry';

const UP = '1.02'; // mirrored by the scale in canvas.css
const HOME_MS = 200;
const SETTLE_MS = 120;

export interface Lifted {
  moveBy: (d: Point) => void;
  // Give it a size of its own, for a pane that is being resized.
  sizeTo: (width: number, height: number) => void;
  // Change the document, then go to where that puts the panes.
  drop: (change: () => void) => void;
  // Back to where it came from.
  home: () => void;
}

export function liftPanes(panes: readonly HTMLElement[], as: 'held' | 'sized' = 'held'): Lifted {
  const inner = panes.map((el) => el.querySelector<HTMLElement>('.grid-tile__lift')!);
  let by: Point = { x: 0, y: 0 };
  panes.forEach((el) => (el.dataset.lifted = as));

  const push = (el: HTMLElement, d: Point) => {
    // The scale is applied after this, and would take the pane away from the pointer.
    const scale = as === 'held' ? Number(UP) : 1;
    el.style.transform = `translate(${d.x / scale}px, ${d.y / scale}px)`;
  };

  const goHome = (ms: number) => {
    panes.forEach((el, i) => {
      const body = inner[i];
      // Read, so that the browser takes the start of the way for a start.
      void body.offsetWidth;
      el.dataset.lifted = 'down';
      body.style.transitionDuration = `${ms}ms`;
      body.style.transform = '';
      body.style.width = '';
      body.style.height = '';
      window.setTimeout(() => {
        // Picked up again in the meantime.
        if (el.dataset.lifted !== 'down') return;
        delete el.dataset.lifted;
        body.style.transitionDuration = '';
      }, ms);
    });
  };

  return {
    moveBy: (d) => {
      by = d;
      inner.forEach((el) => push(el, d));
    },
    sizeTo: (width, height) => {
      inner.forEach((el) => {
        el.style.width = `${width}px`;
        el.style.height = `${height}px`;
      });
    },
    drop: (change) => {
      const before = panes.map((el) => el.getBoundingClientRect());
      flushSync(change);
      panes.forEach((el, i) => {
        const now = el.getBoundingClientRect();
        push(inner[i], { x: before[i].left + by.x - now.left, y: before[i].top + by.y - now.top });
      });
      goHome(SETTLE_MS);
    },
    home: () => goHome(HOME_MS),
  };
}
